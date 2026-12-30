# Module remediation playbook

Companion to `module-structure/SKILL.md`. This is the **整改** procedure: how to move an
existing Java/Vue repository to the target module layout without breaking behaviour. The
target rules are in `java-module-rules.md` / `frontend-module-rules.md`; slice execution
mechanics are shared with `java-vue-refactor` and `git-workflow`.

## 1. Hard remediation rules

| Rule | Requirement |
|---|---|
| `MOD-R-001` | **Inventory first.** Run `module-check`, `stack-detect`, and the test suite; record contexts, legacy folders, edges, cycles, sizes, and missing tests before moving anything. |
| `MOD-R-002` | **Target map before code.** Write the context map, target paths, owners, and a migration matrix. No directory is renamed without a target row. |
| `MOD-R-003` | **Freeze the baseline.** Add the boundary guard (ArchUnit/Spring Modulith or frontend import lint) with current exceptions, so new violations cannot be added while the old ones are being removed. |
| `MOD-R-004` | **Vertical slices only.** One slice = one use case/context crossing, not "all controllers" or "all components". A slice ends with a green build and one commit. |
| `MOD-R-005` | **Tests first.** Add a characterization test at the outermost stable seam for the slice; a pure move must be covered before and after. |
| `MOD-R-006` | **Behaviour-preserving moves.** A directory/package move is separate from behaviour, naming, dependency, or framework changes. No drive-by refactors. |
| `MOD-R-007` | **No mass `git mv`.** Move only the slice, update imports, run tests; do not move a whole tree and fix compile errors for days. |
| `MOD-R-008` | **Temporary adapters are allowed; permanent duplicates are not.** Keep a legacy bridge only while both paths exist; delete it when the boundary guard proves no imports remain. |
| `MOD-R-009` | **Boundary before build split.** Make package boundaries stable and tested before extracting Maven/Gradle/workspace modules. |
| `MOD-R-010` | **Cycles are inverted, not hidden.** Fix a cycle with a port/event or a context split; never by adding a `common` package, moving an entity to `shared`, or suppressing the test. |
| `MOD-R-011` | **Shared only primitives.** `shared` receives ids, money, result, errors, generic UI/lib—not aggregates, stores, or domain services. |
| `MOD-R-012` | **Verify and commit.** Each slice: `module-check` (no new finding), boundary guard green, build/tests/lint green, one Conventional Commit. |

## 2. Procedure

### Phase 0 — Baseline (read-only)

```bash
node <skill-base>/../../scripts/stack-detect.mjs --root <repo> --format json
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json --severity high
# existing test/build gate
mvn -q verify        # or ./gradlew test
pnpm lint && pnpm test
```

Record:

- contexts (or legacy global layers), file counts, sizes;
- cross-context import edges and cycles (from `module-check` JSON `backend.edges` /
  `frontend.edges`);
- missing domain segments, shared dumping grounds, global frontend folders;
- test coverage for the slices you will move (or the absence of it).

### Phase 1 — Target map

Produce a table, not a paragraph:

| Current | Target | Owner | Slice | Proof |
|---|---|---|---|---|
| `com.acme.controller.OrderController` | `com.acme.order.interfaces.rest.OrderController` | order team | 1 | characterization + @WebMvcTest |
| `com.acme.service.OrderService` | `order.application.command.*Handler` | order team | 2 | handler unit tests |

Also decide:

- context root convention (default `domains/`; FSD only if already used consistently);
- whether a context needs its own build module (usually after package boundaries are stable);
- the order of slices: start with a read-only or simple use case, not the largest aggregate;
- what is intentionally out of scope for this migration.

### Phase 2 — Freeze new violations

Add the guard before moving code:

- Java: an ArchUnit test (or Spring Modulith `ApplicationModules.verify()`) with the current
  violating edges listed as explicit, temporary exceptions.
- Frontend: `eslint-plugin-boundaries`/`dependency-cruiser` rules with current exceptions.
- CI runs the guard on every PR; the exception list may only shrink during the remediation.

Commit the guard separately (`test: add module boundary guard`). A guard added mid-migration
without a baseline will fail on old code and get disabled.

### Phase 3 — Slice recipes

#### A. Backend package-by-layer → context

1. Pick one use case (for example "place order") and add a characterization test.
2. Create `order/domain/model`, `order/domain/repository`, `order/application/command`,
   `order/infrastructure/persistence`, `order/interfaces/rest` as needed.
3. Move the minimum classes for that use case; update packages/imports; keep the old controller
   delegating to the new handler if the HTTP contract must stay stable.
4. Run the slice test, full build, `module-check`, and the boundary test.
5. Commit `refactor(order): move place-order into the order context`.
6. Repeat for the next use case; delete the legacy path only when no references remain.

Do not move `OrderEntity` to `domain` as-is: split persistence model (`OrderJpaEntity` in
`infrastructure`) from aggregate (`Order` in `domain`), and map between them.

