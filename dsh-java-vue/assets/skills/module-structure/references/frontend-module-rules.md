# Frontend module and directory rules (Vue 3 + TypeScript)

Companion to `module-structure/SKILL.md`. The goal is the same as the backend: the directory
tree shows business capabilities, imports follow one direction, and the boundaries are
enforceable. The default convention in this pack is `src/domains/<context>/…`; Feature-Sliced
Design (FSD v2.1) is a supported alternative if applied consistently (MOD-F-010).

`✅` allowed, `❌` forbidden, `⚠️` documented exception. Rule ids match
`scripts/module-check.mjs` where automated.

## 1. Target layout (default: domain modules)

```
src/
├── app/                      bootstrap, router composition, providers, App.vue
├── shared/
│   ├── ui/                   generic presentational components (Button, DataTable)
│   ├── lib/                  http client, storage, formatting, i18n
│   └── types/                Page, ApiError, Result
├── domains/
│   └── <context>/
│       ├── api/              typed API functions + request/response types (ACL)
│       ├── model/            domain types + mappers (no framework state)
│       ├── stores/           Pinia stores for this context
│       ├── components/       context-specific components
│       ├── views/            route-level pages
│       └── routes.ts         context route module (lazy-loaded)
├── assets/
└── styles/
```

`app/` is the composition root: it may import any domain. `shared/` is a sink: domains may
import it, it may not import a domain. A domain may import another domain only through the
target domain's `api/` (or an explicit public `index.ts`).

## 2. Rules and examples

### MOD-F-001 — Domain-first, not global technical layers

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `src/domains/order/components/OrderCard.vue` | `src/components/OrderCard.vue` |
| `src/domains/order/views/OrderListView.vue` | `src/views/OrderListView.vue` |
| `src/domains/order/stores/orderStore.ts` | `src/stores/orderStore.ts` |
| `src/domains/order/api/orderApi.ts` | `src/api/orderApi.ts` |

A global layer tree makes each feature touch the whole repository and makes ownership
impossible. `app/` and `shared/` are the only allowed non-domain roots.

### MOD-F-002 — A domain is complete

A frontend domain owns its transport, model, state, UI, routes, and tests. Required:
`api/` and `model/`; add `stores/`, `components/`, `views/`, `routes.ts` as the domain needs
them. Do not leave a domain as a folder of views with axios calls inside.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `domains/order/{api,model,stores,components,views,routes.ts}` | `domains/order/views/` only, with `axios.get` inside |
| `domains/reporting/{api,model,views}` for a read-only context | a "domain" with only one component and no API/model |

### MOD-F-003 — Cross-domain imports only through the published API

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `import { fetchOrders } from '@/domains/order/api/orderApi'` | `import OrderView from '../../order/views/OrderView.vue'` |
| `import type { Order } from '@/domains/order/model'` from a **shared mapper** | `import { useOrderStore } from '../../order/stores/orderStore'` |
| a domain exposes an explicit `index.ts` public surface | deep-importing `domains/order/components/InternalRow.vue` |

Cross-domain UI composition belongs in `app/` or a page-level domain; cross-domain data access
goes through the owning domain's API. If two domains share a model, move the primitive to
`shared/` or define an explicit contract; do not reach into internals.

### MOD-F-004 — No domain cycles

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `app → order`, `app → billing`, `order → shared` | `order → billing` and `billing → order` |
| `order → shared/lib/http` | two domains importing each other's stores/views |

Break cycles by moving generic code to `shared/`, composing in `app/`, or inverting through an
API event. Add `eslint-plugin-boundaries`/`dependency-cruiser` (or equivalent) to CI so the
cycle cannot return.

### MOD-F-005 — shared/app boundaries

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `shared/lib/http.ts` imports axios/env only | `shared/` imports `domains/order/api` or `domains/order/model` |
| `shared/ui/Button.vue` is domain-agnostic | `shared/` contains `OrderCard.vue` |
| `app/router.ts` imports each domain's `routes.ts` | a domain imports `src/utils`/`src/common`/`src/helpers` |
| `app/` composes domains for a page | business rules in `app/` or a global `store/` |

