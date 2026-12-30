# Offline unit tests — `@shmming/dsh-deep-research` on DSH 0.4.0-rc.2

Zero-dependency test suite for the DSH **0.4.0-rc.2** port. Every test runs
**offline**: no model API calls, no network, no DSH profile. The tool definition is
compiled by the *real* `defineTool` / `validateJsonSchemaValue` from the **running**
0.4.0-rc.2 installation, and child agents are served by a scripted fake
`ctx.subagents.startActivation` seam.

Coverage is the frozen contract in [`../docs/CONTRACT.md`](../docs/CONTRACT.md).

## Run

```bash
cd /data/code/dsh-plugin
node --test test/          # exit 0
```

The suite compiles against the **running** installation: `DSH_INSTALL_DIR` (set by
the DSH runtime / npx launcher) is resolved automatically; `DSH_INSTALL_ROOT`
overrides it (e.g. for an alternate install). When neither is set, the helper
derives the installation from the `dsh` executable on `PATH` (bin symlink →
`@deepseek-ai/dsh`, accepted only for 0.4.x). The legacy
`/usr/lib/node_modules/@deepseek-ai/dsh` path is used **only** when nothing else
resolves, and the registration test fails loudly if the loaded toolchain is not
0.4.x (so a stale 0.2/0.3 install can never be silently tested).

Other useful invocations:

```bash
node --test --test-reporter=spec test/   # per-test names, timing
node --test test/plugin.test.mjs         # only the plugin suite
```

Node **>= 22** treats positional arguments of `node --test` as glob patterns, so a
bare directory (`node --test test/`) is resolved through
[`test/package.json`](./package.json) (`"main": "./plugin.test.mjs"`). That is why
the tiny `test/package.json` exists; without it Node 24 tries to load the directory
as a module and fails before running any test. Do **not** delete it if the
documented command must keep working. Do **not** use bare `node --test` (no path):
it also discovers unrelated tests under gitignored trees such as `_ref/` and
`dsh-java-vue/`.

## Files

| file | purpose |
|---|---|
| [`helpers/link-deps.mjs`](./helpers/link-deps.mjs) | Resolves the install root (`DSH_INSTALL_ROOT` > `DSH_INSTALL_DIR` > `dsh` on PATH — accepted only when its package.json is `@deepseek-ai/dsh` 0.4.x — > legacy fallback), finds the peer scope directory in either layout (0.4 npx: peers are **siblings** of `dsh`; legacy: nested under `dsh/node_modules/@deepseek-ai`), and idempotently symlinks `dsh-tools`, `dsh-subagent`, `schemastery`, `cordis` into the workspace `node_modules/@deepseek-ai/`. Correct links are kept; **stale links pointing elsewhere (e.g. at an old install) are re-pointed**; a real directory is never removed. A missing package fails loudly, citing every tried candidate and why each was rejected. |
| [`helpers/load-plugin.mjs`](./helpers/load-plugin.mjs) | Re-links **before** dynamically importing `src/index.js` (ESM links static imports before any module body runs), returns the real `defineTool`/`validateJsonSchemaValue`, installed package versions, plugin `package.json`, and a `toolchain` record proving `@deepseek-ai/dsh-tools` resolved inside the running install. |
| [`helpers/fake-context.mjs`](./helpers/fake-context.mjs) | Fake cordis `ctx` modelling the DSH 0.4 seam: flat `startActivation` spec, async activation `{ childId, name, messageId, result, dispose }`, results `{ stopReason, output, diagnostic? }` (no `structured`), JSON-in-text helpers, scripted responders, `DEFER`, concurrency high-water, disposal counts, `ctx.workflows`/`ctx.workflowEngine` access traps, optional `ctx.logger`. |
| [`plugin.test.mjs`](./plugin.test.mjs) | The suite itself (34 tests). |

### Fake seam details (DSH 0.4)

- **Flat spec only.** The plugin calls
  `startActivation({ provider, label, delivery, signal, prompt, parent, agentOptions? })`.
  The fake **throws** if a spec carries a legacy `request` wrapper or
  `outputSchema` key (both removed in 0.3.0-rc.4), and records `record.spec` /
  `record.specKeys`. Tests additionally assert every spec key is in the flat 0.4
  surface and that `agentOptions.model` is top-level.
