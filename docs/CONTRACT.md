# Implementation contract — `@shmming/dsh-deep-research` (DSH 0.4.0-rc.2)

This file is the frozen interface contract between the plugin implementation and the
verification harnesses. If the implementation changes a field here, update this file in the
same change.

## Runtime target

- DSH runtime: `0.4.0-rc.2` (`dsh --version`), installation at `$DSH_INSTALL_DIR`
  (`/root/.npm/_npx/<hash>/node_modules/@deepseek-ai/dsh` in the verified environment).
- `engines.dsh`: `^0.4.0-rc.2` (accepts `0.4.0-rc.2` and later 0.4.x releases).
- `engines.node`: `^24.22.3 || >=26.13.1` (matches the DSH 0.4 runtime requirement).
- APIs used:
  - `ctx.tools.register(defineTool(...))` and `validateJsonSchemaValue(...)` from
    `@deepseek-ai/dsh-tools`.
  - `ctx.subagents.startActivation(...)` from `@deepseek-ai/dsh-subagent` (flat spec).
  - schemastery `z.object(...)` from `@deepseek-ai/schemastery`.
- NOT used: `ctx.workflows` (removed reference-era API), `ctx.workflowEngine` (workflow engine
  removed in DSH 0.3), subagent `outputSchema`/`structured` (removed in DSH 0.3.0-rc.4).

### DSH 0.4 seam changes that drove this revision

From the installed upgrade guides (`$DSH_INSTALL_DIR/docs/upgrade-guide/`):

- `v0.3.0-rc.4/subagent-results`: `SubagentStartRequest.outputSchema`,
  `SubagentCapabilities.outputSchema`, `SubagentResult.structured`, and the
  `STRUCTURED_OUTPUT_TOOL` export are gone. Callers read the final assistant output or
  validate a task-specific artifact.
- `@deepseek-ai/dsh-subagent` 0.4 `startActivation(spec)` takes a **flat** spec
  (`provider`, `label`, `delivery`, `signal`, `prompt`, `parent`, optional `agentOptions`,
  `name`, `cwd`, `agentPreset`, `maxDepth`) and returns
  `{ childId, name, messageId?, result, dispose }`; `result` is
  `{ output: ContentBlock[], stopReason, diagnostic? }`.
- `stopReason` is `'completed' | 'aborted' | 'error' | 'max-tokens' | 'refusal'` (extensible).

## Module exports (`src/index.js`)

```js
export const name = 'dsh-deep-research'
export const inject = ['tools', 'subagents']
export const Config = /* schemastery schema, fields below */
export function apply(ctx, config) // registers exactly one tool
```

### Config (all optional)

| key | type | default | meaning |
|---|---|---|---|
| `childProvider` | string | `'spawn'` | subagent provider name for every child call |
| `maxParallel` | number | `4` | research children per round (positive integer) |
| `maxTotalAgents` | number | `32` | total child activations one tool call may start (positive integer) |
| `plannerModel` | string | – | model override for the planner child |
| `researcherModel` | string | – | model override for research children |
| `synthesizerModel` | string | – | model override for the synthesizer child |
| `reviewerModel` | string | – | model override for the reviewer child (defaults to `synthesizerModel`) |

`apply` validates the positive integers and throws `Error` messages prefixed
`dsh-deep-research:` before registering anything invalid.

## Tool: `deep_research`

Parameters (DSH schema DSL: `required: true` per property):

| param | type | required | meaning |
|---|---|---|---|
| `topic` | string | yes | research topic |
| `purpose` | string | no | decision/judgement the report must support (answer space) |
| `questions` | string | no | pre-existing question list, one per line (leading `1.`/`1、` markers stripped); when given the planner is skipped |
| `depth` | number | no (2) | 1 = preliminary (≤2 research rounds), 2 = deep (≤3), 3 = exhaustive (≤4) |
| `synthesize` | boolean | no (true) | write the final report with a synthesizer child; false = evidence only |
| `review` | boolean | no (false) | adversarial reviewer child (citation / coverage / contradiction audit) |

Output schema (object, `additionalProperties: false`):

| field | type | required |
|---|---|---|
| `ok` | boolean | yes |
| `report` | string | yes |
| `review` | string | no |
| `rounds` | number | no |
| `subquestions` | number | no |
| `completed` | number | no |
| `failed` | number | no |
| `skipped` | number | no |

`output.render(args, value)` returns `[{ type: 'text', text }]`; with `value.ok === true` the
text is `report` plus (when present) `\n\n` + `review`; otherwise a failure message containing
`deep_research`.

### Structured results in DSH 0.4 (JSON in final text)

Because subagents no longer request structured output, the planner and researcher prompts ask
the child to end with **one JSON object** and nothing else (no structured-output tool exists;
Markdown code fences are tolerated by the parser). The plugin then:

1. joins the child's final assistant text blocks;
2. extracts the JSON object: when the **whole** trimmed reply is valid JSON, its root must be a
   plain object — a top-level array, `null`, or scalar is rejected outright (it is not rescued
   by scanning for an embedded object); otherwise (`extractJsonObject`) it accepts any fenced
   block or the first balanced `{...}` scanned with string/escape awareness;
