---
name: vue-frontend
description: "Implement, refactor, and test a Vue 3 + TypeScript frontend in a Java/Vue repository: domain-module layout, script setup and Composition API, a typed API layer as the anti-corruption layer, Pinia stores, router guards, async states, performance, accessibility, Vitest and Playwright tests, and the Vue 2 to Vue 3 migration path. Deliver working code with the types and tests that prove its contract. Also triggers on 前端开发、Vue3、Vue 组件、页面开发、前端重构、状态管理。"
---

# Vue 3 frontend engineering

Build or change the frontend of a Java/Vue repository so it matches the target layout in
`<skill-base>/../../docs/DDD-BASELINE.md` section 4: one module per bounded context, a typed API layer between
the UI and HTTP, and no business rules in templates. The deliverable is working code plus a
short change report. Default stance: the smallest coherent module that ends green, not a
framework rewrite.

## When to use

- Add a page, a route, or a whole `domains/<context>` module to an existing Vue 3 app.
- Refactor an oversized component into a view, child components, and composables.
- Extract or introduce the typed API layer for an existing backend endpoint.
- Move component state into a per-context Pinia store, or remove a global god store.
- Migrate a page from Vue 2 Options API and Vuex to `<script setup>` and Pinia.
- Add unit, component, or end-to-end coverage for a frontend change.

## When not to use

- Repo-wide quality assessment with severities and counts → `java-vue-audit`.
- A multi-slice migration plan spanning many modules → `java-vue-refactor`.
- Reviewing someone else's diff or deciding whether a PR can merge → `java-vue-review`.
- Detect versions, build tool, router, and state library first → `java-vue-stack`.
- Backend endpoint, DTO, or transaction work → `java-backend`; boundary design → `ddd-architecture`.
- The user only needs the package overview → `java-vue`.

## Core principles

1. **Boundary before code.** One `src/domains/<context>/` per bounded context; imports flow
   `views → components | composables | stores | model`, only `stores`/`api` touch the network,
   and `model/` holds pure types and mappers. A domain exposes `api/` functions and `routes.ts`;
   another domain must not import its `components/`, `stores/`, or `model/`.
2. **Components render, composables own behaviour, stores own shared state.** A store is not a
   cache for a single view, and a composable is not a place to hide HTTP calls.
3. **The API module is the anti-corruption layer.** Components never import `axios` or call
   `fetch`. `api/` owns URLs, DTO types, mapping to `model/` types, and one normalised error shape.
4. **Every async surface has four states.** Loading, error, empty, and content are each designed;
   silence is a defect, not a fallback.
5. **Contracts are types.** `defineProps<Props>()`, `defineEmits<Emits>()`, `defineModel<T>()`,
   typed route names. `any`, `as`, or `@ts-ignore` at an API boundary is a defect to fix, not a
   shortcut to keep.
6. **Measure before optimising.** `computed` before watchers, stable keys before `v-memo`,
   `shallowRef` for large or third-party data, virtual scroll only for long lists.
7. **Green means verified.** Typecheck, lint, the touched tests, and the scanner on touched files
   all pass before the change is reported.

## Workflow

### Phase 0 — Orient

1. Run the stack profile and read the `frontend` block:
   `node ../../scripts/stack-detect.mjs --root . --format json`
   Record framework (`vue2 | vue3`), version, build tool, language, router, state library, UI kit,
   HTTP client, and testing tools. Version gates syntax: `defineModel` is 3.4+, reactive props
   destructure and `useTemplateRef` are 3.5+. If `framework` is `vue2`, plan Playbook E before any
   feature work.
2. Read `src/app/` (bootstrap, router composition), one existing `domains/<context>/`, its
   `api/`, `model/`, and `routes.ts`, plus `package.json` scripts and `tsconfig`.
3. Get the frontend finding baseline so you do not add new ones:
   `node ../../scripts/audit-scan.mjs --root . --format json --category FE`
4. Write down: the target context, the files you will touch, and the existing pattern you will
   copy. Done when that list fits in five lines.

### Phase 1 — Fix the boundary and the file plan

1. Name the bounded context. Create only the folders the layout needs:
   `api/`, `model/`, `stores/`, `components/`, `views/`, `routes.ts`.
2. Decide where each piece of state lives: local `ref` for UI state, composable for reusable
   behaviour, Pinia store for state shared across routes, server data in `stores/<name>Store.ts`.
3. Check imports: `views` may import `components`, `composables`, `stores`, `model`; `stores`
   may import `api` and `model`; `model` is pure (no Pinia, no HTTP); `api` may import
   `shared/lib/http`; nothing imports another domain's internals.
4. Done when every planned file has one responsibility and no planned file exceeds ~200 lines.

### Phase 2 — Write the API layer first

1. `api/types.ts` mirrors the backend DTO exactly: field names, nullability, date strings, enum
   values. Do not "improve" the wire shape here.
2. `api/<context>.ts` exposes one typed function per endpoint, taking typed params and returning
   domain types. `http` is the only place that knows about HTTP status codes and Axios errors.
