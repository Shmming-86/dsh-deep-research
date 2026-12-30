# Java module and directory rules

Companion to `module-structure/SKILL.md`. These are physical-layout rules: which package a type
lives in, which module may import which, and how to prove it. The conceptual model (bounded
contexts, aggregates) lives in `ddd-architecture`; the executable migration procedure lives in
`remediation-playbook.md`.

`✅` allowed, `❌` forbidden, `⚠️` allowed only with a documented exception. Rule ids match
`scripts/module-check.mjs` where automated.

## 1. Target layout

Package by context first, layer second. The default is the DDD baseline in
`docs/DDD-BASELINE.md` §3:

```
com.acme.<app>
├── <contextA>/
│   ├── domain/
│   │   ├── model/            aggregates, entities, value objects, events
│   │   ├── repository/       repository ports (interfaces)
│   │   └── service/          domain services
│   ├── application/
│   │   ├── command/          command + handler (transaction boundary)
│   │   ├── query/            read models + handler
│   │   └── port/             outbound ports when infrastructure is pluggable
│   ├── infrastructure/
│   │   ├── persistence/      JPA/MyBatis adapters, DO/PO
│   │   ├── messaging/        publisher/listener implementations
│   │   ├── external/         HTTP clients, ACL
│   │   └── config/           framework config for this context
│   └── interfaces/
│       ├── rest/             controller, request/response DTOs, mapper
│       ├── job/              scheduled entry points
│       └── messaging/        inbound listeners
├── <contextB>/...
└── shared/                   ids, money, result, errors only
```

Alternatives (hexagonal/onion/clean) are allowed if they keep the same dependency rule and one
context per module; map folder names to the table below instead of forcing a rename.

## 2. Rules and examples

### MOD-J-001 — Context-first, not layer-first

A top-level package names a business capability, not a technical layer.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `com.acme.order.domain.model.Order` | `com.acme.entity.Order` |
| `com.acme.order.interfaces.rest.OrderController` | `com.acme.controller.OrderController` |
| `com.acme.billing.application.command.PayInvoiceHandler` | `com.acme.service.PayInvoiceService` |

Why: the tree must scream the business; a global layer tree scatters one use case across many
packages and makes boundary enforcement impossible. A package-by-layer tree is the primary
`MOD-J-001` finding.

### MOD-J-002 — A context is complete

Each context contains the layers it actually needs; it does not export half a use case to
another tree. A typical write context has all four; a read-only context may have
`application` + `interfaces` + a read port and document that subset.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `order/{domain,application,infrastructure,interfaces}` | controller in `com.acme.web`, service in `com.acme.service`, entity in `com.acme.entity` |
| a documented read-only `reporting/{application,interfaces}` | a context with `domain` only while its controller lives elsewhere |

### MOD-J-003 — Dependency direction

Source dependencies point inward. `domain` is plain Java; `application` orchestrates domain;
`interfaces` calls application; `infrastructure` implements domain/application ports.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `domain.model.Order` imports `java.time`, `java.math`, another domain type | `domain` imports `org.springframework..`, `jakarta.persistence..`, `..infrastructure..` |
| `application.command.PlaceOrderHandler` imports domain port + aggregate | `application` imports `..infrastructure.persistence..` |
| `infrastructure.persistence.JpaOrderRepository implements domain.repository.OrderRepository` | `interfaces.rest.OrderController` imports `..repository..` or `..entity..` |
| `interfaces.rest` maps domain result to its own DTO | `domain` imports a controller/DTO from `interfaces` |

Framework annotations at the edge are fine (`infrastructure`/`interfaces`); they are not fine in
`domain`. Validation at the boundary is fine; business invariants belong to the aggregate.

### MOD-J-004 — Cross-context access is through the published surface

A context may call another context only through its application API (command/query handler or
port) or its interfaces DTOs. It never reaches into another context's internals.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `order.application` imports `billing.application.port.CreditLimitPort` | `order.domain` imports `billing.domain.model.Invoice` |
| `order.interfaces` uses `billing.interfaces.dto.CreditDecision` | `order.infrastructure` imports `billing.infrastructure.persistence.*` |
| two contexts communicate by a domain event/outbox | `order` injects `billing`'s `JpaRepository` |

If the two contexts genuinely share a model, treat it as a shared kernel primitive in `shared/`
(ids, money, result) or merge the contexts; do not expose entities.

### MOD-J-005 — No context cycles

The context graph is a DAG. A cycle means the contexts cannot be extracted, tested, or reasoned
about independently. Enforce with ArchUnit slices:

```java
slices().matching("com.acme.(*)..").should().beFreeOfCycles();
```

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `order → billing → shared` | `order → billing` and `billing → order` |
| `order → shared` only for primitives | a two-way event/port cycle without a published contract |

Break cycles with a port/event, move the shared concept to `shared` only if it is a true
primitive, or split the contexts. Do not add a `common` package to hide the cycle.

### MOD-J-006 — Shared is a sink

`shared/` is the only cross-context package; it contains stable primitives and utility types
with no business rules, and it must not import any context.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `shared.money.Money`, `shared.id.OrderId`, `shared.error.DomainException` | `shared` imports `order.domain` or `billing.application` |
| a narrow `shared.web` response envelope used by all interfaces | `com.acme.common`, `com.acme.util`, `com.acme.helper` accumulating cross-context code |
| shared has no knowledge of a specific aggregate | `shared.model.Order` (an aggregate in shared) |

