# Refactor playbook — recipes by scenario

Load the recipe that matches the slice. Each recipe states the trigger, the steps, the proof,
and the rollback. All of them assume the preconditions in `SKILL.md` (checkpoint, verification
command, agreed target).

## 1. Legacy MVC → DDD context (the main migration)

**Trigger:** package-by-layer `controller/service/repository/entity`, no domain behaviour.

1. Pick one context and one use case (for example "place an order").
2. Pin behaviour: an HTTP-level characterization test plus a service-level test for the rules.
3. Create `domain/model/<Aggregate>` with the fields the use case actually needs; move invariant
   checks and state transitions into methods. Delete setters that let callers break invariants.
4. Create `domain/repository/<Aggregate>Repository` as a port with use-case-shaped methods.
5. Move the JPA/MyBatis code to `infrastructure/persistence` and implement the port. Keep the
   old entity as a persistence model (`*JpaEntity`/`*DO`) with a converter.
6. Create `application/command/<UseCase>Handler` with `@Transactional`; call the port and the
   aggregate; return a result DTO.
7. Make the controller thin: bind + validate + call handler + map response DTO. Remove repository
   references and entity serialisation.
8. Add the ArchUnit rule; run `mvn verify`; run the scanner on the module.
9. Repeat for the next use case; do not rename unrelated packages.

**Proof:** HTTP contract unchanged, domain unit tests for invariants, adapter test, ArchUnit
green. **Rollback:** one commit per step.

## 2. Anemic entity → rich aggregate

**Trigger:** JV019, business rules in services, public setters everywhere.

1. List invariants from the service code and tests: which state transitions are legal, which
   values are non-null/positive, which combinations are forbidden.
2. Introduce value objects for concepts with rules (Money, OrderNo, Quantity); validate in the
   factory/constructor.
3. Replace setter sequences with intention methods (`order.cancel(reason)`, `order.addLine(...)`).
4. Keep a creation factory that enforces mandatory state; make illegal states unrepresentable.
5. Add domain tests per invariant and per transition; keep a test that proves the old service
   path still yields the same observable result.
6. Only then simplify the service into a handler that orchestrates.

**Proof:** domain tests fail when an invariant is removed (mutation check). **Rollback:** keep
the old entity as a persistence model until the port/adapter step lands.

## 3. Repository port + adapter

**Trigger:** `JpaRepository` injected in services/controllers; query methods encode business rules.

1. Define the port in `domain/repository` with methods named after use cases (`findById`,
   `save`, `findExpiredBefore`) — no `findByStatusAndAmountGreaterThan`.
2. Implement the adapter in `infrastructure/persistence`; map domain ↔ persistence model.
3. Do not expose `JpaRepository` outside the adapter. Use `@DataJpaTest` for the adapter.
4. Read-only queries: introduce a query port with explicit projections (record DTOs), not `Map`.
5. For N+1: batch load by ids or a fetch-join query; assert query count with Hibernate statistics
   or a Testcontainers query log.

**Proof:** adapter slice test; application handler test with a fake port. **Rollback:** adapter
can be swapped back; no schema change in the same slice.

## 4. Transaction boundary repair

**Trigger:** JV018, partial writes, `@Transactional` on controllers/repositories/private methods,
remote calls inside a transaction.

1. Move `@Transactional` to the public application handler method (one per use case).
2. Remove it from controllers and repositories.
3. Move remote calls and file I/O outside the transaction; use an outbox/event for consistency.
4. For optimistic locking add `@Version` on the persistence model and translate conflicts to a
   domain error.
5. Add a rollback test: force a failure after the first write and assert nothing persisted.

**Proof:** integration test observing rollback and conflict handling. **Rollback:** flag change
is isolated to annotations/methods.

## 5. SQL builder / string SQL → parameter binding

**Trigger:** JV009, JV022, dynamic sort/filter parameters.

