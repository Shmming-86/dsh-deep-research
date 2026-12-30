---
name: module-structure
description: "Define, audit, and remediate source module/directory structure for Java + Vue code: bounded-context modules, package-by-feature vs package-by-layer, dependency direction, public/internal boundaries, cycles, shared modules, Maven/Gradle and frontend domain folders, and a slice-by-slice migration plan. Use when deciding where code belongs, reviewing a directory layout, splitting a module, or fixing a flat legacy tree. Also triggers on 模块划分、目录结构、包结构、分层架构、模块边界、代码整改、架构迁移。"
whenToUse: "A repository's module/directory layout must be designed, audited, or migrated, or a code change is being placed into the wrong module/layer."
---

# Module structure — where code lives, and how to fix it

The top-level directories are the architecture readers see first. They should **scream the
business capabilities**, not the framework or the technical layer. This skill defines the
physical module and directory rules for Java + Vue, the boundary checks, and a safe remediation
process. It complements `ddd-architecture` (what the contexts and aggregates are) and
`java-vue-refactor` (how code changes without changing behaviour).

## When to use

- Deciding where a new class, package, component, store, or page belongs.
- Reviewing a tree that is package-by-layer (`controller/service/repository/entity`) or has a
  flat frontend (`src/components`, `src/views`, global stores).
- Splitting a growing module, introducing a Maven/Gradle or frontend domain module, or fixing
  cross-module cycles.
- Planning a directory/package remediation after an audit.

## When not to use

- Deciding bounded contexts, aggregates, or context maps (`ddd-architecture`).
- Executing a behaviour-preserving code move (`java-vue-refactor`); this skill defines the rules
  and the plan, the refactor skill executes slices.
- Only naming identifiers (`naming-conventions`) or commit mechanics (`git-workflow`).

## Core principles

1. **Screaming architecture.** Top-level packages/folders name bounded contexts
   (`order`, `billing`, `inventory`), not frameworks or layers (`controllers`, `services`,
   `components`, `views`). A reader should identify the business before the technology.
2. **The dependency rule is physical.** `interfaces → application → domain`; `infrastructure`
   implements ports declared by `domain`/`application`. Directory imports must reflect that:
   inner modules never name outer modules, frameworks, or infrastructure.
3. **One context = one module.** A bounded context owns its domain, application, adapters, API
   surface, tests, and (when useful) its build module. A context is not split across global
   layer folders.
4. **Publish a narrow surface.** Other contexts may use only `application` ports/use cases and
   `interfaces` DTOs (and explicit shared primitives). Domain entities, repositories, and
   infrastructure types are internal.
5. **Shared is a sink, not a source.** `shared/`/`shared` contains stable cross-cutting
   primitives; it must not import a context, and it must not become a `common/util/helper`
   dumping ground. Cross-context coupling goes through ports/events, not shared domain logic.
6. **No cycles, and prove it.** Context graphs and frontend domain graphs must be acyclic.
   Enforce with ArchUnit/Spring Modulith (Java) or import-boundary lint (frontend), not reviewer
   memory.
7. **Remediate in vertical slices.** Move one context/use case at a time, tests first, one
   verified commit per slice. Never bulk-`git mv` a layer tree, never mix a move with behaviour
   or naming changes.

## Rule map

Full allowed/forbidden tables: `references/java-module-rules.md` and
`references/frontend-module-rules.md`. Remediation procedure:
`references/remediation-playbook.md`.

### Java