`common`/`util`/`helper`/`misc` packages are treated as a dumping ground (`MOD-J-006`) when they
hold more than a couple of harmless helpers. Replace them with named shared modules or move the
logic to its context.

### MOD-J-007 — Package/path alignment

The package path and the source file path are the same after `src/main/java` / `src/test/java`.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `src/main/java/com/acme/order/domain/model/Order.java` with `package com.acme.order.domain.model` | the same file under `.../billing/...` declaring `com.acme.order...` |
| test source under `src/test/java/com/acme/order/...` | production source under `src/test/java` |

Maven builds by directory; a mismatch breaks compilation, module scanning, and code review.

### MOD-J-008 — Standard source roots

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `src/main/java`, `src/main/resources`, `src/test/java`, `src/test/resources` | `.java` files in the repository root, `src/main/webapp`, or beside the POM |
| build output in `target/` (ignored) | production source in `target/generated-sources` committed by hand |

The standard layout is Maven's contract; deviating requires explicit build configuration and
breaks tooling (`MOD-J-008`).

### MOD-J-009 — Context size budget

A context should have one reason to change. Review thresholds:

| Measure | Target | Warning |
|---|---|---|
| production source files | ≤80 | >80 |
| production lines | ≤5,000 | >5,000 |

These are review budgets, not universal truths: a rich domain can be larger, but a context over
the budget is evidence of multiple subdomains. Split by subdomain **before** adding more
features; do not split a cohesive aggregate just to hit a number.

### MOD-J-010 — Build modules when compile-time enforcement matters

A package boundary is convention unless the build enforces it.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| one Maven/Gradle module per context or deployable, root aggregator, dependency direction encoded in the build | multiple contexts in one artifact with only reviewer discipline |
| frontend workspace package per domain when independent release/testing is needed | a build module per *layer* (controller module, service module) |
| module owns its `pom.xml`/`build.gradle`, no source outside standard roots | cyclic module dependencies |

Do not start with a multi-module build: make package boundaries stable first, then extract
modules. A build module should follow a context/deployable, not a technical layer.

### MOD-J-011 — Public surface and internal visibility

| ✅ Allowed | ❌ Forbidden |
|---|---|
| another context sees a public application port/use-case or an interfaces DTO | another context sees a public `OrderEntity` or `OrderRepository` |
| Java package-private classes inside `domain`/`infrastructure` where possible | every class `public` by default |
| a published package (`…api`) with only ports/DTOs | a public package exposing persistence types |

Use packages/`module-info.java`/ArchUnit to enforce the surface. "Public" is a contract; if it
is not part of the context's published API, keep it internal.

### MOD-J-012 — Tests mirror modules

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `src/test/java/com/acme/order/domain/model/OrderTest.java` | `src/test/java/com/acme/tests/OrderTest.java` |
| domain unit tests without Spring; adapter tests under `infrastructure` | production logic in test sources |
| one context's tests in its own package | tests importing another context's internals to arrange data |

Tests are part of the module; mirroring the package keeps them discoverable and prevents test
code from becoming a second architecture.

### MOD-J-013 — Monorepo layout

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `backend/`, `frontend/`, `docs/`, `scripts/`, root `README`/`Makefile` | Java packages at repository root; `src` mixing frontend and backend |
| one build file per module and one lockfile per package manager | nested build files inside source packages |

A monorepo is a build/repository decision, not an architecture decision: keep each app's
internal module layout as defined here, and keep the root for orchestration only.

## 3. Enforcement patterns

### ArchUnit (Java)

Add a test in `src/test/java/.../architecture/`:

```java
@AnalyzeClasses(packages = "com.acme")
class ModuleStructureTest {
  @ArchTest
  static final ArchRule domain_is_plain = noClasses()
      .that().resideInAPackage("..domain..")
      .should().dependOnClassesThat()
      .resideInAnyPackage("org.springframework..", "jakarta.persistence..", "..infrastructure..");

  @ArchTest
  static final ArchRule contexts_have_no_cycles = slices()
      .matching("com.acme.(*)..").should().beFreeOfCycles();

  @ArchTest
  static final ArchRule interfaces_do_not_touch_persistence = noClasses()
      .that().resideInAPackage("..interfaces..")
      .should().dependOnClassesThat()
      .resideInAnyPackage("..repository..", "..entity..", "..dao..");
}
```

### Spring Modulith (application modules)

If the app is a Spring Modulith, declare application modules and call
`ApplicationModules.of(Application.class).verify()` in a test. It rejects access to another
module's internal packages and verifies the module dependency graph (Spring Modulith 2.2.0).
This enforces `MOD-J-004`/`MOD-J-011` better than package naming alone.

### Review checklist

- [ ] Every context has a `domain`/`application`/`interfaces` surface and uses infrastructure
      only behind ports.
- [ ] No context imports another context's domain/entity/repository/infrastructure.
- [ ] No cycles; boundary test fails on a new edge.
- [ ] `shared` has no context imports and no aggregate.
- [ ] Package path matches source path; no source outside standard roots.
- [ ] Each context has an owner and a one-paragraph contract (what it publishes).
- [ ] Tests mirror contexts; no production code in test roots.
- [ ] A context exceeding the size budget has a written split plan.
- [ ] If a build module split exists, it encodes the dependency direction.