3. validates the object against the role schema with `validateJsonSchemaValue` from
   `@deepseek-ai/dsh-tools` (the enforced JSON Schema subset: object root, required arrays,
   `additionalProperties`, `items`, scalar `enum`, annotations only);
4. treats a missing/invalid object, or any `stopReason !== 'completed'`, as a failed child
   (`ok: false`); the failure section/error carries the stop reason, parse error, or diagnostic.

Schemas:

- `PLANNER_SCHEMA`: `scope: string`, `dimensions: string[]`,
  `questions: [{question: string, dimension: string, keywords?: string, acceptance?: string}]`,
  `coverage_gaps: string[]` (all four top-level fields required).
- `RESEARCHER_SCHEMA`: `confirmed: [{claim: string, source: string, confidence?: 'high'|'medium'|'low'}]`
  (required), `uncertain: [{point: string, reason?: string}]`, `gaps: [{aspect: string, priority?: 'high'|'medium'|'low'}]`.

### Execution contract

`execute(args, exec)`:

1. Requires `exec.agent`; otherwise throws.
2. Validates `topic` (non-empty) and `depth` ∈ {1,2,3}; invalid input throws **before** any
   child activation starts.
3. Child activation helper (every model call goes through it):

```js
// startActivation is async — it resolves only after the child is published
// and cancellable (dsh-subagent 0.4: Promise<SubagentActivation>).
const activation = await ctx.subagents.startActivation({
  provider: config.childProvider,          // default 'spawn'
  label,                                   // see labels below
  delivery: 'caller',                      // no parent-facing completion notices
  signal: exec.signal,
  prompt: [{ type: 'text', text: prompt }],
  parent: exec.agent,
  ...(model ? { agentOptions: { model } } : {}),
})
```

No `request` wrapper and no `outputSchema` may be sent. Then awaits `activation.result`
(never rejects on child-level failure), and always `await activation.dispose()` in a
`finally`; cleanup is issued once (dispose wrapper) even on abort. An abort of `exec.signal`
after publication disposes the activation and the tool call rejects with the abort reason.

Child labels (tests script on these + on prompt text):

| role | label |
|---|---|
| planner | `规划` |
| researcher | `研究·第<round>轮·<i>` (i is 1-based inside the round) |
| synthesizer | `综合` |
| reviewer | `审查` |

4. Orchestration:
   - Without `questions`: planner child returns the `PLANNER_SCHEMA` JSON object in its final
     text. Planner failure (non-`completed`, no parseable JSON, schema violations, or zero
     questions) throws with the reason appended.
   - Blind spots from `coverage_gaps` become extra research questions marked blind; they are
     queued after the planned questions and never silently dropped.
   - Adaptive research loop: at most `depth + 1` rounds; each round runs
     `min(maxParallel, remaining budget, pending)` questions concurrently; every
     high-priority (`priority: 'high'`) gap reported by a researcher is deduplicated and
     queued as a follow-up question for the next round. A round that yields no new
     high-priority gap ends the loop (marginal information gain ≈ 0).
   - `maxTotalAgents` is a hard cap over every activation (planner + research + synthesizer +
     reviewer). Research questions left unconsumed when the budget is gone are reported as
     `skipped` (never silent).
   - Synthesis (when `synthesize !== false`): text child; failure falls back to the evidence
     report with a note. `review === true` adds a text review child; output `review` present.
   - Report structure: the evidence markdown starts with
     `# <topic> — 深度研究中间结果（证据状态）`, then per-question sections, then the
     synthesized report when available (plus an appendix of raw evidence).
     Concretely: when synthesis succeeds the report is
     `<synthesized text>\n\n---\n\n## 附录：原始证据状态\n\n<evidence markdown>` (so the
     evidence header lives inside the appendix); when synthesis is requested but fails, or is
     disabled, the report is the evidence markdown itself (plus a fallback note on failure).
   - Failed research sections read `该子问题研究失败（子代理未返回有效证据…）` with the stop
     reason / parse error / diagnostic appended.

5. Returned canonical value matches the output schema above; `completed + failed + skipped ===
   subquestions` for research questions.

## Test harness contract (`test/`)

- Unit tests import the real `defineTool`/`validateJsonSchemaValue` from the **running**
  installation (`DSH_INSTALL_DIR`, see `test/helpers/link-deps.mjs`) so registration and schema
  compilation are checked against the actual 0.4.0-rc.2 packages.
- A fake `ctx` provides `tools.register` and an **async** `subagents.startActivation` that
  models the 0.4 seam: flat spec recorded (`provider`, `label`, `delivery`, `signal`, `parent`,
  `prompt`, `agentOptions`), and returns
  `{ childId, name, result: Promise<{ stopReason, output, diagnostic? }>, dispose() }`.
- Planner/researcher scripts return their JSON object as the child's final text (bare, fenced,
  or prose-wrapped); malformed/absent JSON is used to test failure isolation.
- The fake also tracks concurrency (activations whose result has not settled) so tests assert
  `maxParallel` is respected, and disposal counts.
- Regression assertions must include: no activation spec has `request` or `outputSchema` keys;
  `agentOptions.model` is top-level; JSON extraction variants (bare, fenced, prose-wrapped,
  invalid); failure reasons; cancellation; budget accounting.
