---
name: java-backend
description: "Implement or refactor Java 17/21 + Spring Boot 3 backend code in the DDD target layout: thin controllers, application-service transaction boundaries, aggregates and value objects, DTO mapping, jakarta validation, RFC 7807 errors, JPA/MyBatis persistence, concurrency, security, testing, ArchUnit, observability. Use when adding or repairing a Spring endpoint, use case, aggregate, adapter, migration, or failing test. Also triggers on 后端开发、Spring Boot、Java 重构、接口开发、事务、分层架构。"
whenToUse: "A concrete Java/Spring artifact (endpoint, handler, aggregate, adapter, migration, failing test) is in scope and the skill should change code or tests."
---

# Java backend engineering — Spring Boot 3, Java 17/21

Change Java backend code without breaking behaviour: place every class in the DDD target
layout, keep controllers thin, put the transaction boundary on application handlers, and prove
each change with a test that would fail before it. Default stance: the smallest
behaviour-preserving slice that ends in a green build — never a big-bang package rename.

`references/spring-checklist.md` holds the version-gated checklist and copy-paste code recipes.
Load it when you need a concrete Spring idiom, a Boot 3.x migration flag, or a test scaffold;
the body below is the decision layer.

## When to use

- "Add an endpoint / use case for X" with rules, persistence, and tests in scope.
- "This service is 800 lines and does everything" — extract domain logic into handlers/aggregates.
- "The list endpoint is slow / fires hundreds of queries" — N+1 triage and fix.
- "Upgrade Spring Boot 2.7 → 3.2/3.3, migrate javax imports to jakarta".
- "The transaction does not roll back / partial writes" or "double submit creates two rows".
- "Return proper errors / validation messages / problem details for the frontend".
- A failing backend test that must be fixed without breaking the HTTP contract.

## When not to use

- `ddd-architecture` — no code yet; deciding bounded contexts, aggregates, context map, or whether DDD fits at all.
- `java-vue-audit` — findings-only scan with no edits; use it when the user asks "what is wrong", not "fix it".
- `java-vue-review` — diff/PR review with a blocking verdict, not implementation.
- `java-vue-refactor` — executing a multi-module migration plan the user already accepted.
- `java-vue-stack` — only detecting the stack profile; no code changes.
- `vue-frontend` — Vue 3/TypeScript work; `java-vue` routes a mixed full-stack request.

## Core principles

1. **Dependencies point inward.** `interfaces → application → domain`; `infrastructure` implements ports declared by `domain`. `domain` compiles with no Spring, JPA, Jackson, or MyBatis imports (DDD-BASELINE §3).
2. **A controller binds, validates, calls once, and maps.** No business branching, no repository calls, no `@Transactional` in `interfaces`.
3. **The transaction boundary is the application handler.** `@Transactional` on the handler method; never on a controller, repository, or private/self-invoked method; no remote HTTP calls inside a transaction.
4. **Invariants live in the aggregate.** Input shape is validated at the boundary (jakarta), business rules throw domain exceptions from the model — do not duplicate the same rule in both places.
5. **Entities never cross the HTTP boundary.** Request/response DTOs are records in `interfaces/rest/dto`, mapped explicitly once; this is also the mass-assignment defence.
6. **Measure persistence before optimizing it.** Every N+1, batch, or locking change ships with a test that observes query count, row count, or version conflict.
7. **Every change ships with the lowest test that can fail.** Refactors start with a characterization test; fixes start with a failing test.

## Workflow

### Phase 0 — Detect what you are editing

```bash
node ../../scripts/stack-detect.mjs --root <repo> --format json
node ../../scripts/audit-scan.mjs --root <repo> --format json --severity high
```

Both are read-only; run them from the plugin that ships this skill (`<skill-base>/../../scripts/`),
pointing `--root` at the repository under change. Read `backend.modules[].layers`,
`backend.modules[].ddd.layout`, `backend.springBootVersion`, `backend.javaVersion`, and the
`ARCH`/`TEST` findings. Done when you can state, in one line: layout (`legacy | partial | ddd`),
Boot/Java version, persistence stack, and the top structural finding. If no Java/Spring project
is detected, stop and report that rather than inventing a layout.

### Phase 1 — Place the code before writing it

- New HTTP entry point → `<context>/interfaces/rest/`; scheduled/MQ entry points → `interfaces/job|messaging/`.
- Use-case orchestration → `application/command/...Handler` or `application/query/...Handler`.
- State + invariants → `domain/model/`; repository port → `domain/repository/`; cross-aggregate rule → `domain/service/`.
- Spring, JPA, SQL, HTTP clients → `infrastructure/` only.
- `shared/` only for immutable primitives used by two or more contexts (ids, money, error codes).

Done when each new class has exactly one defensible home and nothing was added to `shared/`
"just in case". If the layout is `legacy`, see Phase 4 before renaming anything.

### Phase 2 — Write the vertical slice