3. `model/mappers.ts` maps DTO → model in one place; views and stores consume model types.
4. Error normalisation is single: every failure becomes `ApiError { status, code, message,
   fieldErrors? }`. Components never inspect transport error shapes.
5. Done when `grep -R "axios\|fetch(" src/domains` returns only `api/` and `shared/lib/http.ts`,
   and a failing request produces one `ApiError` type.

### Phase 3 — Add the model and the Pinia store

1. Per-context setup store at `stores/<name>Store.ts`: `defineStore('<context>', () => { ... })`
   with refs, computed getters, and actions that call `api` functions. No options stores, no god
   store, and no HTTP or Pinia imports under `model/`.
2. Return only what the UI consumes; keep internal refs private. Never import another domain's
   store — go through its `api` or a route.
3. Model the async lifecycle once (`idle | loading | ready | empty | error`) instead of ad-hoc
   booleans. Prefer a shared async-state composable over copy-pasted flags.
4. Done when a store or component test covers loading, success, and error.

### Phase 4 — Build the UI

1. `<script setup lang="ts">` only, in this order: imports, `defineProps`/`defineEmits`/
   `defineModel`, composables, local state, computed, functions, lifecycle hooks.
2. Props down, events up. Type-only declarations (`defineProps<Props>()`, `defineEmits<Emits>()`);
   use `withDefaults` for optional props and emit named, typed payloads.
3. Views compose route-level layout; presentational components take data and emit intent; no
   business rules, formatting loops, or HTTP in templates.
4. Render all four states. Error states are retryable and announced (`role="alert"`); empty states
   explain the next action. Never render stale data as if it were current.
5. Lists use a stable `:key` from the server id, never the array index; `v-if` and `v-for` never
   share an element; filtering and sorting live in `computed`, not template calls.
6. Accessibility basics: semantic elements, `label` bound to input, keyboard path for every
   action, visible focus, `aria-live` for async errors, `alt` text, no colour-only meaning.
7. Performance only after measurement: `shallowRef`/`markRaw` for large or third-party objects,
   `v-memo` for proven re-render hotspots, virtual scroll above a few hundred rows.
8. Done when `vue-tsc` passes and a component test covers at least one state transition.

### Phase 5 — Wire routing and guards

1. One `routes.ts` per context exporting `RouteRecordRaw[]`; leaf views use
   `component: () => import('./views/XxxView.vue')`, which becomes its own Vite chunk; heavy
   widgets load through `defineAsyncComponent`.
2. Route names are typed constants or literal union members; components navigate with names, not
   hand-written URL strings. `meta` carries `requiresAuth`, `title`, and breadcrumb data.
3. Guards live in `app/` (auth, permissions, unsaved-changes), not in views. Guard code reads the
   store; it never calls the API from inside a redirect loop.
4. Compose the module in the app router; verify the route appears in the bundle split. Done when
   typecheck passes and the route loads cold (direct URL, not only from a link).

### Phase 6 — Verify and report

1. Test with Vitest + Vue Test Utils for components and composables, MSW for HTTP, and Playwright
   for user-critical flows. Run the repo's own typecheck, lint, and test scripts; add no new runner.
2. Re-run the scanner and confirm no new findings on touched files:
   `node ../../scripts/audit-scan.mjs --root . --format json --category FE`
3. Open the changed route and exercise loading, error (throttle or force a failure), empty, and
   success. Record the commands and results in the change report.

### Playbook A — New domain module

1. Create `src/domains/<context>/{api,model,stores,components,views}/` and `routes.ts`.
2. Add `api/types.ts` from the backend contract, then one API function and its DTO → model mapper.
3. Add `stores/<name>Store.ts` with the async-state model and actions named as domain verbs.
4. Add one view + one presentational component with typed props/emits; wire the route lazily.
5. Add a mapper unit test, a store test, and one component state test.
6. Register the route module and run typecheck, tests, and the FE scanner.

### Playbook B — New page end-to-end

1. Confirm the endpoint exists and read its real response (OpenAPI, controller, or a captured payload).
2. `api` function + DTO → model mapping + typed error handling.
3. Store action (or composable for read-once pages). Expose the four states.
4. View: route params → load → states → content; child components receive model objects.
5. Empty and error branches designed before the happy path is polished.
6. Tests: one component test per state you can trigger; one e2e smoke if the flow is user-critical.

### Playbook C — Refactor a giant component

1. Pin current behaviour with a characterization test (renders, props, emitted events, key requests).
2. Move HTTP calls into `api` first; this shrinks the component without changing the template.
3. Extract reusable behaviour (fetching, formatting, validation, polling) into composables.
4. Split into container view + presentational children; props/emits replace implicit parent scope.
5. Delete the old code in the same slice; no dead copy behind a flag.
6. Done when the component is under ~200 lines, tests are still green, and the diff is reviewable.

### Playbook D — Extract the API layer

1. Inventory direct `axios`/`fetch` calls with `grep -R "axios\|fetch(" src/`.
2. Create `api/types.ts` and one function per endpoint; move inline response shapes into it.
3. Add DTO → model mapping and one error normaliser; delete per-call `catch` branches that guess.
4. Replace call sites with API functions; remove HTTP imports from components and stores.
5. Add a lint rule (`no-restricted-imports`) so the old path cannot return. Run tests per endpoint.

