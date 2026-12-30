# Changelog

All notable changes to `@shmming/dsh-java-vue-skill` are documented here.
The format follows Keep a Changelog; this package uses semantic versioning.

## [0.5.0] — 2026-12-30

### Changed — DSH 0.4 support

- `engines.dsh` updated from `>=0.2.1-rc.2 <0.3.0` to **`^0.4.0-rc.2`** (verified against
  DSH 0.4.0-rc.2). The plugin only uses the stable `ctx.skills.registerProvider` seam, which
  is unchanged in 0.4; the upgrade-guide review is recorded in `docs/DSH-COMPAT.md`.
- Provider hardened for the 0.4 skill contract:
  - rejects frontmatter descriptions longer than 500 characters (DSH 0.4 catalog cap) instead
    of allowing silent truncation;
  - rejects duplicate skill names within one asset root at registration;
  - forwards `options?.signal` to `readFile` so an aborted lookup rejects;
  - export `MAX_SKILL_DESCRIPTION_LENGTH` for callers/tests.
- `locale/en.json` and `locale/zh.json` descriptions now summarize the 11 skills, how to load
  them with the `skill` tool, and the read-only/static limitation (DSH 0.4 plugin display
  guidance); `meta.detail` is intentionally omitted and the packaged README is the detail
  fallback.
- New `docs/DSH-COMPAT.md`: supported range, surfaces used, upgrade-guide review
  (0.2.1 → 0.4.0-rc.2), provider changes, reload recipe, verification and source references.

### Added

- `test/dsh-compat.test.mjs`: manifest range/exports/files, locale metadata plain-text and
  limitation checks, compatibility-document presence.
- `test/plugin.test.mjs`: duplicate-name rejection and aborted-lookup rejection tests;
  `test/frontmatter.test.mjs`: 500-character description boundary tests.
- Provider/type comments updated for DSH 0.4.

### Fixed

- A skill file that changes after registration re-reads its body on `get`; callers aborting a
  lookup no longer wait for the file read.

### Version

- version bumped to `0.5.0`.

## [0.4.0] — 2026-11-28

### Added

- **`module-structure` skill** (11th skill): context-first module/directory rules and a
  slice-by-slice remediation procedure for Java + Vue, with allowed/forbidden examples and
  source/version citations.
- `assets/skills/module-structure/references/java-module-rules.md`: target package layout,
  `MOD-J-001`–`013` (global layers, completeness, dependency direction, cross-context access,
  cycles, shared, package/path, source roots, size, build modules, public surface, tests,
  monorepo).
- `assets/skills/module-structure/references/frontend-module-rules.md`: domain-first layout,
  `MOD-F-001`–`012` (flat layers, completeness, cross-domain imports, cycles, shared/app,
  size, context roots, app composition, route ownership, FSD alternative, tests, ownership).
- `assets/skills/module-structure/references/remediation-playbook.md`: `MOD-R-001`–`012`,
  inventory/target-map/freeze/slice recipes for backend package-by-layer, cross-context,
  cycles, shared cleanup, build modules, frontend flat trees, cross-domain imports, routing.
- `assets/skills/module-structure/references/tooling-and-review.md`: sources/versions,
  `module-check` rule map, ArchUnit/Spring Modulith snippets, frontend boundary tooling,
  manual checklist, migration/exception policy, limitations.
- `scripts/module-check.mjs`: read-only Java/Vue module/directory checker (16 rules,
  JSON/Markdown/summary) with context/edge graph, cycles, package/path, source roots, and
  frontend domain checks.
- `test/module-check.test.mjs`: 9 tests covering clean/legacy fixtures, package-by-layer,
  dependency direction, cross-context, cycles, package/path, frontend flat/deep/cycle/shared,
  missing segments, mixed roots, truncation, and error handling.
- `java-vue`, `ddd-architecture`, `java-vue-refactor`, `java-vue-audit`, `java-vue-review`,
  `java-backend`, `vue-frontend`, and `naming-conventions` now cross-link to the module rules
  where a layout decision or check applies.

### Changed

- README/README.zh: eleven skills, five scanners, module rules and remediation.
- `docs/CONTRACTS.md`: `module-check` output contract (section 5).
- `docs/REFERENCES.md`: module/architecture sources and versions.
- `docs/DEMO.md`: module-check step and a module remediation walkthrough link.
- `docs/DDD-BASELINE.md`: definition of done includes the module boundary check.
- version bumped to `0.4.0`.

## [0.3.0] — 2026-11-17

### Added

- **`naming-conventions` skill** (10th skill): decidable naming rules for Java and
  Vue/TypeScript with allowed/forbidden examples, rule ids (`NAME-J-*`, `NAME-F-*`), and
  source/version citations (JLS SE 21, Oracle Code Conventions, Google Java Style, Effective
  Java Item 68, Vue 3.5 style guide, eslint-plugin-vue 10.12.1, typescript-eslint 8.73.0,
  Airbnb 19.0.4, Checkstyle 14.4.0).
- `assets/skills/naming-conventions/references/java-naming.md`: packages, types, role suffixes,
  constants, fields, methods, parameters, locals, generics, tests, booleans, annotations,
  ubiquitous language — each with compliant/non-compliant examples.