- **Async publication.** `startActivation` is async and publishes the child after a
  macrotask (`publicationDelayMs`, default 1 ms), returning
  `{ childId, name, messageId, result, dispose }`. A synchronous fake would hide a
  missing `await`.
- **Results have no `structured` channel.** Planner/researcher scripts return their
  JSON object as the child's final assistant **text**:
  `structuredResult(value, { mode: 'bare' | 'fenced' | 'prose', stopReason?, diagnostic? })`
  (`bare` default; `fenced` = ```` ```json … ``` ```` with optional `language: ''`
  and `prefix`/`suffix`; `prose` = `前言…{…}…后记`). `textResult(text, { stopReason? })`
  and `errorResult(diagnostic, { stopReason? })` cover plain text and
  `error`/`max-tokens`/`refusal`/`aborted` outcomes.
- `ctx.script({ label, promptIncludes, provider, respond })`: `label` is a string
  (exact) or `RegExp`; `promptIncludes` is a substring or array that must all
  appear; the **last** matching script wins. `respond` is a result object, a
  function `(record) => result | Promise<result>`, or `DEFER` (pending until
  `dispose()`/`release()`).
- With no matching script, the default responder is role-aware: planner
  (`规划`) and researcher (`研究·第N轮·i`) emit valid JSON text, other labels emit
  plain text — so a missing script fails an assertion instead of hanging.
- Recorded per activation: `provider`, `label`, `delivery`, `signal`, `prompt`,
  `promptText`, `parent`, `agentOptions`, `model`, `spec`, `specKeys`, and after
  settlement `stopReason`, `diagnostic`, `output`, `outputText`, `disposed`,
  `disposeCount`, `activation`. Context-level: `highWater`, `activationCount`,
  `disposalCount`, `activationLabels()`, `labelCount()`, `legacySpecs`.

## What each test proves

