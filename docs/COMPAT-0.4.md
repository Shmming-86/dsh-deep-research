# Migration audit — `@shmming/dsh-deep-research` on DSH 0.4.0-rc.2

Independent audit of the plugin's migration from DSH 0.2.1-rc.3 (old subagent seam) to the
**running DSH 0.4.0-rc.2**: upgrade-path triage, API mapping, a line-level review of the
current `src/index.js` + `package.json`, and the residual risks. Companion to
[`docs/COMPAT.md`](COMPAT.md) (the 0.2.1-rc.3 audit, kept for history).

## Identities audited

- **Runtime**: `dsh --version` → `0.4.0-rc.2`, installed at
  `$D = /root/.npm/_npx/b86ed90107c62dab/node_modules/@deepseek-ai/dsh`; Node `v26.15.1`.
- **Packages** (under `$D/../` = `/root/.npm/_npx/b86ed90107c62dab/node_modules/@deepseek-ai/`):
  `dsh-tools` 0.4.0-rc.2, `dsh-subagent` 0.4.0-rc.2, `dsh-agent` 0.4.0-rc.2, `cordis` 4.3.0,
  `schemastery` 3.21.0.
- **Source**: `src/index.js` **891 lines**, sha256
  `4f2f7241dc439dd92a3ec3f7d25cacb4405d512bc1c85fa7d8f11d6ffa9f347d`, mtime 2026-12-30 13:31:19,
  `node --check` OK. The Lead edited the file during this audit (an earlier 859-line revision,
  sha256 `73936288…`, lacked the strict whole-reply root rule described below); **every finding
  here refers to the final `4f2f7241…` revision**. If `src/index.js` changes after that sha,
  re-run §5's harness.
- **Manifest/contract**: `package.json` (77 lines, sha256 `8d530e5d…`), `cordis.patch.yml`
  (sha256 `bc32e9be…`), `types/index.d.ts` (sha256 `85da4260…`), `docs/CONTRACT.md` (196 lines,
  sha256 `bf03b8e9…`, updated 13:31:23 to match the strict root rule).
- **Out of scope (migrated concurrently)**: `test/`, `scripts/`, `_verify/`, and the narrative
  docs (`README*`, `CHANGELOG.md`, `docs/VERIFICATION.md`). Observation only: at audit time
  `docs/VERIFICATION.md` is still the 0.2.1-rc.3 report (mtime Oct 29) while `README.md:189`
  calls it the full report — verify before release (§4 R12).
- No model/API calls were made (no quota); the installation was read only; scratch harnesses
  ran under `/tmp` against copies of `src/index.js` + the real 0.4 packages; `~/.dsh` untouched.

---

## 1. Upgrade path 0.2.1-rc.3 → 0.4.0-rc.2

Method: read `$D/docs/upgrade-guide/README.md` (index) and `$D/docs/upgrade-guide/vT/` for every
release on the path: starting version `0.2.1-rc.3` up to (not including) target `0.4.0-rc.2`, i.e.
directories `v0.2.1-rc.3` … `v0.4.0-alpha.3`. `v0.4.0-rc.2/` describes changes *after* the target
release and is not on the path. The plugin's surfaces: `ctx.tools.register`/`defineTool`,
`ctx.tools`/`ctx.subagents` services, `ctx.subagents.startActivation`, `exec.agent`/`exec.signal`,
the `deep_research` tool definition, its manifest/bundle patch, and model prompts. It mounts no
Cordis events, no UI/client module, no skill, no agent factory, no PTC runtime, no session/forge/
workspace/CUA/office/schedule surface.