1. Request/response records with jakarta constraints in `interfaces/rest/dto`; agree field names with the frontend API types early (`java-vue` handles cross-stack contract drift).
2. Domain test first, then aggregate factory/method that enforces the invariant and throws a typed domain exception.
3. Repository port in `domain/repository` expressed in domain terms (no `Pageable`, no JPA types unless already established).
4. Adapter in `infrastructure/persistence`; keep JPA entity separate from the aggregate when mapping is non-trivial.
5. Handler with `@Transactional`; reads use `readOnly = true`. Load aggregates, call behaviour, persist through the port.
6. Controller: `@Valid` binding → one handler call → mapper → `ResponseEntity`. Under 30 lines.
7. Error path: typed exception → `@RestControllerAdvice` → `ProblemDetail` (RFC 7807/9457) with a stable `code` property shared with the frontend.

Done when the slice compiles, the domain test fails without the new behaviour, and no
framework import leaked into `domain`.

### Phase 3 — Persistence and transaction correctness

- **Choose per side, not per project.** JPA for aggregate writes (dirty checking, optimistic lock); MyBatis/jOOQ or a DTO projection for read models, reporting, and legacy SQL. Do not map one aggregate with two ORMs.
- **Transactions:** default rollback applies to `RuntimeException`/`Error` only — use unchecked domain exceptions or `rollbackFor`. `readOnly = true` is a signal, not an optimization guarantee (Hibernate may still flush). `REQUIRES_NEW` for audit/outbox writes that must survive rollback; `AFTER_COMMIT` events for side effects.
- **N+1 triage order:** DTO projection → `@EntityGraph(attributePaths = ...)` → `hibernate.default_batch_fetch_size` (50–100) → two-query fetch (ids then `IN`). Never pair `join fetch` on a collection with `setMaxResults` — it paginates in memory.
- **Batch:** `hibernate.jdbc.batch_size`, `order_inserts/updates=true`, driver `rewriteBatchedStatements=true` (MySQL); chunk `flush()`+`clear()` every 200–500 rows for long imports.
- **Locking:** `@Version` optimistic lock + bounded retry for read-modify-write; `PESSIMISTIC_WRITE` only for measured contention; a database unique constraint is the final arbiter for idempotency.
- **Schema:** Flyway/Liquibase, `ddl-auto=validate` outside tests, never H2 as the JPA test database when prod is PostgreSQL/MySQL — dialect and constraint drift hide bugs.

Done when the change has either a query-count assertion or SQL-log evidence, and the rollback
path is exercised by a test.

### Phase 4 — Rewrite a legacy module without breaking it

1. Pin current behaviour with a characterization test at the HTTP boundary (status, body shape, error code) — imperfect is fine, it must pass before you touch code.
2. Add target packages next to the legacy ones; route the entry point to a new thin controller and handler.
3. Move one use case per slice; delete the old code path in the same slice — no two live implementations.
4. Keep the external contract identical; record any intentional change in the report.
5. Never mix a mechanical move and a semantic fix in one commit.

Done when the old path is deleted or explicitly documented as still live, and the characterization
test is green.

### Phase 5 — Verify before reporting

```bash
./mvnw -q verify          # or: ./gradlew test
node ../../scripts/audit-scan.mjs --root <repo> --format json --severity high
node ../../scripts/naming-check.mjs --root <repo> --format json
node ../../scripts/module-check.mjs --root <repo> --format json
```

Run the build from the module the stack profile names (`backend.modules[].path`). Run the module
checker and fix new `MOD-J-*` findings; ensure domain code did not gain a framework/infrastructure
dependency. Add the ArchUnit rule from the reference file if the project has none: `domain..` must not depend on
`org.springframework..`, `jakarta.persistence..`, `..infrastructure..`. Re-run the scanner to
confirm no new `ARCH`/`TEST` finding. Run the naming checker on the changed module and fix
`NAME-J-*` findings before handoff. Done when build, tests, naming, and scanner re-check are clean
and the report states what is intentionally not migrated. Then commit the verified change as one
Conventional Commit (`git-workflow`) before starting the next one.

## Playbooks

**A. New use case, end to end.** Pin the DTO + error codes → failing domain test → aggregate/VO →
port → adapter → `@Transactional` handler → thin controller → `@WebMvcTest` (binding, 400, 404,
error shape) → one `@SpringBootTest` + Testcontainers test for the happy path and rollback.
Done when the first failing test passes and `verify` is green.

**B. Add an endpoint to a legacy module.** Add a characterization test around neighbouring
endpoints first. Put the new code in target packages even if the module stays `legacy`; if the
endpoint must reuse the god service, hide it behind an application handler and translate its
exceptions. Do not add repository calls to the controller, and do not "fix" unrelated legacy
code in the same change. Done when the new endpoint is thin, the old code is untouched or
adapter-only, and the contract test is green.

**C. Fix N+1.** Measure with Hibernate statistics (`hibernate.generate_statistics=true`) or a
datasource proxy; write a test asserting `getPrepareStatementCount()` is constant as page size
grows. Apply the Phase 3 order. Keep the assertion as a regression guard. Done when query count
is O(1)–O(2) per request and the test enforces it.