| Rule | Allowed ✅ | Forbidden ❌ |
|---|---|---|
| `MOD-J-001` layout | `com.acme.order.{domain,application,infrastructure,interfaces}` | `com.acme.controller`, `com.acme.service`, `com.acme.repository` as global layers |
| `MOD-J-002` completeness | context has the needed layers, or a documented subset | a context with only `domain` while controllers live elsewhere |
| `MOD-J-003` direction | domain imports only Java/domain; application imports domain; infrastructure implements ports | `domain` imports Spring/JPA/infrastructure; `application` imports infrastructure; `interfaces` imports repositories/entities |
| `MOD-J-004` cross-context | caller imports `other.application` port or `other.interfaces` DTO | imports `other.domain.model`, `other.infrastructure`, `other.domain.repository` |
| `MOD-J-005` cycles | `order → billing → shared` | `order ↔ billing` |
| `MOD-J-006` shared | `shared` has ids/money/result/errors only | `shared` imports a context; `common/util/helper` used by several contexts |
| `MOD-J-007` path | `src/main/java/com/acme/order/domain/...` matches package | file path and `package` declaration disagree |
| `MOD-J-008` source roots | `src/main/java`, `src/test/java` | Java files in repo root or resources |
| `MOD-J-009` size | context ≤80 production files / ≤5,000 lines (review budget) | one context swallows several subdomains; split before adding more |
| `MOD-J-010` build modules | one module per deployable/context when compile-time enforcement is needed | contexts sharing one artifact and relying on convention only |
| `MOD-J-011` public surface | public API/port is public; entities/repositories package-private or internal | public entity/repository exposed across contexts |
| `MOD-J-012` tests | `src/test/java` mirrors the context/package | production code in test roots; tests in an unrelated tree |
| `MOD-J-013` monorepo | `backend/`, `frontend/`, `docs/`, root build files | source folders scattered at repository root |

### Frontend

| Rule | Allowed ✅ | Forbidden ❌ |
|---|---|---|
| `MOD-F-001` layout | `src/domains/order/{api,model,stores,components,views,routes.ts}` | `src/components`, `src/views`, `src/stores`, `src/api` as global layers |
| `MOD-F-002` completeness | each domain has `api/` + `model/` (+ stores/views as needed) | a domain with only components/views; transport inside components |
| `MOD-F-003` cross-domain | import `domains/other/api` or an explicit public `index.ts` | `import ... from '../../billing/views/BillingView.vue'` |
| `MOD-F-004` cycles | `order → shared`, `app → order` | `order ↔ billing` deep imports |
| `MOD-F-005` shared/app | `shared/` has primitives and generic UI/lib; `app/` composes | `shared/` imports a domain; domain imports `src/utils`/`common` |
| `MOD-F-006` size | domain ≤80 production files / ≤5,000 lines | one folder bundles several features/routes |
| `MOD-F-007` context root | one of `domains/`, `features/`, `modules/` consistently | `domains/` and `features/` mixed |
| `MOD-F-008` app root | app has bootstrap/router/providers/composition | business logic or per-feature views in `app/` |
| `MOD-F-009` routes | each domain owns `routes.ts`; app router composes | a global route registry imports every view manually |
| `MOD-F-010` FSD alternative | if using Feature-Sliced Design, apply its layers/slices/segments and downward imports | FSD layers mixed with a domains tree |
| `MOD-F-011` tests | unit/component tests colocated in the domain; e2e in `tests/` | test-only code shipped in components; tests in a global tree only |
| `MOD-F-012` ownership | each domain has an owner and a one-paragraph module contract | orphan folders nobody owns |

## Workflow

### Phase 0 — Inventory the real structure

```bash
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/stack-detect.mjs --root <repo> --format json
```

`module-check` reports contexts, legacy layer layout, cross-context edges/cycles, shared
dumping grounds, frontend domain completeness, and deep imports. Read the tree yourself:
`src/main/java` packages and `frontend/src` folders are the primary evidence. Done when you can
name every context, its consumers, and every cycle/legacy folder.

### Phase 1 — Draw the target module map

1. Load `ddd-architecture` if the contexts are not settled; a directory map without contexts is
   just renaming.
2. For each context, list target packages/folders and the allowed dependencies
   (`references/java-module-rules.md` §2, `frontend-module-rules.md` §2).
3. Decide whether a context needs its own build module (Maven/Gradle/pnpm workspace) for
   compile-time enforcement; do not split build modules before package boundaries are stable.