| Version dir | Guides touching a plugin surface (read in full) | Outcome | Skipped (do not touch a used surface) |
|---|---|---|---|
| v0.2.1-rc.3 | `subagent-runtime-ownership` | `startActivation` remains the way to create delegated work; plugin passes no ownership params and creates no agents directly → no change | 12: attachment-read-access, computer-use-helper-permissions, cua-bundle-id-consent, generated-worktree-names, inbox-only-agent-wait, independent-session-forks, ptc-caller-cancellation, session-follow-activation, team-mode-menu, team-projection, web-file-downloads, web-search-defaults (children's web_search; no plugin API) |
| v0.2.1-rc.4 | — | — | 3: model-listing-refresh, reasoning-body-props, sandbox-unsupported-policy-error |
| v0.2.2-alpha.2 | `subagent-explicit-reasoning`, `web-search-default-provider` | plugin never sets `reasoningEffort` (a model-only override inherits the parent route — see §2 M04); the web-search provider default is children's `web_search` behaviour, not plugin API → no change | 20: client/CUA/forge/projection/schedule/PTС/SDK items |
| v0.2.2-alpha.3 | `subagent-names` | `label` remains a required spec field; `SubagentActivation` gains required `name`, `SubagentActivationSpec` optional `name`; plugin omits `name` (auto `agent-N`) and never reads it — tests that script on `label` remain valid | 4: chat-process-activity-context, office-kit-package, office-operation-tools, office-skill-resources |
| v0.2.2-rc.1 | `package-export-cleanup`, `subagent-interrupt-default` | plugin imports only root `@deepseek-ai/dsh-tools` + `@deepseek-ai/schemastery` (no removed subpaths); it never calls `interrupt_agent` (cancellation is `signal` + `dispose`) | 22: account/archive/attachment/CUA/forge/PTС/session/terminal/web/window items |
| v0.2.2-rc.2 | `package-export-cleanup` (removed subpaths incl. `@deepseek-ai/dsh-tools/presentation`), `cordis-root-and-intercept-metadata` | no removed subpath imported; no `ctx.root`/intercept metadata use; cordis 4.3 still exposes `ctx.tools`/`ctx.subagents`/`ctx.logger` | 11: client/CUA/forge/PTС/session-status/pi/shell/search items |
| v0.2.2-rc.3 | `subagent-initial-task-source`, `subagent-model-selection-live-setting`, `working-directory-tool-removed`, `cordis-loader-entry-validation` | child task-source change is internal to child logs (plugin passes prompt blocks and parses no logs); plugin sends `agentOptions.model` itself and does not depend on the delegation tools' model-selection setting; it uses neither the `working_directory` tool nor a `cwd` parameter (spec omits `cwd`, inherited from the parent); `cordis.patch.yml` is a simple valid entry | 18: action-card, client-hmr, cordis-inspect, create-worktree, DeepSeek file/refusal/auth, forge, PTС, session, settings, skills items |
| v0.2.2-rc.4 | — | — | 3: forge-rate-limited-failure, web-search-deepseek-model-default, workspace-write-boundary |
| v0.2.2-rc.5 | — | — | 14: archive/CUA/compaction/list-agents/office/personalized/pi/PTС/SDK/session-query/system-prompt items |
| **v0.2.3-alpha.1** | `node-24-22-3` | **applied**: `engines.node` is `^24.22.3 \|\| >=26.13.1`, identical to DSH 0.4's own `engines.node`; runtime Node v26.15.1 satisfies it | 0 |
| v0.2.3-alpha.2 | `tool-registry-roots`, `bundle-row-package-selection`, `invalid-tool-arguments-code` | `ctx.tools.register(defineTool(...))` is unchanged for tool authors; roots receive the registrations their scopes see; the plugin's patch row is inserted by its own bundle (bundle row loads its bundle's package); provider error codes are not plugin API | 27: apply_patch/client/conversation/CUA/forge/settings/SDK/session/slots/theme/voice/workspace items |
| v0.2.3-alpha.3 | `tool-call-parent` | `exec.parent` is now an object; the plugin reads only `exec.agent` and `exec.signal` → no change | 23: chat/cordis/CUA/desktop/directory/exec-env/liveshare/message-feedback/models/pi/PTС/session items |
| v0.2.3-alpha.4 | `agent-creation-registry`, `subagent-continuable-provider`, `working-directory-context-plugin` | plugin creates no agents directly (the seam owns children); it is a seam consumer, not a subagent provider (provider `continuable` is internal); prompts do not reference the working-directory line | 18: app-cast/CUA/deepseek-chat/exec-host/forge/pi/projection/session/state/preset items |
| v0.3.0-alpha.1 | — | — | 1: client-ui-rewind-removed |
| v0.3.0-rc.1 | — | — | 1: cua-bundle-retired |
| v0.3.0-rc.2 | `agent-testing-register`, `chat-tools` | `src` calls no `AgentRegistry.register`; the chat preset limits tools to web search/fetch — children inheriting it still have `web_search`/`web_fetch` named by the prompts (but see §4 R4 about tool restrictions) | 9: chat-session-stats, chat-tools internals, CUA, pi, session-fork items |
| **v0.3.0-rc.3** | `workflow-ralph-removal` | **confirms the port's design**: workflow/Ralph tools and engine are gone; the guide tells former `ctx.workflowEngine.start()` callers to own their orchestration and start subagent activations with `delivery: 'caller'` — exactly what this plugin does. No code change. (The stale comment in `cordis.patch.yml` is L05.) | 4: exec-host-allowed-hosts, exec-host-policy-rename, exec-host-workspaces, session-history-events |
| **v0.3.0-rc.4** | `subagent-results`, `tool-registry-selector`, `agent-request-finish-event`, `agent-factory-start` | **core migration**: `SubagentStartRequest.outputSchema`, `SubagentCapabilities.outputSchema`, `SubagentResult.structured`, `STRUCTURED_OUTPUT_TOOL` and the child `structured_output` tool are removed → JSON-in-final-text + `validateJsonSchemaValue`; the plugin never mounted the removed `@deepseek-ai/dsh-agent-tool-presentation` selector; it listens to no `agent/request-error`; it implements no agent factory | 9: compaction/CUA/credentials/forge/session/ssh items |
| v0.4.0-alpha.1 | `agent-carrier`, `subagent-parent-options`, `cordis-associate-colon`, `cordis-event-options`, `auxiliary-models` | plugin imports no `agentCarrier`/`agentEvents`; it never imported the removed `parentAgentOptionsForDelegation` (it imports no `@deepseek-ai/dsh-subagent` module at all — only `ctx.subagents`); no `ctx.on` boolean, no associated service keys, no auxiliary-model config | 7: compaction-pressure-trigger, job-registry-detach, new-file-preview-removal, pi-ai-1-11-model-catalog, workspace-client-environments, workspace-environment, workspace-identity-by-id |
| v0.4.0-alpha.2 | `agent-loop-create`, `cordis-std-timer`, `ptc-remove-execution-mode`, `subagent-fork-step` | plugin never calls `ctx.agentLoop.create`; it does not inject `timer`; it mounts no PTC runtime/registry (it registers through `ctx.tools`; presets own their roots); it uses the `spawn` provider, not `fork` | 11: client/commands/conversation/CUA/forge/input/session/team/transcript items |
| v0.4.0-alpha.3 | `llm-type-map-declarations` | plugin declares no LLM map entries and imports no `@deepseek-ai/dsh-llm` (only `@deepseek-ai/cordis` type in `types/`, `@deepseek-ai/dsh-tools` and `@deepseek-ai/schemastery` in `src`) | 0 |
| v0.4.0-rc.2 (after target) | — | not on the upgrade path (describes changes after 0.4.0-rc.2); plugin writes no files | 1: new-text-file-permissions |

**Totals:** 254 guide items on the path (`v0.2.1-rc.3` … `v0.4.0-alpha.3`): **37 read in full**
(`guide.md`) and reflected in the table above, **217 skipped** (index-summary triage only; none
touches a used surface), plus the one after-target guide
`v0.4.0-rc.2/new-text-file-permissions`.

**Verdict:** the plugin touches none of the skipped surfaces; all guides that do reach a used
surface (`subagent-results`, `tool-registry-roots`/`-selector`, `workflow-ralph-removal`,
`subagent-names`, `subagent-parent-options`, `subagent-initial-task-source`,
`working-directory-tool-removed`, `node-24-22-3`, `tool-call-parent`, `agent-carrier`,
`agent-request-finish-event`, `agent-loop-create`, `llm-type-map-declarations`,
`package-export-cleanup`, etc.) are reflected in the current implementation. **No guide item is
missed in code.** One stale comment remains (`cordis.patch.yml:6-10`, L05).