1. Replace concatenated values with bound parameters (`?`, `:name`, MyBatis `#{}`).
2. For dynamic column/order-by, whitelist allowed identifiers in code; never bind identifiers.
3. Move native queries into the infrastructure adapter; return a read-model record.
4. Add a test with a payload containing `' OR 1=1 --` and assert it is treated as data.
5. Re-run the scanner: JV009/JV022 must disappear from the changed files.

## 6. Spring Boot 2.7 → 3.x / Java 17

**Trigger:** STACK-001/002, Boot 2.7 with Java 8/11, `javax.*` imports.

1. Upgrade Java first (17 or 21) and run the full suite; fix only toolchain issues.
2. Replace `javax.*` with `jakarta.*` (servlet, validation, persistence, annotation); let the
   compiler find them.
3. Upgrade Boot to 3.x and the Spring Cloud release train consistent with it.
4. Fix security config (`SecurityFilterChain` bean instead of `WebSecurityConfigurerAdapter`),
   deprecated APIs, and properties moved in Boot 3.
5. Remove the `spring-boot-properties-migrator` after it reports nothing.
6. Keep behavior tests green; do structure refactors in a **separate** slice.

**Proof:** `mvn verify` + app boots + scanner reports no JV021. **Rollback:** one commit per
phase (Java, namespace, Boot, config).

## 7. Frontend: components calling transport → API layer

**Trigger:** FE002, duplicated `axios.create`, hardcoded base URL.

1. Create `shared/lib/http.ts` with one client: base URL from env, auth interceptor, error
   normalisation to `ApiError`.
2. For one context, create `domains/<context>/api/<resource>.ts`; typed functions; map DTO →
   model in one place; export no raw axios.
3. Replace component calls with API functions. Keep loading/error/empty states; move async
   orchestration into the store or a composable.
4. Add Vitest tests for the API mapping and the store; add one Playwright flow for the page.
5. Remove unused interceptors and duplicate clients; grep for `axios`/`fetch` under
   `components/` and `views/` must be empty.

**Proof:** grep clean, tests pass, bundle build. **Rollback:** the API module is additive until
call sites are switched.

## 8. Frontend: Options API → `<script setup>`

**Trigger:** FE001 after Vue 3 migration.

1. One component at a time, starting at the leaves.
2. Convert `data` → `ref`/`reactive`; `computed` stays; `methods` → functions; lifecycle hooks →
   `onMounted`/`onUnmounted`; `watch` → `watch` with explicit sources.
3. Extract reusable behaviour into composables (`use<Domain>`) with cleanup in `onScopeDispose`.
4. Replace `this.$refs` with template refs and `$emit` with `defineEmits`.
5. Keep the rendered output identical; component tests assert props/emits and DOM.

**Proof:** component test + visual smoke; no Options API left in the context. **Rollback:**
component-level commits.

## 9. Cross-stack contract alignment

**Trigger:** Java DTO and TypeScript type drift, enum casing, date format, error envelope.

1. Capture the current contract from the running endpoint or OpenAPI (`/v3/api-docs`).
2. Generate or hand-write TypeScript types in `domains/<context>/api/types.ts`; do not hand-edit
   generated files.
3. Normalise at the API layer: dates → ISO strings or `Date` by policy; enums → string literal
   unions; nullability explicit; errors → one `ApiError` shape.
4. Add a contract test (backend: MockMvc JSON assertions; frontend: MSW fixture typed by the
   same schema).
5. Document one source of truth per contract; add a CI check when the repo supports it.

**Proof:** contract test both sides; `tsc --noEmit` passes. **Rollback:** types are additive.

## 10. No tests → characterization bootstrap

**Trigger:** STACK-010, refactor blocked by no proof.

1. Choose the outermost stable seam (HTTP or a pure function).
2. Add the runner: JUnit 5 + MockMvc/`@SpringBootTest` (backend), Vitest + Vue Test Utils
   (frontend).
3. Tests assert current output, including quirks; use fixtures/golden files for reports.
4. Mark slow tests and keep the fast suite under a few minutes.
5. Only after the suite is green, start the refactor.

Do not start with coverage goals; start with the behaviour the next slice will touch.