4. Write the migration matrix: current path → target path, owner, slice order, test proof.
5. Freeze new violations first: add the boundary test/lint (ArchUnit/Spring Modulith or
   import-boundary lint) with the current exceptions, so each slice lowers the baseline.

### Phase 2 — Remediate one slice at a time

Follow `references/remediation-playbook.md`. The non-negotiable order:

```text
characterization test → move one vertical slice → update imports → run tests
→ run module-check + boundary test → commit one slice
```

A slice is a use case or context, not "all controllers". Directory moves and behaviour changes
are separate commits. Keep a temporary adapter/bridge while both paths exist; delete the legacy
path only when the guard proves no imports remain.

### Phase 3 — Verify and keep it

```bash
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
# Java: ArchUnit or Spring Modulith verification
mvn -q test
# frontend: import-boundary lint + tests
pnpm lint && pnpm test
node <skill-base>/../../scripts/git-check.mjs --root <repo> --base main --conventional
```

Completion for a slice: no new `MOD-*` finding; the boundary guard fails when the old import is
reintroduced; build/tests pass; the slice is one commit. Completion for the migration: no
legacy layer folders, no context cycles, `shared` has no context imports, and all new code enters
through the target layout.

## Output contract

```markdown
## Module map
| Context / module | Current path | Target path | Owner | Consumers |
|---|---|---|---|---|

## Findings
| Rule | Location | Problem | Remediation |
|---|---|---|---|
| MOD-J-001 | `com.acme.controller` | global layer layout | slice-by-slice package-by-context migration |

## Dependency graph
- contexts: <names>
- cross-context edges: <a → b>
- cycles: <none / a ↔ b>
- shared: <allowed primitives / violations>

## Remediation plan
| # | Slice | Move | Proof | Commit |
|---|---|---|---|---|
| 1 | order use case | controller/service/repository → order/{...} | characterization + ArchUnit | one commit |

## Verification
- module-check: <n> findings (ids)
- boundary guard: <test/lint command and result>
- build/tests: <commands and result>
```

Write prose in the user's language; paths, package names, rule ids, and commands stay English.

## Red flags

- A "module" is a global technical folder (`controllers/`, `services/`, `components/`) → not a
  module; it is a layer.
- A context imports another context's entity/repository/infrastructure → cross-context coupling
  by database, not by API.
- A cycle is "fixed" by adding a `common` package or by moving an entity into `shared` → the
  cycle remains, now hidden.
- A directory move is bundled with behavior, renaming, or a framework upgrade → split it.
- The `src/test/java` tree mirrors layer folders rather than contexts → tests will drift.
- A frontend domain imports `../other/views/...` or a global store → the domain boundary does not
  exist.
- A single context is >80 production files / >5,000 lines and keeps growing → split the
  subdomain before adding features.
- The boundary test has an ever-growing exception list → stop and fix the direction, not the
  test.

## Sources and versions

Full table with URLs in `references/tooling-and-review.md` §1. Primary sources:
Clean Architecture (Robert C. Martin, 2012 article / 2017 book, Dependency Rule); Hexagonal
Architecture / Ports & Adapters (Alistair Cockburn, 2005); Screaming Architecture (Robert C.
Martin, 2011); Domain-Driven Design (Eric Evans, 2003) and Implementing DDD (Vaughn Vernon,
2013); Spring Modulith 2.2.0 docs (module verification, internal API packages); ArchUnit 1.5.1
(layered/slices/cycle rules); Maven Standard Directory Layout (2026-11-27); Google Java Style
source structure; Feature-Sliced Design v2.1 (layers/slices/segments, public API, downward
imports); dependency-cruiser 18.8.0 / eslint-plugin-boundaries 7.4.5 for frontend import rules.

## Related skills

- `ddd-architecture` — decide contexts/aggregates before drawing directories.
- `java-vue-refactor` — execute the slice plan with tests first.
- `naming-conventions` — names inside each module.
- `git-workflow` — one verified commit per remediation slice.
- `java-vue-audit` — repo-wide findings and debt report.
- `java-vue-review` — check module boundaries in a diff.