### Playbook E — Migrate one Options API page

1. Pick one route and inventory its `data`/`computed`/`methods`/`watch`/lifecycle, mixins,
   filters, `$set`, and event-bus usage. That inventory is the migration checklist.
2. Rewrite the script as `<script setup lang="ts">`; `data` → `ref`/`reactive`, `computed` →
   `computed`, `methods` → functions, lifecycle → `onMounted`/`onBeforeUnmount`.
3. Convert the Vuex module to a setup store; keep the template mostly unchanged and typed.
4. Replace removed Vue 2 features before deleting the compatibility build:
   filters → `computed`/format function; `this.$set` → direct assignment; `$on/$emit` bus →
   explicit `shared/lib/emitter.ts` + `onScopeDispose` cleanup; `.sync` → `v-model:prop`.
5. Type props/emits, add one component test, and migrate one page per slice. Never mix Options
   API and `<script setup>` in one component after the slice lands.

Load `references/vue3-checklist.md` when you need version gates, the pre-handoff checklist, or
copy-ready recipes (typed API function, setup store, composable cleanup, async state, v-model
component, route module, component test). Recipes live only there.

## Output contract

Return this report after the code lands. Write it in the user's language; keep code, identifiers,
paths, rule ids, and package coordinates in English.

```markdown
## Summary
<What changed, why, linked issue. One short paragraph.>

## Files changed
| Path | Change | Test added/updated |
|---|---|---|

## Contract
- Endpoints and types touched: <...>
- DTO → model mapping: <file>
- Error shape: <ApiError fields and where it is produced>

## State and states
- Server state: <store/action or composable>
- Local state: <component refs>
- loading / error / empty: <how each is rendered and tested>

## Verification
- <typecheck command> → pass
- <unit command> → pass (N tests)
- <e2e command> → pass / not configured
- audit-scan on touched files → no new findings
- naming-check on the touched module → no `NAME-F-*` blocking findings
- module-check on the touched domain → no new `MOD-F-*` boundary finding
- git checkpoint: one Conventional Commit for the verified module (`git-workflow`); working
  tree clean or only the next slice

## Follow-ups (not in this change)
- <...>
```

## Anti-patterns → corrections

| Anti-pattern | Why it hurts | Do instead |
|---|---|---|
| `axios`/`fetch` inside a component | Bypasses the ACL, errors and DTOs diverge | Call a typed `api/` function |
| One global `useAppStore` for everything | Implicit coupling, untestable state | One setup store per bounded context |
| `any`/`as` on an API response | Contract drift survives typecheck | DTO types + mapper + test |
| `watch` to copy one state into another | Two sources of truth, update races | `computed`; one owner for writable state |
| Async view with only `isLoading` | Blank or stale screens on failure/empty | Explicit loading/error/empty/content |
| Index as `v-for` key with reorder/filter | Wrong DOM reuse, stale inputs | Stable server id |
| Mutating props or their nested objects | Hidden parent mutation | Emit intent or copy into local state |
| Deep reactivity over large immutable data | Slow renders, memory churn | `shallowRef`, `markRaw`, `v-memo` only when measured |
| `v-html` with user/server content | XSS | Render text; sanitise with a maintained library if HTML is required |
| 800-line SFC or a chain of mixins | Untestable behaviour, merge conflicts | View + children + composables |
| Route added without lazy import | Page code in the entry chunk | `() => import()` per route |

## Red flags

- A component imports `axios`, `fetch`, or contains a URL literal.
- One domain imports another domain's store, view, or component.
- A boundary type gains `any`, `as`, or `@ts-ignore` in the diff.
- A new page has no error or empty branch, or renders stale data after a failed refetch.
- The diff adds a 400+ line SFC or a `watch` chain that mirrors state.
- Vue 2 features (filters, `$set`, `$on` bus, `.sync`) appear in a Vue 3 codebase.
- Tests cover only the happy path of a new async surface.
- A component/prop/emit/CSS name violates `naming-conventions`, or a public event/prop rename is
  not mirrored in the parent and tests → fix before handoff.
- A feature is added to `src/components`/`src/views` instead of its domain, or imports another
  domain's internals → move it through `module-structure` before handoff.
- `audit-scan` reports new FE findings on touched files and the report does not mention them.

## Related skills

- `java-vue-stack` — detect Vue version, build tool, router, and state library before deciding.
- `java-vue-audit` — repo-wide findings, severities, and counts; this skill builds, it does not audit.
- `java-vue-refactor` — when the migration needs a multi-slice plan and sequencing.
- `java-vue-review` — when the deliverable is a review of a diff, not a code change.
- `java-backend` — when the endpoint, DTO, or validation must change first.
- `ddd-architecture` — when the bounded-context boundary itself is unclear.
- `git-workflow` — commit cadence, Conventional Commits, branch and PR rules after verification.
- `naming-conventions` — component/composable/props/emits/type/CSS naming rules and `naming-check`.
- `module-structure` — domain folder placement, cross-domain boundaries, and module-check.