`shared` is a dependency sink. `utils`/`common`/`helpers` at `src` root are treated as a dumping
ground; replace them with named shared modules (`shared/lib/money.ts`).

### MOD-F-006 — Domain size budget

| Measure | Target | Warning |
|---|---|---|
| production files | ≤80 | >80 |
| production lines | ≤5,000 | >5,000 |

A domain over budget is usually several features/subdomains. Split by subdomain or move a
generic piece to `shared/`; do not split a single cohesive feature artificially.

### MOD-F-007 — One context-root convention

| ✅ Allowed | ❌ Forbidden |
|---|---|
| only `src/domains/` | `src/domains/` and `src/features/` and `src/modules/` mixed |
| only FSD layers (`app/pages/widgets/features/entities/shared`) | FSD layers plus a `domains/` tree |

Pick one convention and document it. The checker accepts `domains`, `features`, or `modules` as
a context root but flags mixed roots; this pack's default and examples use `domains/`.

### MOD-F-008 — app/ is composition only

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `app/main.ts`, `app/App.vue`, `app/router.ts`, `app/providers.ts` | `app/OrderListView.vue` (belongs to order domain) |
| route composition, global providers, error boundary | business rules, API calls, or domain state in `app/` |

### MOD-F-009 — Route ownership

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `domains/order/routes.ts` exports lazy routes; `app/router.ts` composes them | one global `router/index.ts` importing every view and hand-writing all paths |
| each route has a name and lazy component | a route file that also contains page logic |

The global router is composition, not the owner of feature routes. Keep route paths under the
domain's namespace (for example `/orders`).

### MOD-F-010 — Feature-Sliced Design alternative

If the team uses FSD v2.1, apply its rules instead of `domains/`:

- layers: `app`, `pages`, `widgets`, `features`, `entities`, `shared` (processes deprecated);
- slices inside non-app/shared layers (for example `entities/order`, `features/place-order`);
- segments inside slices (`ui`, `api`, `model`, `lib`, `config`);
- a module may import only from layers strictly below it; slices on the same layer must not
  import each other; use the slice's public API (`index.ts`).

Do not mix FSD layers with a `domains/` tree. The same dependency rule and cycle checks apply.

### MOD-F-011 — Tests

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `domains/order/components/OrderCard.test.ts` or a colocated `__tests__/` | test-only helpers exported from production components |
| e2e under `tests/e2e/` or `e2e/` | unit tests only in a global `src/tests/` tree, disconnected from domains |
| store/composable tests in the domain | production code in test folders |

### MOD-F-012 — Ownership and module contract

Each domain should have an owner and a short contract: what it publishes (`api/`), which routes
it owns, what state it owns, and what it may import. Put it in `domains/<context>/README.md` or
`docs/modules/<context>.md`; update it when the API surface changes.

## 3. Enforcement patterns

- **eslint-plugin-boundaries 7.4.5** (or `dependency-cruiser 18.8.0` for module graphs): declare
  element types `app`, `shared`, `domain`, `domain-api`; allow `domain → shared`,
  `domain → own api`, `app → any`, and forbid `shared → domain`, `domain → other domain
  internals`. Run in CI with `--max-warnings 0`.
- **TypeScript path aliases** (`@/` or `~/`) make boundaries explicit; configure the same alias
  in Vite/tsconfig and the checker.
- **Route composition test**: assert every route component resolves and every route belongs to
  a domain route module.
- **Manual checklist**: domain ownership, app composition only, no cross-domain deep imports,
  no shared domain logic, tests colocated, one context-root convention.

## 4. Review checklist

- [ ] New UI lives in a domain (`components/`/`views/`) or `shared/ui`, not a global folder.
- [ ] Transport is in `api/`, types/mappers in `model/`, async state in `stores/`.
- [ ] Cross-domain access uses `api/`/public `index.ts`, never components/views/stores/model.
- [ ] `shared` has no domain imports; `app` only composes.
- [ ] Domain graph is acyclic; boundary lint passes.
- [ ] Domain routes are lazy and owned by the domain; global router only composes.
- [ ] Tests are colocated with the domain; no test code in production components.
- [ ] The context-root convention is consistent and documented.
- [ ] A domain over the size budget has a split plan.