- `assets/skills/naming-conventions/references/frontend-naming.md`: component files/names,
  composables, props, emits/events, types/generics, constants, variables/functions, CSS
  classes/custom properties, module files, Pinia stores, handlers, tests, ubiquitous language.
- `assets/skills/naming-conventions/references/tooling-and-review.md`: source table, checker
  rule map, Checkstyle/ESLint wiring, manual checklist, migration policy, limitations.
- `assets/skills/naming-conventions/references/checkstyle-naming.xml` and
  `eslint-naming.config.mjs`: runnable configuration examples for the Java and Vue sides.
- `scripts/naming-check.mjs`: read-only scanner for the decidable rules, JSON/Markdown/summary,
  with `NAME-J-*` and `NAME-F-*` findings, line evidence, and fix guidance.
- `test/naming-check.test.mjs`: 9 tests covering clean/legacy fixtures, Java and Vue/TS
  violations, compliant identifiers, truncation, and error handling.
- `java-vue`, `java-backend`, `vue-frontend`, `java-vue-audit`, `java-vue-review`, and
  `java-vue-refactor` now include naming checkpoints/red lines and link to `naming-conventions`.

### Changed

- README/README.zh: ten skills, four scanners, naming rules and tooling.
- `docs/CONTRACTS.md`: `naming-check` output contract (section 4).
- `docs/REFERENCES.md`: naming sources and versions.
- `docs/DEMO.md`: naming-check step in the walkthrough.
- version bumped to `0.3.0`.

## [0.2.0] — 2026-11-12

### Added

- **`git-workflow` skill** (9th skill): commit cadence and Git hygiene for Java + Vue work —
  one commit per verified slice, atomic changes, Conventional Commits, short-lived trunk-based
  branches, protected `main`, small PRs, release tags/CHANGELOG, secret/generated-file hygiene,
  and rollback rules. Trigger words include 提交规范、分支管理、版本管理、代码入库.
- **`scripts/git-check.mjs`**: read-only Git hygiene check producing JSON/Markdown/summary.
  It reports oversized working trees, oversized commits/branches/PRs, secrets or generated
  output staged, missing `.gitignore`, stale branches, merge/rebase conflicts, Conventional
  Commit violations, and work directly on trunk. Thresholds are configurable.
- `assets/skills/git-workflow/references/git-conventions.md`: Conventional Commits table,
  branch naming, command recipes, hooks/CI gates, adoption checklist, and sources
  (Conventional Commits 1.0.0, Google Small CLs, Trunk Based Development, Chris Beams,
  git-scm, GitHub secret scanning/protected branches, SemVer).
- `test/git-check.test.mjs`: 10 tests covering clean/oversized/secret/generated/message cases
  and the not-a-repository error path.
- Router, refactor, review, audit, backend, and frontend skills now enforce the commit gate:
  a verified slice must be committed immediately with one Conventional Commit, and refactor
  completion requires `git-check` evidence.

### Changed

- README/README.zh: nine skills, three scanners, Git workflow and commit-gate documentation.
- `docs/CONTRACTS.md`: `git-check` output contract and thresholds.
- `docs/REFERENCES.md`: Git/source-control sources and the conventions borrowed conceptually.
- `docs/DDD-BASELINE.md`: definition of done includes one verified commit per slice.
- `docs/DEMO.md`: walkthrough now commits each verified slice and runs `git-check`.
- version bumped to `0.2.0`.

## [0.1.0] — 2026-11-09

### Added

- Bundled skill provider registered through `ctx.skills.registerProvider` (no runtime npm
  dependencies, assets read at registration, bodies re-read on every load).
- Eight skills:
  - `java-vue` — router and default detect → audit → refactor pipeline.
  - `java-vue-stack` — deterministic stack profile and compatibility analysis.
  - `java-vue-audit` — legacy-code audit with a prioritised report and semantic review.
  - `java-vue-refactor` — DDD-first, behaviour-preserving refactoring with a verification gate.
  - `java-vue-review` — diff/PR review with blocking verdict and cross-stack contract checks.
  - `java-backend` — Java 17/21 + Spring Boot 3 engineering mechanics.
  - `vue-frontend` — Vue 3 + TypeScript engineering mechanics.
  - `ddd-architecture` — strategic and tactical DDD decisions.
- `scripts/stack-detect.mjs` — Maven/Gradle + Spring Boot and Vue stack detection with module
  layout, DDD maturity, boundary violations, upgrade risks, JSON and Markdown output.
- `scripts/audit-scan.mjs` — 44 deterministic rules (JV* backend, FE* frontend, X* cross-stack)
  with severity/category filters, confidence, `dddImpact`, `refactorHint`, and `verify` fields.
- Shared rule catalogue (`assets/skills/java-vue-audit/references/rules.md`), DDD baseline,
  authoring guide, contracts, references, and a demo walkthrough.
- Two fixtures: `legacy-mvc` (deliberate legacy full stack, ~45 findings) and `ddd-modular`
  (clean reference, zero findings), plus `EXPECTED.md` files.
- Tests for the provider, frontmatter parser, scanner behaviour on both fixtures, and skill
  content lint (frontmatter, references, related skill names, script paths).

### Notes

- Read-only scanners never write to the audited repository.
- DDD is the default target; coherent existing variants are mapped, not renamed.
- No copied text from referenced skill packs; no compatibility or endorsement claimed.
