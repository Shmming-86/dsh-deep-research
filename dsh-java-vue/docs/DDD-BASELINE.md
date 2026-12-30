# DDD baseline — the default target architecture

Every skill in this package uses this document as the single source of truth for "what good
looks like". When a repository already has a coherent variant (hexagonal, onion, clean,
modular monolith), map to it; do not force a rename. When the repository has no architecture,
this is the target.

## 1. Default stance

1. **Domain first.** Business rules live in the domain model, not in controllers, services, or
   SQL. A use case is orchestrated, not implemented, by an application service.
2. **Bounded context per business capability.** One backend module (or package) and one
   frontend `domains/<name>` folder per context. Context boundaries matter more than layer names.
3. **Dependencies point inward.** `interfaces → application → domain`; `infrastructure`
   implements ports declared by `domain`/`application`. Domain has no framework imports.
4. **Aggregates are consistency boundaries.** One transaction modifies one aggregate instance;
   cross-aggregate consistency is eventual and expressed by domain events.
5. **Refactor incrementally.** DDD is reached by behaviour-preserving slices, never a big-bang
   package rename.

## 2. Legacy → DDD mapping

| Legacy artifact | Target artifact | Notes |
|---|---|---|
| `XxxController` with business logic | `interfaces/rest/XxxController` (thin) + `application/.../XxxCommandHandler` | Move validation, orchestration, and transaction boundary out of the controller |
| `XxxService` god class | `application` use-case handlers + `domain` services | Split by use case, not by entity |
| `XxxRepository extends JpaRepository` used everywhere | `domain/repository/XxxRepository` port + `infrastructure/persistence/JpaXxxRepository` adapter | Application depends on the port, never on Spring Data |
| `XxxEntity` used as request/response | `domain/model/Xxx` (aggregate) + `interfaces/rest/dto/XxxResponse` + mapper | Entities never cross the HTTP boundary |
| Anemic `XxxEntity` with only getters/setters | Aggregate with behaviour methods + value objects | Move invariants into the aggregate |
| Package-by-layer mixed with business | Package-by-context, then layers inside each context | Context first, layer second |
| Cross-context entity references | Id references + domain events / ACL | No JPA relations across contexts |
| Frontend API calls in components | `domains/<c>/api/*` typed functions | Components never call axios directly |

## 3. Target backend layout (canonical, Spring Boot)

```
com.example.<app>
├── <contextA>/
│   ├── interfaces/
│   │   ├── rest/            # Controller, request/response DTOs, DTO mapper
│   │   ├── job/             # scheduled entry points
│   │   ├── messaging/       # inbound MQ/event listeners
│   │   └── common/          # exception handler, response envelope (shared only)
│   ├── application/
│   │   ├── command/         # XxxCommand + handler
│   │   ├── query/           # XxxQuery + handler (read models)
│   │   └── port/            # outbound ports when infrastructure is pluggable
│   ├── domain/
│   │   ├── model/           # aggregate roots, entities, value objects, enums, domain events
│   │   ├── repository/      # repository interfaces (ports)
│   │   └── service/         # domain services that don't belong to one aggregate
│   └── infrastructure/
│       ├── persistence/     # JPA/MyBatis adapters, DO/PO, converters
│       ├── messaging/       # publishers/consumers implementations
│       ├── external/        # HTTP clients, ACL
│       └── config/          # Spring config for this context
└── shared/                  # only cross-context primitives: ids, money, result, error codes
```

Rules:

- `domain` compiles with no `org.springframework`, `jakarta.persistence`, `org.hibernate`,
  `com.baomidou`, or `com.fasterxml.jackson` dependency. ArchUnit rule: `domain..` must not
  depend on `org.springframework..` or `..infrastructure..`.
- `application` may depend on `domain`; `interfaces` may depend on `application` and `domain`
  types (DTO mapping only); `infrastructure` depends on `domain` ports and implements them.
- Controllers contain: binding, bean validation, one call, response mapping. No branching on
  business state, no repository calls, no `@Transactional`.
- Application services own the transaction boundary (`@Transactional` on the handler method).
- One repository interface per aggregate root. Query-side read models may use a separate
  read port; do not expose `JpaRepository` to application code.
- Domain events: `record XxxHappened(UUID id, ...)` in `domain/model`; publication via a port,
  implementation in `infrastructure/messaging`.
- Tests: domain unit tests (no Spring), application tests (mocked ports), slice tests
  (`@WebMvcTest`), one contract/e2e per use case (`@SpringBootTest`), Testcontainers for
  persistence.

## 4. Target frontend layout (canonical, Vue 3 + TypeScript)

```
src/
├── app/                     # bootstrap, router composition, global providers, App.vue
├── shared/                  # design-system-free shared code
│   ├── ui/                  # generic presentational components (Button, DataTable)
│   ├── lib/                 # http client, storage, formatting, i18n
│   └── types/               # shared primitives (Page, ApiError, Result)
├── domains/
│   └── <context>/
│       ├── api/             # typed functions + request/response types (the ACL)
│       ├── model/           # domain types + mappers (no framework state)
│       ├── stores/          # Pinia stores for this context (async state owner)
│       ├── components/      # context-specific components
│       ├── views/           # route-level pages
│       └── routes.ts        # this context's routes (lazy loaded)
└── assets/, styles/
```

Rules:

- Components never call `axios`/`fetch` directly; they call `domains/<c>/api` functions.
  The API module owns URL construction, DTO → model mapping, and error normalisation.
- `api/` types mirror the backend contract at the boundary; internal `model/` types are
  allowed to diverge and are mapped in one place.
- State: Pinia store per context, no global god store. Cross-context communication goes through
  the API layer, URL, or an explicit event bus module under `shared/lib`.
- Views compose; components render; composables own reusable behaviour. No business rules in
  templates.
- Router: one route module per context, lazy-loaded, typed route names, guards in `app/`.
- Every async action exposes loading/error/empty states; errors normalised to one `ApiError`.

## 5. Context mapping in a monolith

For an existing monolith, first deliver a **context map** rather than a package tree:

| Relation | Refactor implication |
|---|---|
| Shared kernel | Extract to `shared/` only for true value objects (Money, OrderId); otherwise duplicate |
| Customer/Supplier | Upstream context exposes an application port, not a repository |
| Conformist | Caller adapts to upstream DTO in its own ACL; no domain leak |
| Anti-corruption layer | One `infrastructure/external/<upstream>` adapter with mapping tests |
| Separate ways | Split later; keep package boundaries clean now |

Do not introduce microservices as part of a DDD refactor unless the user asks. A modular
monolith with enforced boundaries is the default.

## 6. Definition of done for a DDD slice

- [ ] Target package/folder exists and old path is either adapted or removed, not duplicated.
- [ ] Domain module has no framework imports (ArchUnit test added when the project has none).
- [ ] Controllers are thin; no repository imports under `interfaces`.
- [ ] Entities are not serialised at the HTTP boundary.
- [ ] Each changed use case has a test that failed before the change or pins existing behaviour.
- [ ] Frontend calls the API layer, not axios, from components.
- [ ] Build, tests, and lint pass; no new warnings.
- [ ] `module-check` reports no new module/boundary finding for the sliced scope.
- [ ] The slice is committed as one Conventional Commit (code + tests), with a clean working
      tree or only the next slice (`git-workflow`).
- [ ] The refactor report states what is intentionally NOT migrated yet.
