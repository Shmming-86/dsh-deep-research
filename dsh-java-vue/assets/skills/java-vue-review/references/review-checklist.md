# Review checklist

Reference for `java-vue-review`. Load it while reviewing a diff: use the severity mapping to
decide what blocks, walk the per-stack checklist for the changed files, and copy the comment
shape from the examples. It is a review aid, not a rule catalogue — the deterministic rule ids
and their full definitions live with `java-vue-audit`.

## 1. Severity and blocking mapping

| Severity | Meaning in a review | Verdict effect |
|---|---|---|
| `critical` | Exploitable security issue, auth bypass, data loss/corruption, prod-breaking contract | BLOCK |
| `high` | Contract drift, missing authz, broken layer boundary in new code, regression without a test, build/typecheck failing | BLOCK |
| `medium` | Edge-case risk, missing test on a risky path, N+1 on a changed query, boundary erosion, maintainability debt in new code | BLOCK only when a reachable `BUG`/`SEC`/`ARCH` consequence is shown; otherwise suggestion |
| `low` | Naming, formatting, duplication, dead code, file size | Suggestion |
| `info` | Context, note, question, follow-up observation | No action |

Categories: `BUG`, `SEC`, `PERF`, `ARCH`, `MAIN`, `TEST`, `FE`, `X`. Inferred findings carry
`confidence: medium` and a named `verify` step; they do not block until verified.

## 2. Backend checklist (Java / Spring)

**Boundary and contracts**
- [ ] New/changed endpoint is thin: binding, validation, one application call, response mapping.
- [ ] No repository call or business branch in a controller (`JV001`, `JV002`).
- [ ] Entity never serialised; response DTO and mapper used (`JV006`); no `Map<String,Object>` API (`JV023`).
- [ ] Request DTO is not bound straight to an entity (mass assignment); `@Valid` present (`JV016`).
- [ ] `@Transactional` on the public application handler, correct propagation, not on private/self-invoked methods (`JV018`); queries `readOnly`.
- [ ] Domain package has no Spring/JPA/Jackson imports; dependencies point inward (`JV011`, `JV020`).

**Correctness and data**
- [ ] Null/empty/not-found mapped to a real status, not a 500 or an `Optional.get()`.
- [ ] Money and ids are not silently rounded; `Long` ids above 2^53 handled at the contract.
- [ ] Dates stored UTC and serialised ISO-8601; date-only vs instant is explicit.
- [ ] Pagination bounded; no unbounded `findAll`; new query does not introduce N+1 (`JV017`).
- [ ] Optimistic locking / idempotency where the changed flow can double-submit.
- [ ] Exceptions not swallowed (`JV007`); logs are structured and free of PII (`JV008`, `JV012`).

**Migration and safety**
- [ ] API change is additive or versioned; rename/removal has a client transition plan.
- [ ] DB migration is versioned, reversible or has a backfill/rollback plan; destructive DDL flagged.
- [ ] Spring Boot 3 diff uses `jakarta.*`, not `javax.*` (`JV021`); new dependency is justified.
- [ ] Tests: unit for domain rules, slice for web, Testcontainers for changed SQL.

## 3. Frontend checklist (Vue 3 / TypeScript)

**Boundary and contracts**
- [ ] Components/stores call `api/` functions; no `axios`/`fetch` in a view (`FE002`), no hardcoded URL (`FE010`).
- [ ] DTO types mirror the wire shape; mapping lives in `model/mappers.ts`; model types feed the UI.
- [ ] No `any`/`as` added on a boundary type (`FE009`); enum unions handle unknown values.
- [ ] Props/emits are type-only and match the parent; `v-model` uses `defineModel<T>()`.
- [ ] No `v-html`/`innerHTML` with dynamic content (`FE003`, `FE018`); no `eval`/`new Function` (`FE017`).

**State, router, and UI**
- [ ] Setup store per context, no god store (`FE012`); no cross-domain store/component imports.
- [ ] Async state is one enum; loading, error, empty, and stale-response handling all present.
- [ ] `v-for` has a stable key, not the index (`FE005`, `FE013`); `v-if`/`v-for` separated (`FE006`).
- [ ] Routes lazy-loaded, names typed, guards in `app/`; route params typed and validated.
- [ ] Derived state is `computed`; watchers only for side effects; heavy data uses `shallowRef`.
- [ ] Interactive elements are semantic, labelled, keyboard-reachable, and announce async errors.
- [ ] Tests cover a failure state, not only the happy path; MSW used instead of mocking axios.

**Migration hygiene**
- [ ] No Vue 2 leftovers in a Vue 3 file: Options API (`FE001`), filters (`FE008`), `$set` (`FE007`), instance event bus (`FE014`).
- [ ] Removed behaviour has a replacement; coexistence (if page-by-page) is explicit.
- [ ] Secrets are not in `VITE_*` (`X001`), web storage tokens, or the bundle.

## 4. Comment shape and phrasing

Every blocking comment has four parts: location, observed fact, consequence, minimal fix. Mark
non-blocking comments with `Non-blocking:` so the verdict stays unambiguous.

**Bad:** "This type looks wrong."
**Good:** "`OrderResponse.id` is `Long` but `Order.id` is `number` (`domains/order/model/types.ts:12`); ids above 2^53 are silently corrupted. Serialise `id` as a string in the DTO and keep `string` in TS."

**Bad:** "Possible NPE here."
**Good:** "`findOrder` returns `Optional.empty()` and `OrderController.java:57` calls `.get()`, so a missing order returns 500 instead of 404. Return `orElseThrow(() -> new OrderNotFoundException(id))`."

**Bad:** "Need auth."
**Good:** "`GET /api/orders/{id}` is authenticated but not scoped to the caller; `findById` returns any tenant's order. Add the owner/tenant predicate (or `@PreAuthorize`) and a test where user B gets 404 for A's order."

**Bad:** "v-html is dangerous."
**Good:** "`OrderNotes.vue:18` renders user notes with `v-html`; a note containing `<img onerror=...>` executes in every viewer's session. Render as text (`{{ order.note }}`), or sanitise at the ACL boundary if markup is a product requirement."

**Bad:** "Add tests."
**Good:** "The new retry branch in `orderStore.load` is untested. Add a component test where the second call returns 500 and the UI shows the error state (MSW), otherwise the regression that motivated this change can return silently."

**Bad:** "Rename this variable, it's bad."
**Good:** "Non-blocking: `data2` at `OrderView.vue:31` shadows the outer `data`; `order` reads better in the next diff. No behaviour change, defer if you prefer."

## 5. Scanner anchors

When a deterministic finding sits on a changed line, cite its id and explain the consequence
instead of restating the scanner title. Do not list unmodified findings.

| Diff situation | Anchor id | Review comment focus |
|---|---|---|
| Controller injects a repository | `JV001` | Move the call to an application handler; name the endpoint |
| Entity returned from a controller | `JV006` | Entity leaks persistence state; add a response DTO |
| `Map<String,Object>` response | `JV023` | No contract; define a DTO so the Vue type can exist |
| Component imports `axios` | `FE002` | Bypasses `ApiError` and mapping; call `api/` |
| `v-for` without key | `FE005` | DOM reuse bug on reorder; use the entity id |
| Vue 2 filter in Vue 3 code | `FE008` | Dead in Vue 3; move to `computed` |
| Client token in web storage | `FE016` | XSS grants session theft; use httpOnly cookie or in-memory |
| `VITE_*` secret | `X001` | Value ships to every browser; rotate and move server-side |
