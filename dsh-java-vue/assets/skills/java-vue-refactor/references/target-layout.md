# Target layout (condensed)

Use this when planning a slice. The rationale and full rules live in `<skill-base>/../../docs/DDD-BASELINE.md`;
this file is the layout checklist you can hold in working memory.

## Backend — package by context, then layer

```
com.example.<app>
├── <context>/
│   ├── interfaces/rest/          controller, request/response DTOs, mapper
│   ├── interfaces/job/           scheduled entry points
│   ├── interfaces/messaging/     inbound listeners
│   ├── application/command/      XxxCommand + handler (@Transactional)
│   ├── application/query/        read models + handler
│   ├── application/port/         outbound ports when infrastructure is pluggable
│   ├── domain/model/             aggregate roots, entities, value objects, events
│   ├── domain/repository/        repository interfaces (ports)
│   ├── domain/service/           domain services
│   └── infrastructure/
│       ├── persistence/          JPA/MyBatis adapters, DO, converters
│       ├── messaging/            publisher/consumer implementations
│       ├── external/             HTTP clients, ACL
│       └── config/               framework configuration for this context
└── shared/                       only cross-context primitives (ids, money, result, errors)
```

Dependency rule: `interfaces → application → domain`; `infrastructure → domain` ports.
`domain` must not import Spring, JPA, Jackson, MyBatis, or any `infrastructure` class.

## Legacy → target mapping

| Legacy | Target | Rule |
|---|---|---|
| `controller/XxxController` with logic | thin controller + `application` handler | no branch/loop on domain state in the controller |
| `service/XxxService` god class | one handler per use case | split by command/query, not by entity |
| `repository/XxxRepository extends JpaRepository` | `domain/repository` port + `infrastructure/persistence` adapter | application depends on the port |
| `entity/XxxEntity` | `domain/model` aggregate + `interfaces` DTO | entity never serialised |
| `dto/XxxDto` reused everywhere | request/response DTOs per use case | map explicitly once |
| query logic in service | read port/query handler | no `JpaRepository` in application |
| cross-context entity relation | id + domain event / ACL | no JPA relation across contexts |

## Frontend — domains, then layers

```
src/
├── app/            bootstrap, router composition, global providers
├── shared/
│   ├── ui/         generic presentational components
│   ├── lib/        http client, storage, formatting, i18n
│   └── types/      Page, ApiError, Result
├── domains/<context>/
│   ├── api/        typed API functions (the ACL)
│   ├── model/      domain types + mappers
│   ├── stores/     Pinia stores (async state owner)
│   ├── components/ context components
│   ├── views/      route-level pages
│   └── routes.ts   lazy-loaded route module
└── assets/, styles/
```

Rules: components never call `axios`/`fetch`; the API module owns URL, DTO→model mapping, and
error normalisation. One store per context. Router modules lazy-loaded. Views compose,
components render, composables own reusable behaviour.

## Per-slice checklist

- [ ] No duplicate implementation left behind.
- [ ] Target package/file exists; old path adapted or deleted.
- [ ] Domain has no framework imports (ArchUnit or equivalent guard added).
- [ ] Controller has no repository import and no business branching.
- [ ] Entity does not cross the HTTP boundary.
- [ ] Frontend components call the API layer, not the transport.
- [ ] Test pinning the behaviour exists and passes.
- [ ] Build, tests, lint pass; scanner no longer reports the targeted rule.
- [ ] "Not migrated yet" is listed in the report.