**D. Migrate javax → jakarta (Boot 2.7 → 3.x).** Record a green baseline. Fix dependencies first
(`mysql:mysql-connector-java` → `com.mysql:mysql-connector-j`, springfox → springdoc 2.x,
`javax.servlet-api` → `jakarta.servlet-api`, confirm `spring-boot-starter-validation`). Codemod
`javax.persistence|validation|servlet|annotation|transaction|websocket` → `jakarta.*`. Then fix
what the compiler and context fail on: `WebSecurityConfigurerAdapter` → `SecurityFilterChain`
bean, `antMatchers` → `requestMatchers`, Hibernate 6 type/mapping changes, removed config keys
(`spring-boot-properties-migrator` helps temporarily). Rebuild in order: compile → domain tests →
slice tests → Testcontainers integration. Apply Java 17/21 language cleanup only after green.
Done when no removed `javax.*` API remains and the stack profile reports Boot 3.x.

**E. Extract domain logic from a god service.** Inventory public methods; group by use case
(verb + aggregate), not by entity — expect 3–8 handlers. Add service-level characterization tests
before moving anything. Per group: create the `@Transactional` handler, move orchestration, move
state rules into aggregate methods, leave I/O in adapters. Leave a thin delegating shim for
outside callers, then delete it when all callers move. Done when the service is gone or reduced to
delegation and the invariants are covered by framework-free domain tests.

## Output contract

Return exactly these sections, in order. Keep code identifiers, paths, and rule ids in English;
write prose in the user's language.

```markdown
## Backend change report
1. Scope — context, layer, files, Boot/Java version, layout (legacy | partial | ddd)
2. Design decision — target package, aggregate/port/transaction choice, rejected alternative
3. Patch — per file, in dependency order, with behaviour-preserving notes
4. Tests — level, name, command, before/after result
5. Verification — build command + result, ArchUnit, audit-scan re-check
6. Not migrated / follow-ups — explicit, each with a reason
7. Risks — data migration, contract change, rollout/rollback
```

## Anti-patterns → corrections

| Anti-pattern | Why it hurts | Do instead |
|---|---|---|
| Controller injects `JpaRepository` or a `*Repository extends JpaRepository` | Bypasses application boundary; rules leak to web layer; untestable without a DB | Declare a domain port; call an application handler; scan `ARCH` |
| `@Transactional` on controller or repository method | Transaction spans HTTP mapping and multiple use cases; partial commits | `@Transactional` on the handler; `readOnly = true` on queries |
| Returning the JPA entity from a controller | Lazy-loading errors, mass assignment, schema coupled to API | Response record + explicit mapper |
| `catch (Exception e) { log.error(...); return ok; }` | Clients cannot distinguish failure; silent data loss | Typed exceptions → `@RestControllerAdvice` → `ProblemDetail` |
| Branching on business state inside controller/service | Same rule re-implemented per entry point | Aggregate method that throws a domain exception |
| `findAll()` then filter/sort in Java | OOM and N+1 disguised as simple code | Filtered, paginated query with a projection |
| `synchronized` or an in-JVM lock for "one at a time" | Breaks with 2+ instances, no crash safety | DB unique constraint / idempotency key; `@Version` + retry |
| Field `@Autowired` injection | Hidden dependencies, no `final`, hard to test | Constructor injection |
| SQL string concatenation, MyBatis `${}` on user input | Injection | Bound parameters, `#{}`, allowlist sort/filter fields |
| `ddl-auto=update` in prod / H2 for JPA tests | Schema drift, dialect-specific SQL passes tests then fails | Flyway/Liquibase, `validate`, Testcontainers |

## Red flags

- You are about to add a field to a class that is both JPA entity and request/response body — STOP, split the DTO.
- No test can observe the change (no characterization test is possible with the current seams) — add the seam and the test first.
- One transaction is about to modify two aggregates or span two bounded contexts — STOP, use a domain event or an explicit saga.
- You are marking `@Transactional` on a private, final, or self-invoked method — it silently does nothing.
- The "N+1 fix" is a global `EAGER`/`FetchType.EAGER` — reject it; use a projection or `@EntityGraph`.
- The migration deletes the legacy path before the replacement is verified in the same build.
- A new or renamed package/type/method/field violates `naming-conventions`, or a public field/
  DB column rename has no both-stack update and migration plan → fix before commit.
- A class is added to a global layer folder or a context imports another context's internals →
  stop and place it through `module-structure` before commit.
- You are adding a JPA relation across two bounded contexts — use an id reference plus an ACL.

## Related skills

- `ddd-architecture` — the modeling decision behind the layout: contexts, aggregates, events, migration order.
- `java-vue-refactor` — execute a planned multi-module migration with slices and rollback points.
- `java-vue-audit` — deterministic findings when the user wants an assessment, not an edit.
- `java-vue-review` — diff-scoped review verdict (blocking vs non-blocking).
- `java-vue-stack` — only detect and profile the stack.
- `vue-frontend` — the API/DTO consumer side; `java-vue` — full-stack requests.
- `git-workflow` — commit cadence, Conventional Commits, branch and PR rules after verification.
- `naming-conventions` — package/type/method/field/constant/test naming rules and `naming-check`.
- `module-structure` — context package placement, dependency direction, and module-check.