---

## 2. API mapping — 0.2.1-rc.3 usage → 0.4.0-rc.2 contract

`$B` = `/root/.npm/_npx/b86ed90107c62dab/node_modules/@deepseek-ai`. `src` = current
`src/index.js` (891 lines, `4f2f7241…`).

| # | Surface | 0.2.1-rc.3 usage (old) | 0.4.0-rc.2 contract (evidence) | Plugin now | Verdict |
|---|---|---|---|---|---|
| M01 | `startActivation` spec shape | `{ provider, label, delivery, signal, request: { prompt, parent, outputSchema?, agentOptions? } }` | **flat** `SubagentActivationSpec extends Omit<SubagentStartRequest,'label'\|'signal'>`: `provider`, `label`, `name?`, `childId?`, `signal`, `delivery` + `cwd?`, `agentPreset?`, `prompt`, `parent`, `agentOptions?`, `maxDepth?` (`$B/dsh-subagent/lib/types/types.d.ts:29-46,138-183`; README:63) | `src:353-361` sends exactly `provider,label,delivery,signal,prompt,parent,agentOptions?`; no `request`, no `outputSchema` | **OK** |
| M02 | `prompt`/`parent`/`signal`/`delivery` | inside `request`; `signal` top-level | same semantics at top level: `prompt: ContentBlock[]`, `parent: Agent`, `signal: AbortSignal`, `delivery: 'parent'\|'caller'` (`types.d.ts:154-167,45`; README:63,163-165) | `src:356-359`; single `{type:'text'}` block; `delivery:'caller'` | **OK** |
| M03 | `label` / `name` | `label` only | both: `label` required, `name?` optional (1–32 lowercase letters/digits/hyphens, ≠ `lead`; omission → first free `agent-N`); activation now returns `name` (`types.d.ts:32-39,51-55`; README:68-72) | always sends `label` (规划 / 研究·第N轮·i / 综合 / 审查); omits `name` → auto `agent-N`; never reads `name` | **OK** |
| M04 | Model overrides | `request.agentOptions.model` | `agentOptions?` top-level; local child inherits `parent.model.current()` + `maxTokens`, then `{...selection, ...maxTokens, ...requested}`; a route change without `reasoningEffort` clears inherited effort (`$B/dsh-subagent/lib/index.js:279-289`; README:81) | `src:360` `agentOptions: { model }` only; model-only override keeps the parent provider; reviewer falls back to `synthesizerModel` (`src:300`); verified recorded specs: `{"model":"planner-m"}`, `{"model":"researcher-m"}`, `{"model":"synth-m"}`, reviewer `{"model":"synth-m"}` | **OK** (see R7 for limits) |
| M05 | `startActivation` asyncness | awaited | `Promise<SubagentActivation>` (`$B/dsh-subagent/lib/types/index.d.ts:115-125`; `async startActivation` at `lib/index.js:3217`) | `src:353` awaited, start failure mapped (`:362-365`) | **OK** |
| M06 | Result shape | `{ output, structured?, stopReason, diagnostic? }` | `{ output: readonly ContentBlock[], diagnostic?, stopReason }`; **no `structured`** (`types.d.ts:212-230`; guide `v0.3.0-rc.4/subagent-results`) | reads `output` text blocks only (`src:390-392`); no `structured` read; no `outputSchema` sent | **OK** |
| M07 | `stopReason` | `completed`/`aborted`/`error`/`max-tokens`/`refusal` | same map, merge-extensible — unknown variants must fall through (`types.d.ts:195-208`) | `src:393,405,410`; only `completed` is success; any other value fails the child and is reported as `停止原因：<value>` (`:727-728`) | **OK** |
| M08 | `diagnostic` | not used | provider-authored failure detail, ≤4096 bytes, separate from output (`types.d.ts:220-227`) | surfaced as `诊断：…` in failure detail (`src:411,731`) | **OK** |
| M09 | Result rejection | caught per child | `result` rejects on capture failure; teardown failures surface via `dispose()` (`types.d.ts:58-64`) | caught (`src:384-389`), abort mapped, non-abort becomes per-child failure | **OK** |
| M10 | Structured output mechanism | `outputSchema` + `SubagentResult.structured` (child `structured_output` tool) | removed; "read the final assistant output or validate a task-specific artifact" (guide `v0.3.0-rc.4/subagent-results:12-18`) | JSON object in final assistant text; `extractJsonObject` + `validateJsonSchemaValue` (`src:400-404,745-854`) | **RISK** (design; see R1–R3) |
| M11 | `validateJsonSchemaValue` | not used | exported from `@deepseek-ai/dsh-tools` root (`lib/index.js:869`); `(schema, value, path='value') => string[]` (`lib/types/json-schema.d.ts:98`); same enforced subset: single `type`, object `properties`/`required` (array of strings)/boolean `additionalProperties`, `items`, scalar `enum`/`const`, exact-one `oneOf`, annotations (`json-schema.js:22-32,146,157,171,203`) | imported (`src:70`), called with `''` path (`src:845`); both schemas pass `assertObjectJsonSchema`; messages are clean (`missing required property "confirmed[0].source"`, `"note" is not a declared property (additionalProperties: false)`) | **OK** |
| M12 | `defineTool.parameters` | DSL, per-property `required: true` | same author DSL (`$B/dsh-tools/lib/types/schema.d.ts:56-110,178-198`; compiled by `parameterSchemaSpecToJsonSchema`, `schema.js:80,160,238`) | `src:210-236`; compiled `required: ["topic"]` (verified with the installed `defineTool`) | **OK** |
| M13 | `defineTool.output` | DSL `schema` + `render`; raw output schema enforced by the registry | same: `output.schema` DSL compiled by `valueSchemaSpecToJsonSchema` (`schema.js:275,297`), `ToolOutputDefinition.schema` raw `JsonSchemaNode` enforced on every canonical value (`contracts.d.ts:16-24`) | `src:237-257`; compiled `required: ["ok","report"]`, `additionalProperties:false`; returned value has 0 violations; `render` checked | **OK** |
| M14 | `exec` context | `exec.agent`, `exec.signal` | `ToolRunContext extends ToolExecution` → `ToolExecutionInput`: `agent?: Agent`, `signal: AbortSignal`, `parent?` now a `ToolCallParent` object (`contracts.d.ts:251,268,33,339-356`) | reads only `exec.agent` (`src:313`) and `exec.signal` (`:344,357,375,415`); never `exec.parent` | **OK** |
| M15 | Tool registration | `ctx.tools.register(defineTool(...))` (root, ignored disposer) | `ToolsService.register(tool)` in the calling scope; "reaches the root its scope selects and the roots selected below it, including roots that load later"; roots are native/PTC, selected per scope (`$B/dsh-tools/lib/types/index.d.ts:58-70`; README:30,71-73,85) | unchanged (`src:197`); plugin mounts no registry/selector; registered at profile root scope, which reaches agent scopes' selected roots | **OK** |
| M16 | Context services at root | `inject = ['tools','subagents']`; root `workflowEngine` unusable | 0.4 base mounts `subagent` + `subagent-spawn-in-process` (`providerName: spawn`) + `subagent-fork-in-process` (`$B/dsh-base/cordis.patch.yml:405-424`), `tools` (`:554`), `tool-registry-native` (`:557`), `tool-registry-ptc` disabled (`:560-562`); web/headless patches disable none of them; presets `isolate` only `planMode`/`compaction`/`terminals` — no `workflowEngine` or `subagents` isolation | `inject = ['tools','subagents']` (`src:79`) satisfied at root; `childProvider` default `spawn` exists at root | **OK** |
| M17 | Cordis | 4.0.5 | 4.3.0; plugin shape unchanged: `name`, `inject`, `Config`, `apply`; `ctx.logger` callable with `.info` (`$B/cordis/lib/types/context.d.ts:33-34`) | `src:73,79,82,194,264`; `ctx.logger?.info?.` optional | **OK** |
| M18 | Schemastery | 3.18.x | 3.21.0; `z.object(...)` + `.default` unchanged | `src:69,82-97`, re-validated in `resolveSettings` (`:276-302`); invalid config throws before registration | **OK** |
| M19 | `engines.dsh` semantics | `>=0.2.1-rc.2 <0.3.0` (admitted next-minor prereleases) | `engines.dsh` decides alone; `semver.satisfies(runtime, range, {includePrerelease:true})` (`$B/dsh-app-boot/lib/index.js:1423-1436`); caret range semantics | `^0.4.0-rc.2`: **COMPATIBLE** for 0.4.0-rc.2, 0.4.0-rc.3, 0.4.0, 0.4.1, 0.4.1-alpha.1; **incompatible** for 0.5.0-rc.1, 0.5.0, 0.3.0-rc.4, 0.3.0, 0.2.1-rc.3 (verified with installed semver + `evaluatePluginCompatibility`) | **OK** (the old `<0.3.0` prerelease hole is closed) |
| M20 | `engines.node` | `^22.19.0 \|\| >=24.0.0` | DSH 0.4: `^24.22.3 \|\| >=26.13.1` (`$D/package.json` engines; guide `v0.2.3-alpha.1/node-24-22-3`) | `package.json:54` identical; runtime Node v26.15.1 satisfies | **OK** |
| M21 | Peer ranges | `cordis ~4.0.5`, dsh-tools/subagent `>=0.2.1-rc.2 <0.3.0`, schemastery `^3.18.0` | installed: cordis 4.3.0, dsh-tools/subagent 0.4.0-rc.2, schemastery 3.21.0; with `engines.dsh` present peers are ignored for compatibility (`app-boot/lib/index.js:1428-1435`) | `cordis ~4.3.0`, `dsh-subagent`/`dsh-tools >=0.4.0-rc.2 <0.5.0`, `schemastery ^3.21.0` — all satisfied | **RISK** (low: the peer `<0.5.0` bound alone would admit `0.5.0-rc.1`; irrelevant while `engines.dsh` decides — see R11) |
| M22 | Legacy fields | `request` wrapper, `outputSchema`, `structured` | absent from the 0.4 types | the spec literal (`src:353-361`) has no `request`/`outputSchema` key; harness recorded planner spec keys `delivery,label,parent,prompt,provider,signal` (+`agentOptions` when configured); grep finds `request:`/`outputSchema` only in comments (`:348`) and `structured` only as the local parsed-object variable (`:443-522`), never read from the seam result; no `structured_output` token in prompts | **OK** |