#### B. Cross-context internal access

1. Identify the owner context of the imported type.
2. Add a published application port/use case or an interfaces DTO in the owner.
3. Replace the import in the caller; map types at the boundary.
4. If a callback is needed, use a domain event/outbox, not a reverse import.
5. Delete the old direct import; add a `MOD-J-004` rule to the guard.

#### C. Cycle between contexts

1. List the two edges and the concepts causing them.
2. Choose an inversion: published port (caller defines interface, owner implements), event,
   or context merge/split.
3. Move only one edge per slice; keep the guard exception list shrinking.
4. Never create `common`/`shared` for an aggregate just to break the cycle.

#### D. Shared/common cleanup

1. Inventory `shared`/`common`/`util` files and their consumers.
2. Classify: true primitive (keep/move to `shared`), generic utility (name it, move to
   `shared/<purpose>`), domain logic (move to its context), dead code (delete).
3. Update imports one consumer group per slice; run `module-check` (`MOD-J-006`).
4. `shared` must end with no context imports; add the ArchUnit rule.

#### E. Build module extraction (optional, after boundaries)

1. Stabilize packages and the boundary guard.
2. Create the module directory with its `pom.xml`/`build.gradle`; move source under standard
   roots.
3. Encode dependencies in the build (`implementation project(':order-domain')` etc.); make
   illegal dependencies fail the build.
4. Update the root aggregator/workspace; run a full build from the root.
5. Do this per deployable/context, never per technical layer.

#### F. Frontend flat tree → domains

1. Pick one feature/route (for example order list) and add component/store tests.
2. Create `domains/order/{api,model,stores,components,views,routes.ts}`.
3. Move API calls to `api/`, types/mappers to `model/`, state to `stores/`, UI to
   `components`/`views`; adapt router composition in `app/`.
4. Keep redirects/route paths unchanged; remove the old global folder only when no imports
   remain.
5. Run `module-check`, import lint, component/store tests, build.

#### G. Frontend cross-domain import/cycle

1. Decide the owner of the shared concept; extract a primitive to `shared/` or an API contract
   to the owner domain.
2. Replace deep import with the owner's `api/` or public `index.ts`; compose cross-domain UI in
   `app/`.
3. Run the import-boundary lint; add the rule to CI.
4. Never create a global store to break a cycle.

#### H. App/router ownership

1. Move route definitions into each domain's `routes.ts` (lazy components).
2. `app/router.ts` composes domain route modules only; no hand-written view imports.
3. Keep route names/paths; add a route-composition test.

## 3. Transitional state rules

Allowed while a slice is in flight:

- a legacy facade/controller delegating to the new handler;
- an adapter in `infrastructure` implementing a new port while the old repository remains;
- an `app/` composition importing both old and new frontend modules.

Forbidden even during transition:

- new code written in the legacy layer/folder;
- two long-lived implementations of the same use case;
- a `common` package introduced to silence a cycle;
- an ever-growing exception list in the boundary test;
- moving code and changing behaviour in the same commit.

## 4. Slice and commit discipline

- One slice ends with one commit (Conventional Commit):
  - `test: pin order placement behaviour`
  - `refactor(order): move place-order into the order context`
  - `refactor(web): move order view into domains/order`
  - `test: add module boundary guard`
- Commit size follows `git-workflow`: target ≤10 files/≤300 lines, never a whole-tree move.
- If a slice exceeds ~30 files or ~800 lines, split it (domain move, adapter move, frontend
  move).
- Do not mix naming changes (`naming-conventions`) with the move; rename in a separate slice.
- Run `git-check` before commit; run `module-check` and the boundary test after.

## 5. Completion criteria

- [ ] `module-check` reports no `MOD-J-001`, `MOD-J-004`, `MOD-J-005`, `MOD-F-001`,
      `MOD-F-003`, `MOD-F-004`, `MOD-F-005` for the migrated scope.
- [ ] No legacy global layer folders remain for migrated contexts; no empty directories.
- [ ] Context/domain graph is acyclic; boundary guard fails on a reintroduced edge.
- [ ] `shared` has no context imports and no aggregates.
- [ ] Tests mirror contexts/domains; characterization tests exist for moved behaviour.
- [ ] Build/tests/lint pass; scanner has no new high findings; each slice is one commit.
- [ ] Module map/ownership docs updated; exceptions documented with expiry.
- [ ] Intentional "not migrated yet" items are listed with the next slice.

## 6. Stop and rollback

Stop the slice and revert if:

- behaviour tests fail and the fix would change behaviour;
- the move requires touching unrelated modules to compile;
- a cycle cannot be broken without a design decision (context boundary, event contract);
- the slice exceeds the commit budget or the boundary guard exception list grows.

Roll back to the last green commit, leave the guard in place, and re-plan the slice. A failed
slice is cheaper than a half-migrated tree.