| # | test | proves |
|---|---|---|
| 1 | registration | exports (`name`/`inject`/`Config`/`apply`); real 0.4 `defineTool` compiles parameters (`topic` only required) and the closed output schema; canonical value validates; `render()`; `ctx.workflows`/`ctx.workflowEngine` untouched; manifest is `0.3.0`, `engines.dsh === '^0.4.0-rc.2'`, peers target 0.4; loaded toolchain is the running 0.4 install (not a stale copy) |
| 2 | helper: link-deps | `DSH_INSTALL_ROOT` > `DSH_INSTALL_DIR` > PATH-derived `dsh` > legacy fallback precedence; a PATH-derived executable is accepted only when it belongs to an `@deepseek-ai/dsh` 0.4.x package (the legacy 0.2.1 install is rejected with its version cited); injected `findDsh` covers accept / miss / reject; live PATH lookup resolves the running install; this run resolves the running install; nested/sibling layout; `ensureLinked` idempotent and links resolve inside the running packages root |
| 3 | helper: fake seam guard | a legacy `request` wrapper or `outputSchema` spec is rejected by the fake and never published |
| 4 | execute with questions | planner skipped; one researcher per question (round-1 labels); synthesizer runs by default; `ok/report/rounds/subquestions/completed/failed/skipped`; synthesized report leads + evidence appendix; rendered report; flat spec contract (no `request`/`outputSchema`, top-level `parent`/`prompt`); every activation disposed once |
| 5 | adaptive loop | `gaps[{priority:'high'}]` starts a round-2 follow-up child (`研究·第2轮·1`), `rounds === 2`, follow-up question appears in the report |
| 6 | planner path | planner prompt carries answer-space instructions + the JSON contract; fenced planner JSON is accepted; `purpose` reaches the planner; `coverage_gaps` become blind-spot recon questions in round 1; answer space appears in the report; flat spec contract |
| 7 | maxParallel | 6 questions, `maxParallel: 2`: concurrency high-water is exactly 2, all 6 studied across 3 rounds, each question researched once |
| 8 | maxTotalAgents | low cap: no overrun, `skipped > 0`, every started researcher accounted for, `completed + failed + skipped === subquestions` |
| 9 | seam (async) | the plugin `await`s the Promise-returning `startActivation`: planner + research + synthesis succeed with a 2 ms publication delay; all disposed exactly once |
| 10 | cancellation (mid-run) | abort rejects with `exec.signal.reason`, every started activation disposed exactly once, no unhandled rejection |
| 11 | cancellation (during publication) | abort while the child is still being published still disposes it and rejects with the abort reason |
| 12 | error isolation | researcher `stopReason: 'error'` marks the section failed (stop reason + diagnostic appended) while the report is still produced; sibling evidence preserved |
| 13 | planner failure | planner error rejects the call, appends `停止原因：error` + diagnostic, starts no research child |
| 14 | planner without JSON | schema-role child completing without a JSON object rejects with the parse error appended |
| 15 | planner zero questions | valid planner JSON with `questions: []` rejects |
| 16 | JSON extraction: envelopes | bare, pretty-printed, fenced ```` ```json ````, fenced without language, prose-wrapped, and fenced-inside-prose researcher JSON are all accepted |
| 17 | JSON extraction: strings | braces, escaped quotes and backslashes inside JSON strings are handled; a decoy `{...}` brace group before the real object is skipped |
| 18 | JSON extraction: non-object root | top-level `array` (including an array wrapping a role-valid object), `null`, string, number, boolean and empty text are rejected; failure reason names the actual root kind / empty reply; the question is a failed section |
| 19 | JSON extraction: planner array | a leading JSON array for the planner rejects the call with `根节点必须是对象（实际为 array）`; no research child starts |
| 20 | invalid schema: researcher | `confirmed` item missing required `source` is isolated as a failed section (violation names `source`); valid sibling evidence preserved |
| 21 | invalid schema: planner | planner JSON missing required `coverage_gaps` rejects with the schema violation in the message |
| 22 | non-completed: researcher | valid researcher JSON under `max-tokens` / `refusal` is a failed section (not evidence); `停止原因：…` appended |
| 23 | non-completed: planner | planner `refusal` with valid JSON text rejects with stop reason + diagnostic |
| 24 | flat seam specs | every spec has no `request`/`outputSchema`, only flat 0.4 keys; `parent`/`prompt` top-level; no `agentOptions` without model config; activation handle shape `{ childId, name, messageId, result, dispose }`; `legacySpecs` empty |
| 25 | prompts | planner and researcher prompts request ONE JSON object and nothing else, mention JSON, and name every role schema field; no removed structured-output tool instructions |
| 26 | validation | blank topic, `depth: 4`, `depth: 0` reject before any activation |
| 27 | validation: agent | execute without `exec.agent` rejects before any activation |
| 28 | questions parsing | leading `1.` / `1、` markers stripped; blank lines ignored; one child per question |
| 29 | review: true | reviewer child runs once; `result.review` carries its text; `render()` appends review |
| 30 | synthesize: false | no synthesizer child; evidence-only report (no appendix); `review` absent |
| 31 | config forwarding | `childProvider` and per-role `*Model` overrides reach the flat activation specs (`provider`, top-level `agentOptions.model`) |
| 32 | reviewer fallback | `reviewerModel` falls back to `synthesizerModel` |
| 33 | config validation | `maxParallel` 0/-1/1.5 and `maxTotalAgents` 0/-2 throw a `dsh-deep-research:` error from `apply` and register nothing |
| 34 | helper: loud install error | with a nonexistent `DSH_INSTALL_ROOT`, the helper CLI exits non-zero and its error names the missing package, cites every tried candidate (`DSH_INSTALL_ROOT -> /nonexistent/dsh-install`), and tells the operator to set `DSH_INSTALL_ROOT` or `DSH_INSTALL_DIR` |

## Observed results

Last run (Node v26.15.1, DSH 0.4.0-rc.2, dsh-tools/dsh-subagent 0.4.0-rc.2,
schemastery 3.21.0, cordis 4.3.0), executed multiple times back-to-back for timing
stability — identical results:

```
$ cd /data/code/dsh-plugin && node --test test/
ℹ tests 34
ℹ suites 0
ℹ pass 34
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms ~300
```

Also verified after the PATH-fallback follow-up: 34/34 in the workspace (twice,
`DSH_INSTALL_DIR` set), and 34/34 in fresh copies with **no `node_modules`** both
with `DSH_INSTALL_DIR` set and with `DSH_INSTALL_ROOT`/`DSH_INSTALL_DIR` unset
(install root + links derived from `dsh` on `PATH` → running 0.4 npx install).

Mutation sanity check (run in throwaway copies, workspace `src/` untouched): a
reintroduced legacy `request` wrapper fails the whole suite; weakening the strict
JSON-root rule fails tests 18–19; removing the JSON instruction from the prompts
fails tests 4, 5, 6, 25; accepting a non-`completed` stopReason fails tests 22–23.

## Contract deviations / findings log

### DSH 0.4 migration (this revision)

- **JSON array root accepted (fixed by Lead).** `extractJsonObject` scanned the first
  balanced `{...}` anywhere, so a child reply that was a JSON **array** wrapping a
  role-valid object (`[{"confirmed":[{"claim":"c","source":"s"}]}]`) was accepted as
  evidence. Reported to the Lead; `src/index.js` now rejects any whole-reply JSON
  root that is not a plain object (`parseStructuredOutput` + `validateStructuredObject`)
  and only brace-scans prose that is not itself valid JSON. Tests 18–19 lock the
  strict rule in (`根节点必须是对象（实际为 …）`).
- **Stale workspace symlinks (environment, self-healed).** The workspace
  `node_modules/@deepseek-ai/*` links were re-pointed at the legacy `/usr/lib`
  install by another session during the migration. `link-deps` now resolves
  `DSH_INSTALL_DIR` and re-points stale symlinks, so the suite compiles against the
  running 0.4 install on every load; test 1 asserts the loaded toolchain path and
  versions.
- **Node directory argument (environment).** Node 24+ treats `node --test` positional
  arguments as globs; `test/package.json#main` keeps `node --test test/` working.
- **PATH-derived install root (robustness follow-up).** When neither `DSH_INSTALL_ROOT`
  nor `DSH_INSTALL_DIR` is set, `link-deps` now resolves the `dsh` executable on
  `PATH` (npx: `node_modules/.bin/dsh -> ../@deepseek-ai/dsh/lib/bin.js`), derives
  the `@deepseek-ai/dsh` package root from its package ancestry, and accepts it
  only when `package.json` says `name: '@deepseek-ai/dsh'` and version `0.4.x`.
  The legacy `/usr/lib` `0.2.1-rc.3` install (which is also what a stale `dsh` on
  `PATH` might point at) is rejected with its version recorded, before falling
  back to `/usr/lib`. A missing-package error cites every tried candidate and any
  rejection reason. The registration test was widened to accept `PATH` as an
  install source — caught by running the suite in a fresh tree with both env vars
  unset.

### Earlier revision (0.2.1-rc.3, still covered)

- **BUG-1 — async seam not awaited.** `startActivation` returns a Promise; an earlier
  implementation used it synchronously. The async fake (`publicationDelayMs`) and
  test 9 lock the `await` in; test 11 covers abort-during-publication.
- **BUG-2 — double-wrapped `questions` input.** `parseQuestionList` already returns
  `[{ question }]`; wrapping again produced `[object Object]` in prompts/report.
  Fixed; test 4 and test 28 cover it.

## Maintenance notes

- New peer packages used by the plugin must be added to `LINKED_PACKAGES` in
  `helpers/link-deps.mjs`; they must exist in the running 0.4 install (nested or
  sibling layout).
- `resolveDshInstallRoot(env, { findDsh })` is injectable for deterministic
  candidate tests; `DSH_INSTALL_ATTEMPTS` / `describeInstallCandidates()` carry the
  tried-candidate list (`source`, `root`, `binary`, `version`, `rejected`) into
  error messages and CLI diagnostics.
- Tests must stay offline: never call a real provider, and never require a DSH
  profile.
- Any blocking await in a test should go through `withTimeout` / `waitFor` so a
  regression fails fast instead of hanging CI.
- When the role prompts or JSON contract change, update `docs/CONTRACT.md`, the
  prompt assertions in test 25, and the JSON-extraction tests 16–19 together.
