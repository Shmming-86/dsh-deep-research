# @shmming/dsh-java-vue-skill

A **Java + Vue full-stack skill pack** for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH).
It ships eleven skills and five deterministic, read-only scanners:

- **detect** the current Java/Spring Boot + Vue stack (versions, modules, DDD maturity, upgrade risks),
- **audit** legacy code (rule-based findings + semantic review) into a prioritised report,
- **refactor** toward a DDD architecture in behaviour-preserving slices, with a verification gate,
- **review** a Java/Vue diff before merge and **enforce Git hygiene** (one verified commit per
  slice, Conventional Commits, small PRs),
- **apply hard naming rules** for Java and Vue identifiers (packages, types, methods, components,
  props/emits, CSS) instead of vague style advice,
- **define and remediate module/directory structure**: bounded-context modules, dependency
  direction, public/internal boundaries, cycles, and slice-by-slice migration.
- plus layer-level playbooks for Spring Boot backend and Vue 3 frontend engineering.

Designed after the mechanics of high-signal public skill packs (superpowers' ordering and
verification discipline, framework-aware Java/Vue review checklists) — original content, no
copied text. See [docs/REFERENCES.md](docs/REFERENCES.md).

## Install

```bash
# local checkout (absolute path), then restart or recompose the profile
dsh plugin --profile web add link:/data/code/dsh-plugin/dsh-java-vue
dsh --profile web
```

Or install from the Web UI (Plugins → local directory). The plugin needs only the root `skills`
service that the shipped `web` and `headless` compositions provide. It has no runtime npm
dependencies.

Requires **DSH `^0.4.0-rc.2`** (verified on 0.4.0-rc.2) and Node `^22.19 || >=24`.
The plugin uses only `ctx.skills.registerProvider`; the DSH 0.4 upgrade-guide review, API
surface, reload procedure and version verification are in [docs/DSH-COMPAT.md](docs/DSH-COMPAT.md).
For a linked local bundle, edit the files and call `plugin_manager` `set_plugin` with
`enabled: true` on the row; DSH 0.4 recomposes even when the row is already enabled.

## Skills

| Skill | Use it for |
|---|---|
| `java-vue` | Router: detect → audit → refactor, or review; default pipeline and non-negotiables |
| `java-vue-stack` | Stack profile: build, versions, modules, frameworks, DDD maturity, risks |
| `java-vue-audit` | Legacy-code audit: deterministic findings + semantic review + prioritised report |
| `java-vue-refactor` | DDD-first refactoring: characterization tests, slices, verification, rollback |
| `java-vue-review` | Diff/PR review with a blocking verdict and contract-drift checks |
| `git-workflow` | Commit after every verified slice; Conventional Commits, branches, PR size, releases, secret hygiene |
| `naming-conventions` | Decidable package/type/method/component/prop/emit/CSS rules with allowed and forbidden examples |
| `module-structure` | Context-first module/directory layout, dependency and cycle rules, remediation playbook |
| `java-backend` | Java 17/21 + Spring Boot 3 mechanics: handlers, aggregates, adapters, tests |
| `vue-frontend` | Vue 3 + TypeScript mechanics: domain modules, API layer, stores, tests |
| `ddd-architecture` | Strategic/tactical DDD: bounded contexts, aggregates, events, migration decisions |

Each skill loads on demand; `SKILL.md` bodies stay under ~260 lines and point to `references/`
files only when needed (progressive disclosure).

## Scanners

Both are dependency-free Node CLIs, read-only, and documented in [docs/CONTRACTS.md](docs/CONTRACTS.md).

```bash
# stack profile
node scripts/stack-detect.mjs --root /path/to/repo --format json
node scripts/stack-detect.mjs --root /path/to/repo --format markdown

# audit: 44 deterministic rules (JV*, FE*, X*) with severity/category filters
node scripts/audit-scan.mjs --root /path/to/repo --format json
node scripts/audit-scan.mjs --root /path/to/repo --format markdown --severity high

# git hygiene: uncommitted size, secret/generated files, commit/PR size, messages
node scripts/git-check.mjs --root /path/to/repo --base main --conventional

# naming: Java/Vue identifiers against the naming-conventions rules
node scripts/naming-check.mjs --root /path/to/repo --format json

# module structure: package/context layout, boundaries, cycles, frontend domains
node scripts/module-check.mjs --root /path/to/repo --format json
```

