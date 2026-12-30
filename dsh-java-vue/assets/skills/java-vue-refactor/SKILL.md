---
name: java-vue-refactor
description: "Plan and execute a DDD-first refactor of existing Java/Spring Boot and Vue code without changing behaviour: characterization tests, bounded-context slices, strangler moves, extraction of domain logic, frontend domain modules, and a verification gate with build/test proof. Use after an audit when the user accepts a migration or asks to fix architecture in code. Also triggers on 重构、DDD 改造、架构迁移、分层改造、代码重构、渐进式重构。"
whenToUse: "The user wants code changed (not just reported), and the target is a DDD-aligned structure or a modernisation step (Boot 3, Vue 3, package-by-context)."
---

# DDD-first refactoring

Refactoring is behaviour-preserving change under proof. Move one vertical slice at a time,
pin the behaviour before you touch it, and stop with a green build, passing tests, and a list of
what was intentionally not migrated. The target layout is `<skill-base>/../../docs/DDD-BASELINE.md`; recipes are
in `references/refactor-playbook.md`; the condensed layout is `references/target-layout.md`.

## When to use

- An audit exists (or the user accepts running one first) and the user asks to fix architecture
  in code: "refactor", "migrate to DDD", "fix the layering", "拆分领域".
- A dependency/runtime modernisation (Spring Boot 3, Java 17, Vue 3) is scoped and accepted.
- A specific slice of legacy code needs to move into the target layout.

Do not use it for a standalone bug fix (`java-backend`/`vue-frontend`), for reporting only
(`java-vue-audit`), or when the target architecture is still undecided (`ddd-architecture`).

## Preconditions (do not skip)

1. **An audit exists** — `java-vue-audit` report or equivalent findings for the scope.
2. **The target is agreed** — DDD baseline (default), the user's existing variant, or an
   explicit smaller target. State it in one sentence before editing.
3. **The scope is a slice** — one context, one use case, or one layer crossing. "Refactor the
   monolith" is not a slice.
4. **A verification command exists** — build, tests, lint. If none exists, Slice 0 is creating
   it (see "No tests" below).
5. **The user accepts the plan** — present the slice table and wait for confirmation unless they
   already said "execute".
6. **Every slice has a Git checkpoint** — a clean branch + one verified commit per slice, per
   `git-workflow`. A verified slice that is still uncommitted is unfinished work.
7. **Names are part of the slice** — apply `naming-conventions` to every new/renamed
   package, type, method, component, prop, and event; a public rename is a breaking change and
   needs a contract test + both stacks updated in the same slice.
8. **Structure is part of the slice** — place every moved/created type through
   `module-structure` (context/domain, layer, public surface); a directory move is one slice and
   never mixed with behaviour or naming changes.

## Workflow

### Phase 0 — Baseline and safety net

1. Record the baseline: `git status` clean or a stash/worktree, branch name, current build/test
   result. Never start on a dirty tree without a checkpoint commit.
2. Run the verification commands and save their output. If the build fails before your change,
   say so and fix or scope it out first.
3. If no tests exist: add **characterization tests** for the behaviour the slice will touch.
   Test through the outermost stable seam (HTTP endpoint or component), assert current
   behaviour including quirks, and do not "fix" behaviour while pinning it.

### Phase 1 — Model the target

1. Load `ddd-architecture` if the context map or aggregate boundary is unclear.
2. Draw the slice on the target layout: which existing classes move, which are replaced, which
   stay. Name the target packages/files.
3. List the invariants that must survive: validation rules, status transitions, idempotency,
   error responses, ordering, money/date semantics.
4. Write the slice table (below) before editing.

### Phase 2 — Execute one slice

For each slice:

1. Move/extract the minimum code. Keep public HTTP contracts unchanged unless the user agreed.
2. Adapt call sites; do not leave a duplicate implementation behind.
3. Run the narrowest test first, then the full verification set.
4. If a test fails, decide: the test pins old behaviour (update intentionally, with the user's
   agreement) or the refactor broke behaviour (fix the refactor).
5. Commit the slice only after the narrow and full verification pass: one Conventional Commit
   with code + tests together (`git-workflow`). Do not bundle unrelated cleanups, and do not
   leave a verified slice uncommitted at the end of the session.

### Phase 3 — Enforce the new boundary

Add the guard that prevents regression:

- **Backend**: ArchUnit rule (`domain..` must not depend on `org.springframework..`,
  `..infrastructure..`, or framework annotations), plus an architecture test in `src/test`.
- **Frontend**: an ESLint restriction or a simple grep test that forbids `axios` in
  `components/`/`views/`; a bundle-size or import-boundary check if the repo has one.
- **Contract**: an OpenAPI check or a typed client generation step when Java ↔ TS drift is a risk.

### Phase 4 — Verify and report

Run the completion gate, then write the report. A refactor is not done because it compiles; it is
done when the gate passes and the user knows what remains.

## Slice planning template

