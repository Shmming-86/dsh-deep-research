# ddd-modular — expected scanner results

This fixture is the **reference shape**: a Spring Boot 3.3 / Java 17 backend organised by
bounded context with `interfaces → application → domain` and `infrastructure` adapters, plus a
Vue 3 / TypeScript frontend organised as `domains/<context>/{api,model,stores,components,views}`.

It exists to prove two things:

1. `stack-detect.mjs` classifies it as an adopted DDD codebase.
2. `audit-scan.mjs` produces **zero deterministic findings**; the semantic skills
   (`java-vue-audit`, `java-vue-review`) may still find design improvements, but the
   deterministic floor is clean.

## 1. Expected stack profile (`stack-detect.mjs --format json`)

```jsonc
{
  "project": {
    "kind": "fullstack",
    // name comes from the backend artifactId (order-service) or the root package name
    "modules": [
      { "path": "backend", "kind": "backend", "build": "maven", "framework": "spring-boot" },
      { "path": "backend/order-service", "kind": "backend", "build": "maven", "framework": "spring-boot" },
      { "path": "frontend", "kind": "frontend", "build": "vite", "framework": "vue3" }
    ]
  },
  "backend": {
    "build": "maven",
    "javaVersion": "17",
    "springBootVersion": "3.3.x",
    "aggregate": { "web": "spring-mvc", "persistence": ["jpa"], "testing": ["junit5", "testcontainers"] }
  },
  "frontend": {
    "framework": "vue3",
    "buildTool": "vite",
    "language": "typescript",
    "state": ["pinia"],
    "http": ["axios"],
    "testing": ["vitest"]
  },
  "ddd": {
    "maturity": "adopted",
    "score": 100,
    "detectedLayers": ["domain", "application", "infrastructure", "interfaces"],
    "missingLayers": [],
    "violations": []
  },
  "conventions": { "tests": "present", "ci": "none", "containers": "none", "build": "maven" }
}
```

The child module inherits `java.version` and the Spring Boot parent version from
`backend/pom.xml`; the detector resolves that inheritance and must not report `null` here.

## 2. Expected audit result (`audit-scan.mjs --format json`)

```jsonc
{
  "summary": { "findings": 0, "bySeverity": { "critical": 0, "high": 0, "medium": 0, "low": 0, "info": 0 } },
  "findings": []
}
```

Why the clean floor holds:

| Potential trigger | Why it must not fire |
|---|---|
| JV001 controller → repository | The controller injects `PlaceOrderHandler` and `OrderQueryHandler`; `OrderRepository` is a domain port used only by the handler. |
| JV002 business logic in controller | `OrderController` binds, validates, calls one handler, and maps the response. |
| JV006 entity at HTTP boundary | The controller returns `OrderResponse`; `OrderJpaEntity` stays in `infrastructure`. |
| JV011 domain imports framework | `domain/model/Order` and `domain/repository/OrderRepository` are plain Java; ArchUnit pins this. |
| JV019 anemic entity | `Order` has behaviour (`place`, `cancel`) that preserves invariants. |
| FE001 Options API | Every SFC uses `<script setup lang="ts">`. |
| FE002 direct axios | Components call `domains/order/api/orderApi.ts`, which owns the HTTP client. |
| FE010 hardcoded base URL | The base URL comes from `VITE_API_URL` through `shared/lib/http.ts` (a single client). |
| FE012 god store | `orderStore` owns order-list async state only; it is under the 300-line/20-action threshold. |

## 3. Expected naming check result

```bash
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format json
# expected: "findings": []
```

The reference fixture uses compliant package/type/field/method/component/prop/emit/CSS names
(`OrderJpaEntity` in infrastructure, `OrderResponseDto`, `orderApi.ts`, `useOrderStore`,
`.order-card`). Any finding here is a regression in the naming contract.

## 4. Semantic improvements not reported as scanner findings

A human review may still suggest:

- splitting `order` into commands/queries at the folder level when it grows;
- adding a contract test per endpoint (currently one handler test plus ArchUnit);
- reversing the `interfaces → application` mapper placement when more contexts appear.

These are `info`-level design suggestions, not deterministic defects.


## 5. Expected module-structure check

```bash
node <skill-base>/../../scripts/module-check.mjs --root <repo> --format json
# expected: "findings": []
```

One backend context (`order`) has all four layers, one frontend domain (`order`) has
`api/model/stores/components/views/routes`, there are no cross-context edges or cycles, and
`shared/` does not import a domain. Any finding is a module-structure regression.