| Scanner | Detects |
|---|---|
| `stack-detect.mjs` | Maven/Gradle + Spring Boot/Java versions, persistence/messaging/security/testing stacks, Maven/Gradle multi-module and pnpm/npm/yarn workspaces, Vue 2/3 + router/state/UI/HTTP/testing, package layout, DDD maturity and boundary violations, EOL/upgrade risks |
| `git-check.mjs` | uncommitted/branch/commit size, secrets or generated output staged, missing `.gitignore`, stale branch, oversized or non-Conventional commits, work on trunk |
| `naming-check.mjs` | package/type/role-suffix/constant/field/method/parameter/local/generic/test/boolean naming; Vue component/composable/props/emits/type/constant/CSS/store naming |
| `module-check.mjs` | package-by-layer/global layers, context completeness, dependency direction, cross-context internals, cycles, shared/common dumping, package/path, frontend flat folders/cross-domain deep imports/domain cycles |
| `audit-scan.mjs` | controller→repository, business logic in controllers, god services, field injection, entity at the HTTP boundary, swallowed exceptions, SQL concatenation, MyBatis `${}`, N+1, missing validation, CORS wildcard, hardcoded secrets, DDD boundary violations, Options API in Vue 3, direct HTTP in components, `v-html`, keyless `v-for`, god stores, and more |

The scanners are the deterministic floor; the audit skill adds what regexes cannot see (domain
invariants, contract drift, security context, testability).

## DDD default

Every skill assumes the target layout in [docs/DDD-BASELINE.md](docs/DDD-BASELINE.md):

- backend: one package per bounded context, then `interfaces → application → domain` with
  `infrastructure` adapters; `domain` has no framework imports;
- frontend: `domains/<context>/{api,model,stores,components,views,routes.ts}` with a typed API
  layer between components and transport;
- migration: behavior-preserving vertical slices, characterization tests first, ArchUnit or
  equivalent boundary guard, build/test proof and one Git commit per slice.
- naming: ASCII English identifiers, domain glossary terms, approved role suffixes, one
  convention per repository (`naming-conventions`).
- modules: package/context first, dependency rule enforced, no context cycles, shared is a sink;
  remediation is slice-by-slice (`module-structure`).

When a repository already follows a coherent variant (hexagonal, clean, modular monolith), the
skills map to it instead of forcing renames.

## Example

> 审计这个仓库：`/data/code/dsh-plugin/dsh-java-vue/test/fixtures/legacy-mvc`

Expected flow: `java-vue` → `java-vue-stack` (Boot 2.7/Java 8, Vue 3, DDD none) →
`java-vue-audit` (~45 findings, ranked) → `java-vue-refactor` (slice plan, one commit per
slice). The clean
`test/fixtures/ddd-modular` reference audits with zero findings. Full walkthrough:
[docs/DEMO.md](docs/DEMO.md).

## Design references

- `obra/superpowers` — mandatory ordering, red flags, verification-before-completion.
- `jeffallan/claude-skills` Java Architect — framework-aware Java coverage benchmark.
- `awesome-skills/code-review-skill` — severity-mapped, file:line-bound review structure.
- Spring Boot 3, Vue 3, Pinia, ArchUnit, RFC 7807 official documentation.

Details and the "no copied text / no compatibility claimed" statement:
[docs/REFERENCES.md](docs/REFERENCES.md).

## Tests and verification

```bash
node --test test/*.test.mjs            # unit + fixture scans + git/naming/module checks + skill lint
node scripts/stack-detect.mjs --root test/fixtures/legacy-mvc --format markdown
node scripts/audit-scan.mjs --root test/fixtures/ddd-modular --format json   # 0 findings
node scripts/git-check.mjs --root . --base main --conventional                # commit hygiene
```

## Layout

```
src/                 Cordis plugin: skill provider (no deps)
assets/skills/       eleven SKILL.md files + on-demand references
scripts/             stack-detect.mjs, audit-scan.mjs, git-check.mjs, naming-check.mjs, module-check.mjs, shared lib
test/                unit, fixture, and skill-lint tests
docs/                contracts, DDD baseline, authoring guide, references, demo
locale/, icon.svg    bundle display resources
cordis.patch.yml     profile bundle patch (one root row)
```

## Limitations

- Heuristic detection: versions inherited from a BOM/parent may be reported as `null` when the
  scanner cannot resolve them; the skills require verification before a migration.
- The audit rules are static; runtime issues (query counts, production config, data state) need
  the verify steps in the report.
- The pack assumes a Java/Spring Boot backend and a Vue frontend. Other JVM frameworks or React
  are out of scope.
- Git conventions are defaults, not mandates: adopt the repository's existing policy when it is
  documented, and pass `--conventional` only when the team uses Conventional Commits.

## License

MIT.