```markdown
| # | Slice | Before | After | Behaviour pinned by | Verify with | Rollback |
|---|---|---|---|---|---|---|
| 1 | Order aggregate | OrderEntity (anemic, JPA) | domain/model/Order + value objects | 6 domain unit tests | mvn -pl order-service test | revert commit |
| 2 | Repository port | OrderRepository extends JpaRepository | domain port + JpaOrderRepository | @DataJpaTest | mvn verify | revert |
| 3 | Thin controller | controller calls repository | controller → PlaceOrderHandler | @WebMvcTest + IT | mvn verify | revert |
| 4 | Frontend API layer | axios in components | domains/order/api/orderApi.ts | Vitest store/component tests | pnpm test | revert |
```

Rules for the table:

- Each slice ends with a green build and a proof.
- No slice mixes a dependency upgrade with a structure move.
- A slice that requires touching more than ~15 files should be split.
- The last slice deletes the legacy path and adds the boundary guard.

## Completion gate

```bash
# backend
mvn -q verify                 # or ./gradlew build
# frontend
pnpm lint && pnpm test        # or npm/yarn equivalents
# proof that the target holds
node <skill-base>/../../scripts/audit-scan.mjs --root <repo> --format json --severity high
# naming: new/renamed identifiers in the slice
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format json
# module boundaries: no new global-layer/cross-context/cycle finding
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
# git checkpoint: no oversized/secret/late commit
node <skill-base>/../../scripts/git-check.mjs --root <repo> --base main --conventional
```

The gate is:

- [ ] Build and tests pass, with output attached to the report.
- [ ] Lint passes; no new warnings.
- [ ] The scanner no longer reports the rules this slice targeted (or the remaining ones are
      listed as intentional).
- [ ] The boundary guard exists and fails when the old dependency is reintroduced.
- [ ] The report lists what was intentionally not migrated and why.
- [ ] Each completed slice has exactly one verified commit (Conventional Commit, code + tests);
      the working tree contains only the next slice.
- [ ] `naming-check` reports no blocking `NAME-J-*`/`NAME-F-*` for new or renamed identifiers;
      public renames update both stacks and the contract test.
- [ ] `module-check` reports no new `MOD-J-*`/`MOD-F-*` finding for the sliced scope; the
      context/domain boundary test still fails on a reintroduced edge.
- [ ] `git-check` reports no `critical`/`high` finding for the branch.

## No tests? Slice 0 is the test bootstrap

1. Pick one stable seam (HTTP endpoint or a pure domain function).
2. Add the smallest test runner the stack supports (JUnit 5 + `@SpringBootTest` or MockMvc;
   Vitest + Vue Test Utils).
3. Characterization tests assert **current** behaviour; do not change production code.
4. Only then start Slice 1.

## Error handling and rollback

- Keep the branch scoped to the plan; no drive-by refactors.
- Each slice is one commit (or one PR) with the tests that prove it.
- If a slice reveals a behaviour the tests cannot pin, stop and ask: is this a bug to fix
  separately, or behaviour to preserve?
- If verification fails after a reasonable attempt, revert to the last green slice and report
  the blocker instead of forcing it.

## Output contract

```markdown
## Refactor result
- Scope: <context / use case / layer crossing>
- Target: DDD baseline (or variant), with references
- Slices completed: N of M
- Verification: build <pass>, tests <pass>, lint <pass>, scanner <remaining>
- Git: <N commits, one per slice; branch <name>; working tree <clean / next slice>
- Boundary guard: <added / existing / not possible because ...>

## Slice log
| # | Change | Test proof | Commit |
|---|---|---|---|

## Not migrated (intentional)
- <legacy path> — reason, and the follow-up slice that will handle it.

## Risks / follow-ups
- ...
```

Write prose in the user's language; keep code, paths, and commands in English.

## Red flags

- Editing before a checkpoint or before the baseline tests run → stop.
- "While I'm here" changes inside a slice → split or discard.
- Package rename without moving behaviour → the boundary did not change; prove it with imports
  and tests.
- Tests updated to match broken behaviour without the user's agreement → stop and ask.
- A slice that touches both backend packages and frontend modules → split it.
- The scanner still reports the targeted rule after the slice → the slice is incomplete.
- A verified slice is still uncommitted, or several slices are bundled into one commit → fix the
  checkpoint before starting the next slice (`git-workflow`).
- A package/directory move is bundled with a behaviour, naming, or framework change → split it;
  follow `module-structure` and one slice per commit.
- The working tree contains a whole feature (>20 files) while the user waits for a result →
  commit the verified portion now; do not accumulate.

## Related skills

- `java-vue-audit` — produces the findings and priorities this skill executes.
- `ddd-architecture` — when context/aggregate boundaries are still open.
- `java-backend`, `vue-frontend` — mechanics inside a slice.
- `java-vue-review` — review each slice's diff before merge.
- `java-vue-stack` — re-detect after a dependency upgrade slice.
- `git-workflow` — commit cadence, message format, branch and PR rules for each slice.
- `naming-conventions` — names for every new/renamed identifier in a slice.
- `module-structure` — target module/directory placement, boundary checks, and remediation slices.