---

## 3. Line-level review — `src/index.js` (`4f2f7241…`, 891 lines) and manifest

Legend: **OK** = verified against the 0.4 contracts/harness; **RISK** = works today but a known
limitation or fragility; **BUG** = contract violation (**none found**).

| # | Lines | Verdict | Finding / evidence |
|---|---|---|---|
| L01 | `package.json:1-77`, `cordis.patch.yml:11-13`, `types/index.d.ts:30-44` | OK | Manifest/identity retained from the formalized 0.2 version: name `@shmming/dsh-deep-research`, version `0.3.0`, `main`/`exports`/`files`/`types`/icon/locale unchanged; `dsh.manifestVersion: 1`; bundle patch row `id: dsh-deep-research`, `name: '@shmming/dsh-deep-research'`; `types` exports `name`/`inject`/`Config`/`apply` matching `src:73,79,82,194`. |
| L02 | `package.json:53-56` | OK | `engines.dsh ^0.4.0-rc.2` and `engines.node ^24.22.3 \|\| >=26.13.1`: 0.4.0-rc.2-compatible, excludes 0.5.0-rc.1 and 0.3/0.2 (M19/M20). |
| L03 | `package.json:62-67` | OK | Peer ranges match the installed 0.4.0-rc.2 packages; `engines.dsh` decides (M21). |
| L04 | `package.json:71-76`, `cordis.patch.yml:11-13` | OK | `dsh.bundle.patch: ./cordis.patch.yml`; `files` ships it; row name equals the package name. |
| L05 | `cordis.patch.yml:6-10` | **RISK** (low) | The comment still says "current DSH mounts its workflow engine inside agent-preset delegation groups with `isolate: { workflowEngine: true }`". In 0.4 the workflow engine and that isolation are **removed** (guide `v0.3.0-rc.3/workflow-ralph-removal`), and the 0.4 presets `isolate` only `planMode`/`compaction`/`terminals`. No runtime effect; rewrite the comment as historical 0.2.x rationale (or drop it). `package.json:13` keyword `workflow` is likewise legacy context only. |
| L06 | `types/index.d.ts:1-44` | OK | Header updated to DSH 0.4.0-rc.2; declares the same runtime surface. |
| L08 | `src:353-361` | OK | Flat 0.4 spec: exactly `provider,label,delivery,signal,prompt,parent` (+`agentOptions` when model set); no `request`, no `outputSchema` (M01/M02/M22; harness asserts spec keys). |
| L09 | `src:353,362-365` | OK | `await` preserved; start rejection maps to abort reason when aborted, else `子代理启动失败（label）：…` (tested). |
| L10 | `src:368-381` | OK | One memoized `disposeOnce` (deferred microtask call, RISK-05 fix retained), abort listener, post-publication abort check → dispose then abort reason (tested: publish-abort 1/1 disposed). |
| L11 | `src:384-389` | OK | `result` rejection contained; abort → abort reason; non-abort → `{ok:false,stopReason:'error',error}` (tested: planner/child result rejection). |
| L12 | `src:414-418` | OK | `finally` removes listener, awaits the memoized dispose, re-raises abort reason; the only harness that attached an `unhandledRejection` listener (harness #3) reported 0 (harnesses #1–#2 did not attach one). |
| L13 | `src:355-360` | OK | Labels (`规划`/`研究·第N轮·i`/`综合`/`审查`), `delivery:'caller'`, `signal: exec.signal`, `parent`, optional `agentOptions: { model }`; all recorded specs matched expectations (M03/M04). |
| L14 | `src:353-361` | OK | `name` intentionally omitted: auto names (`agent-N`) are fine because the plugin never addresses children by name; `label` (still supported, `types.d.ts:32-33`) is what tests script on. |
| L15 | `src:353-361` (no `maxDepth`) | **RISK** (medium) | No delegation-depth cap: the seam enforces depth only when the request supplies `maxDepth` (`$B/dsh-subagent/lib/index.js:264-270` `resolveChildDepth`; README:49 "Direct service callers continue to supply their own optional request depth"); `SubagentRuntime.Config.maxDepth` default 1 is applied by delegation *tools* only. The root-registered `deep_research` tool is visible to children (tool registry rules), so a child can call `deep_research` again → unbounded nesting until capacity/budget. Fix option: pass `maxDepth` computed from `delegationDepthOf(parent)` (or a configured cap), and/or restrict the tool in child scopes. |
| L16 | `src:80-82,474,590-622`; `src:362-365` | **RISK** (medium) | `maxParallel` is not clamped to `maxActiveSubagents` (0.4 default **8**, `$B/dsh-subagent/lib/index.js:3159`; README:51-59). Above the live cap, `startActivation` rejects with `ACTIVATION_LIMIT_REACHED`; the start rejection propagates out of the round worker (`src:606-609`, `allSettled` then throw) and fails the **whole** tool call instead of marking one child failed/skipped. Same for a shared pool when the parent itself is a subagent or has other children. Recommend clamping to `ctx.subagents.maxActiveSubagents` (getter, `index.d.ts:103-104`) or catching `ACTIVATION_LIMIT_REACHED` per child. |
| L17 | `src:360`; `$B/dsh-subagent/lib/index.js:279-289,1463-1472` | **RISK** (low) | Model override is validated at start: `validateModelSelection` runs for any `agentOptions.model`; a typo/unknown model rejects startup (`LlmError`), which the planner path turns into a thrown tool error (research: whole-call failure). It also requires the parent to have a complete current selection (`parent.model.current()`; `requireInitialModel` at `:959-967`). Document/validate configured model ids ahead of time, or include the model in the start-failure message. |
| L18 | `src:362-365` | OK | Start failure text names the role label and original error; abort-before-publication returns the abort reason (tested A: 0 disposals, abort reason). |
| L19 | `src:805-833` | OK | Strict whole-reply root rule (comment `:809-811`, check `:822-825`, error `:824`): bare array/`null`/scalar/string roots are rejected with `JSON 根节点必须是对象（实际为 …）`; valid whole object is validated directly (`:826`). Matches `docs/CONTRACT.md:99-101`. Tested for `null`, `42`, `"hi"`, `[1,2]`. |
| L20 | `src:745-768,777-797` | OK | `extractJsonObject` accepts bare JSON, ` ```json ` / ` ``` ` fences, fenced-plus-prose, prose-wrapped JSON, braces/escaped quotes inside strings, split text blocks, reasoning blocks filtered; `matchJsonObjectEnd` is string/escape aware. 16 extractor variants tested. |
| L21 | `src:806-808,829-831` | OK | Empty reply → `最终回复为空，未找到可解析的 JSON 对象`; non-JSON/prose-only/trailing-comma → `最终回复中未找到可解析的 JSON 对象` (tested). |
| L22 | `src:841-854` | OK | `validateStructuredObject`: `validateJsonSchemaValue(schema, value, '')`, throws caught as `schema 校验异常`, first 5 violations shown + `等 N 项`; tested missing required (root + nested), wrong enum, extra root/nested keys (all reported cleanly). |
| L23 | `src:745-768,828-832` | **RISK** (medium) | `extractJsonObject` returns the **first parseable JSON object**, then validation runs — so a reply with two objects where the first is schema-invalid (e.g. `{"note":"x"} {…valid…}`) **fails** even though a valid object follows; same for ` ``` ` containing two objects. Tested: `completed=0 failed=1`. Recommendation: have `parseStructuredOutput` iterate candidates and return the first that validates (or pass the schema into extraction). |
| L24 | `src:745-768,822-825` | **RISK** (low) | Root strictness applies only when the whole reply parses as JSON: a **fenced** or prose-wrapped array of objects (` ```json\n[{…}]\n``` `, `Result: [{…}]`) is rescued by the inner-object scan and **accepted** (`completed=1`), while a bare array is rejected. Harmless leniency (the object still validates), but inconsistent; either reject array-typed fence candidates or document it (contract currently documents the lenient path). |
| L25 | `src:105-179,634-636,667-671,443-449` | **RISK** (medium) | `additionalProperties:false` is strict at every level while the prompts never say "do not add fields you were not given" — an extra key (`"note"`, a nested `"extra"`, `"confidence_reason"`) fails the child; in the planner a single malformed/extra-field question fails the **whole** call. Old `structured_output` enforced the same schema, but the model then saw the schema as a tool; now it only sees the prompt. Recommend adding one explicit sentence to both prompts (no extra fields, required fields non-empty, enums lowercase), and/or tolerating/repairing a malformed planner question. |
| L26 | `src:393,405,725-733` | **RISK** (low) | Any `stopReason !== 'completed'` fails the child even when the text already holds a complete, schema-valid JSON object (tested `max-tokens` with valid JSON → failed). Intentional per contract; a researcher that hits its token ceiling after printing the JSON is discarded. Consider accepting valid JSON on `max-tokens` (or documenting). |
| L27 | `src:745-768` | **RISK** (low) | Extraction builds **all** candidates (whole, every fence, every balanced `{…}`) before parsing any; the balanced scan is O(n·depth) and quadratic on many unmatched `{`. Measured: 28 KB text with 4 000 unmatched `{` + valid JSON → **184 ms**; normal child outputs are far smaller. Short-circuit when the whole/fence candidate parses, or try candidates lazily. |
| L28 | `src:443-449,521-523,725-734` | OK | `failureDetail` covers non-completed `stopReason`, `parseError`, `diagnostic`, and `error`; planner error and failed-question sections carry it (`停止原因：…；结构化输出无效：…；诊断：…`); tested all four. |
| L29 | `src:443-449` | OK | Planner failure modes all throw with an actionable hint: non-completed, no JSON, schema violations, zero questions (tested; zero-question message does not spell out "0 questions" — minor wording only). |
| L30 | `src:450-457,625-637,640-672` | OK | Planner path: blind `coverage_gaps` become `盲区侦察` questions; `planText` includes scope/dimensions/gaps; prompts carry question keywords/acceptance and the JSON contract. Tested: labels, blind recon prompt, plan text in report. |
| L31 | `src:468-502` | OK | Adaptive loop under text mode: high-priority `gaps` → deduped follow-up questions next round; round cap `depth+1`; tested: round-2 prompt contains `补充研究` + gap text, `rounds=2`, counts consistent. |
| L32 | `src:477-486,515-528` | OK | Failure isolation: one researcher failing JSON validation only marks its own section; others complete; `completed+failed+skipped === subquestions` holds in every harness run. |
| L33 | `src:328-340,470-476,517-528` | OK | Budget: synthesis/review slots reserved before research; hard cap respected (5 questions, cap 3 → 2 researched + 3 `skipped`, synth ran); `BudgetExceeded` only where unavoidable. |
| L34 | `src:474,590-622` | OK | Concurrency: max high-water 2 with `maxParallel:2` across 5 questions; workers stop on first fatal error and settle before rethrow. |
| L35 | `src:535-567` | OK | Synthesis failure (rejection or empty text) falls back to the evidence report with a note; review failure falls back to the review note; review present when `review:true` (tested). |
| L36 | `src:313-337,276-302` | OK | `exec.agent` required; empty topic, `depth ∉ {1,2,3}` (`0`, `4`, `2.5`), and invalid config (`maxParallel 0/2.5`, `maxTotalAgents -1`) throw **before** any activation (tested: 0 activations). |
| L37 | `src:570-579,238-257` | OK | Returned canonical value matches the compiled output schema (0 violations); `render` returns the `report` + `review` projection (tested). |
| L38 | `src:374-375,384-389,414-418` | OK | Cancel mid-research: rejects with the abort reason, in-flight children disposed 2/2 (tested in harness #2; rejection accounting was measured separately in harness #3 → 0). |
| L39 | `src:378-381` | OK | Abort during publication: dispose 1/1 then abort reason (tested). |
| L40 | `src:362-365` | OK | Abort while `startActivation` is still pending (seam rejects): abort reason returned, 0 disposals (tested). |
| L41 | `src:368-373,414-418` | OK | A rejecting `dispose()` is swallowed; the run still resolves (tested `dispose` throws → `ok:true`). |
| L42 | `src:634-636,667-671` | OK | Prompts: both planner and researcher end with "最终回复只包含一个 JSON 对象 … 不要使用 Markdown 代码块，不要调用任何结构化输出工具，不要输出任何其他文字"; no `structured_output` token; JSON field shapes match the schemas. |
| L43 | `src:653,667-671`; `$B/dsh-web-app/presets/ptc.patch.yml:115-116`; `$B/dsh-tools/README.md:71` | **RISK** (low) | Prompts assume **native** tool presentation ("用内置的 web_search 工具搜索", "不要使用除 web_search / web_fetch 以外的工具"). Under the 0.4 `ptc` preset a child's root exposes only `run_code` (tools are reached inside the program/SDK); the chat preset also restricts the tool set. Children inherit the parent preset, so a PTC-parent's children get PTC roots. Wording should allow "若工具通过 run_code/SDK 提供，请在程序中调用 web_search/web_fetch"; verify visibility/restriction for non-standard presets. |
| L44 | `src:463,484` | OK | `results` Map is written but never read (dead code, harmless; unchanged from the prior audit). |
| L45 | `src:194-268` | OK | `apply` registers exactly one tool and logs via optional `ctx.logger`; ignoring the returned disposer matches shipped plugins (`ctx.tools.register` effect; `$B/dsh-tools/README.md:45-47`). |
| L46 | `src:276-302` | OK | Config validation and `reviewerModel ?? synthesizerModel` fallback; defaults 4/32/`spawn` match `docs/CONTRACT.md:45-58`. |
| L47 | `types/index.d.ts:37` | **RISK** (low) | `Config: Record<string, unknown>` still under-describes the runtime `z.object(...)` schema (no `.parse`/inference); unchanged from §6 of `COMPAT.md`. No runtime impact; declare it as the schemastery schema type if consumers need it. |
| L48 | `docs/CONTRACT.md:90-112,150-177` | OK | The rewritten contract matches the implementation (flat spec, JSON-in-text, strict whole-reply root rule, failure detail, report structure, per-role labels); only the zero-question reason wording noted in L29 differs slightly. |

**§3 counts: OK 36, RISK 11 (L05, L15, L16, L17, L23, L24, L25, L26, L27, L43, L47), BUG 0.**

---

## 4. Residual risks / known limitations

- **R1 — Text-based structured output is heuristic.** DSH 0.4 removed schema-constrained child output
  (`subagent-results`); the plugin now trusts a JSON object in free text and validates afterward.
  No retry on parse/schema failure: a research child that answers in prose is simply `failed`, and
  a planner that does is a hard tool error. Recommendations: (a) accept the first **schema-valid**
  candidate (fixes L23), (b) optionally retry once with "仅输出 JSON" for structured roles, (c) add
  the "no extra fields" sentence to both prompts (L25).
- **R2 — Parser edge semantics** (L24, L26, L27): fenced/prose array-of-objects is rescued while a
  bare array root is rejected; `max-tokens` with complete JSON is discarded; extraction is quadratic
  on pathological unmatched-brace text (184 ms at 28 KB/4 000 braces). All benign for normal model
  output, but worth tightening if the plugin is used with weak models or long reports.
- **R3 — No delegation-depth cap / recursive use** (L15): the tool is root-registered and inherited
  by children; the seam does not cap depth unless `maxDepth` is passed (0.4 README:49). A child
  calling `deep_research` can nest until `maxActiveSubagents`/budget stops it. Consider a
  `maxDepth` (e.g. 1) or a child-scope restriction.
- **R4 — PTC/chat presentation** (L43): prompts name `web_search`/`web_fetch` directly; under the
  `ptc` preset children call them through `run_code`/SDK, and the `chat` preset restricts tools.
  Verify behaviour with a PTC-preset session and adjust prompt wording / document preset caveats.
- **R5 — Capacity coupling** (L16): `maxParallel` (default 4) is safe against the default
  `maxActiveSubagents` 8, but not clamped; exceeding the live pool (or a shared parent tree with
  other children) rejects `ACTIVATION_LIMIT_REACHED` and currently fails the whole call. Clamp or
  degrade per child.
- **R6 — Model override validation** (L17): `agentOptions.model` is validated by the seam
  (`llm.resolveCallConfig`); an invalid model aborts the call, and the override needs the parent's
  complete current route. A route change clears the inherited `reasoningEffort` (verified in 0.4
  `resolveChildAgentOptions`). Document that configured model ids must be valid (provider inherited).
- **R7 — Live seam behaviour untested here (no quota).** Cancellation/disposal/result settlement,
  `delivery:'caller'`, capacity and the tool's registration at boot were verified against the 0.4
  `.d.ts`/README and a **fake async seam** (plus the Lead's unit suite and the profile-verifier's
  real-boot check, which are separate workstreams). No live model call exercised the JSON contract
  end-to-end; real-model JSON compliance remains the main operational risk (R1). Real seam notes
  relied on: `result` resolves after handle cleanup/settlement; `dispose()` is a memoized close
  (`$B/dsh-subagent/lib/index.js:1981-1986`), natural local settlement closes the activation
  (`:2169-2218`); start rejects before publication when the signal aborts (`README:163-165`).
- **R8 — Engine/peer range nuance** (M21): `engines.dsh ^0.4.0-rc.2` correctly rejects `0.5.0-rc.1`
  and `0.3.x`; peers are ignored while `engines.dsh` is present, and the peer range
  `>=0.4.0-rc.2 <0.5.0` alone would admit `0.5.0-rc.1`. Keep `engines.dsh`; tighten the peer bound to
  `<0.5.0-0` only if it ever becomes authoritative.
- **R9 — Node requirement**: `engines.node ^24.22.3 || >=26.13.1` mirrors DSH 0.4; older Node 24.9+
  (the DSH 0.3 floor) is excluded. Runtime here is Node v26.15.1. npm treats `engines` as advisory
  unless `engine-strict` is set; DSH's own requirement is the hard one.
- **R10 — Unchanged tool-contract limitations** from the 0.2 audit: no `timeoutMs` (cooperative
  cancel only), unbounded report/appendix size, `render`'s `ok:false` branch unreachable, `results`
  Map dead code, `Config` declaration looseness (L44/L47).
- **R11 — Composition assumptions**: root `tools` + `subagents` (verified in 0.4 base/web/headless;
  no preset isolates them); tool visibility in non-standard presets (chat restricts tools; PTC binds
  the root-registered tool inside `run_code` instead of direct calls). If a future profile moves
  `subagents` into an isolated preset group, `inject: ['subagents']` would leave the row pending.
- **R12 — Docs/packaging in flux (out of scope, observed)**: `docs/VERIFICATION.md` is still the
  0.2.1-rc.3 report at audit time while `README.md:189` links it as the full report; the `0.3.0`
  CHANGELOG/README edits are present; `docs/COMPAT.md` (0.2.x audit) is intentionally retained;
  `cordis.patch.yml:6-10` carries the stale workflowEngine comment (L05); `package.json:13` keyword
  `workflow` is legacy. Re-check the published `files` surface (`docs/` is shipped) before release.

---

## 5. How this was verified (no API quota)

All checks were static or in-process; no model/API request was made; the installation and `~/.dsh`
were read only; harnesses ran in ephemeral `/tmp` directories against copies of `src/index.js` with a
`node_modules` symlink to the 0.4 installation's packages. Runtime: `dsh --version` → `0.4.0-rc.2`,
`node --version` → `v26.15.1`.

```text
# 0. identity / syntax
sha256sum src/index.js          # 4f2f7241dc439dd92a3ec3f7d25cacb4405d512bc1c85fa7d8f11d6ffa9f347d
wc -l src/index.js              # 891
node --check src/index.js       # SYNTAX_OK
# 1. installed contracts (read): $D/docs/upgrade-guide/README.md + v0.2.1-rc.3 … v0.4.0-alpha.3 guides;
#    $B/dsh-subagent/{README.md,lib/types/types.d.ts,lib/types/index.d.ts,lib/index.js};
#    $B/dsh-tools/{README.md,lib/types/{index,contracts,schema,json-schema}.d.ts,lib/types/{schema,json-schema}.js};
#    $B/dsh-base/cordis.patch.yml; $B/dsh-web-app/{cordis.patch.yml,presets/*.patch.yml};
#    $B/dsh-app-boot/lib/index.js; $B/dsh-llm/lib/types/types.d.ts; $B/cordis/lib/types/context.d.ts
# 2. semver matrix (installed semver, includePrerelease:true):
#    ^0.4.0-rc.2 => 0.4.0-rc.2/rc.3/0.4.0/0.4.1/0.4.1-alpha.1 true; 0.5.0-rc.1/0.5.0/0.3.0/0.2.1-rc.3 false
#    evaluatePluginCompatibility(plugin, {}, v): COMPATIBLE for 0.4.0-rc.2/0.4.0/0.4.1-alpha.1/0.4.1;
#    incompatible for 0.5.0-rc.1/0.5.0/0.3.0-rc.4/0.3.0/0.2.1-rc.3
# 3. harness #1 (real installed defineTool/validateJsonSchemaValue/assertObjectJsonSchema + fake async 0.4 seam):
#    - both role schemas pass assertObjectJsonSchema; validateJsonSchemaValue messages clean
#    - defineTool compiles: parameters required ["topic"], output required ["ok","report"], 8 output props
#    - happy path: labels 规划|研究·第1轮·1|综合|审查; disposals 4/4; ok:true; output schema 0 violations;
#      report = synth + appendix; recorded planner spec keys = delivery,label,parent,prompt,provider,signal;
#      planner prompt JSON-only; no structured_output token
#    - extractor (16 variants): bare, ```json, ```, prose, braces/escaped quotes in strings, split text blocks,
#      reasoning+text, fence+prose => OK; root array/null/scalar/string => rejected; invalid/trailing comma/
#      empty object/missing nested field/extra root & nested key/bad enum => failed with schema message;
#      two-objects-first-invalid => FAILED (L23); two-objects-first-valid => OK; invalid whole + valid fence => OK
#    - stop reasons: max-tokens/aborted with valid JSON => failed (停止原因); error+diagnostic => 诊断; result
#      rejection => failed (停止原因:error; 错误); planner variants: array/extra/zero-questions/max-tokens/
#      rejected all threw with reason; fenced planner JSON => ok
# 4. harness #2: concurrency maxLive=2 (maxParallel 2, 5 questions); budget cap 3 => 2 researched + 3 skipped;
#    follow-up round (gap → 补充研究 prompt, rounds=2); planner blind gaps (盲区侦察); model forwarding incl.
#    reviewer fallback; cancel mid-research (2/2 disposed, abort reason); abort during publication (1/1);
#    start rejection message; validation before activation (0 activations); config errors; synth/review
#    fallbacks; all-failed run (ok:true, failed 2); render; strict root null/number/string/array; researcher
#    prompt JSON-only; perf 28 KB/4000 braces = 184 ms
# 5. harness #3: abort while start pending (abort reason, 0 disposals); rejecting dispose contained
#    (ok:true); planner result rejection; fence-array-of-object and prose-array-of-object rescued (L24);
#    unhandledRejections: 0 (harness #3 is the only one that attached an unhandledRejection listener)
# 6. legacy-field grep: grep -n "request:\|outputSchema\|structured_output\|\.structured\|structured:" src/index.js
#    => request:/outputSchema only in comments (:348, :739); structured only as local parsed-object variable
#    (:443-522); no structured_output token
```

No BUG was found, so no immediate fix report was sent; the recommendations above are RISK-level and
none blocks loading on 0.4.0-rc.2. If `src/index.js` changes after sha `4f2f7241…`, re-run harness
3–5 and update §3 row numbers.

---

## 6. Verdict counts

| area | rows | OK | RISK | BUG |
|---|---|---|---|---|
| §2 API mapping (M01–M22) | 22 | 20 | 2 (M10, M21) | 0 |
| §3 line-level review (L01–L48, L07 merged into L05) | 47 | 36 | 11 | 0 |
| **Total** | **69** | **56** | **13** | **0** |

- **No open BUG.** The only 0.4 migration break that mattered — subagent structured output removal —
  is handled correctly (JSON-in-text + `validateJsonSchemaValue`), and the plugin sends no legacy
  fields.
- **No upgrade-guide item is missed in code.** All path guides that reach a used surface were read
  and are reflected in the implementation; the remaining 217 items touch surfaces the plugin does
  not use. One stale comment remains in `cordis.patch.yml:6-10` (L05).
- **RISK highlights**: text-based structured output without retry (R1/L23/L25), no depth cap and
  capacity coupling (L15/L16), PTC/chat prompt wording (L43), extraction perf/edge leniency
  (L24/L26/L27), model-override failure modes (L17).
- **Upgrade-path table (§1)** records guides read in full vs skipped per version; it carries no
  OK/RISK/BUG verdicts and is not counted above.
