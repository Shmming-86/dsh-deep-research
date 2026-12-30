# DSH compatibility

This plugin targets **DeepSeek Harness 0.4**: verified against `0.4.0-rc.2`, declared as
`engines.dsh: "^0.4.0-rc.2"`. The previous range (`>=0.2.1-rc.2 <0.3.0`) was written before
DSH 0.4 and is intentionally removed.

## 1. Surface used

The plugin is a Host-only skill bundle. It imports no `@deepseek-ai/*` package and calls one
DSH service:

| Surface | Usage | DSH 0.4 status |
|---|---|---|
| `ctx.skills.registerProvider(create)` | registers provider `dsh-java-vue` with 11 skill candidates | unchanged; `list(options)` / `get(candidate, options)` contract used |
| `ctx.skills` service | only dependency (`inject: ['skills']`) | available in the shipped `web`/`headless` root compositions |
| skill metadata | `name`, `description` (≤500), optional `whenToUse`, `invocation`, `source: 'bundled'`, `rank: 600`, `resourceBase` directory, `path`, `locator` | accepted by the 0.4 registry validation; `description` cap enforced by the provider |
| `SkillLookupOptions.signal` | forwarded to `readFile` in `get`; an aborted lookup rejects | unchanged; handled via optional chaining |

No tool, subagent, workflow, client, storage, session, or model APIs are used, so DSH 0.4
changes in those areas do not apply.

## 2. Upgrade-guide review (0.2.1-rc.3 → 0.4.0-rc.2)

Reviewed the installed upgrade index at
`$DSH_INSTALL_DIR/docs/upgrade-guide/README.md` and the guides touching the surfaces above:

| Guide | Effect on this plugin |
|---|---|
| `v0.4.0-rc.2/new-text-file-permissions` | none (no file writes by the plugin; repo tooling only) |
| `v0.4.0-alpha.3/llm-type-map-declarations` | none (no LLM types) |
| `v0.4.0-alpha.2/*` (agents, timer, forge, workspace, session search, PTC) | none (no such APIs) |
| `v0.4.0-alpha.1/*` (subagents, events, workspace) | none (no such APIs) |
| `v0.3.0-rc.4/*` (subagent results, tool registry, agent factory) | none (no tools/subagents) |
| `v0.3.0-rc.3/exec-host-allowed-hosts` | `SkillLookupOptions` gained `host` / `hostIsOnlyMachine`; this provider ignores them and serves the local bundled assets, which is valid for a local bundle |
| `v0.2.2-rc.3/upstream-skills-base-row` | the base profile adds the `upstream-skills` row; the `skill` row remains mounted in `web`, so `ctx.skills` resolves as before |
| `v0.2.2-alpha.3/office-skill-resources` | none; this plugin uses its own packaged `assets/` directory, not `DSH_BUNDLED_OFFICE_SKILLS` |

No removed or renamed API is used. The skill provider contract remains `list()`/`get()` with
candidate validation by the registry; `BUNDLED_SKILL_RANK` is still 600 in DSH 0.4.

## 3. Implementation changes for DSH 0.4

- **`engines.dsh: ^0.4.0-rc.2`** — accepts the running rc and 0.4.x, rejects 0.5+; an explicit
  SemVer range is required by DSH compatibility checks (`engines.dsh` alone decides when
  present).
- **Description cap** — DSH 0.4's model-facing catalog truncates descriptions at 500 UTF-16
  units (`dsh-tool-skill` default). `loadSkill` now rejects >500 at load time so a skill cannot
  be silently truncated; all 11 bundled descriptions are under the cap.
- **Duplicate names** — the provider rejects two skill folders declaring the same name at
  registration, because the registry hides later duplicates within one provider.
- **Abort-safe loading** — `get(candidate, options)` passes `options?.signal` to `readFile` and
  rejects on an aborted lookup.
- **Display metadata** — `locale/en.json` / `locale/zh.json` now summarize the 11 skills, how
  to load them (`skill` tool), the read-only/static nature of the scanners, and the need to
  verify findings. `meta.detail` is intentionally omitted; DSH 0.4 falls back to the packaged
  README (single-image detail preview is optional).
- **Reload** — after editing a linked local bundle, call `plugin_manager` `set_plugin` with
  `enabled: true` on the row (`include:java-vue-skill`); DSH 0.4 recomposes even when the row is
  already enabled. Re-installing the same spec returns `already-installed` and reloads nothing.

## 4. Verification

- Running CLI: `0.4.0-rc.2` (`DSH_INSTALL_DIR` manifest `@deepseek-ai/dsh`).
- Plugin manifest: `engines.dsh = ^0.4.0-rc.2`, version `0.5.0`.
- `plugin_manager` `set_plugin` (`include:java-vue-skill`, enabled) → `application: applied`.
- Skill catalog shows all 11 skills; `skill('java-vue')` and `skill('module-structure')` load.
- `npm test` → all tests pass, including the new compatibility/provider tests.

## 5. Source references

- Installed DSH 0.4.0-rc.2 docs: `$DSH_INSTALL_DIR/docs/upgrade-guide/README.md`,
  `$DSH_INSTALL_DIR/docs/upgrade-guide/v0.4.0-rc.2/*`, `v0.4.0-alpha.*`, `v0.3.*`.
- `@deepseek-ai/dsh-skill@0.4.0-rc.2` types/README (`registerProvider`, `SkillProvider`,
  `SkillLookupOptions`, `BUNDLED_SKILL_RANK = 600`).
- `@deepseek-ai/dsh-tool-skill@0.4.0-rc.2` (`DEFAULT_CATALOG_DESCRIPTION_MAX_LENGTH = 500`).
- `@deepseek-ai/dsh-package-manifest@0.4.0-rc.2` (`engines`, `dsh.bundle`, `dsh.client`).
- DSH 0.4 announcement / release notes (2026-12-27): DeepSeek Harness 0.4.0-rc.1 — session
  full-text search, auxiliary model settings, multi-directory workspaces; upgrade guides apply
  to plugin authors.
