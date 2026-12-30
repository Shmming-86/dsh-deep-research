# Frontend naming rules (Vue 3 + TypeScript)

Companion to `naming-conventions/SKILL.md`. Every rule is decidable by a reviewer and,
where marked, by `scripts/naming-check.mjs`, `eslint-plugin-vue`, or
`@typescript-eslint/naming-convention`. Source versions are listed in
`references/tooling-and-review.md`.

`✅` allowed, `❌` forbidden, `⚠️` allowed only with a documented repository exception.

## Rule index

| Rule | Scope | Automated |
|---|---|---|
| NAME-F-001 | component files | yes |
| NAME-F-002 | component names / template casing | yes (declaration); template manual/lint |
| NAME-F-003 | composables | yes |
| NAME-F-004 | props | yes (declaration); template casing via lint |
| NAME-F-005 | emits/events | yes |
| NAME-F-006 | types, interfaces, enums, generics | yes |
| NAME-F-007 | constants | partly |
| NAME-F-008 | variables and functions | yes |
| NAME-F-009 | CSS class names and custom properties | yes |
| NAME-F-010 | module file names | yes |
| NAME-F-011 | Pinia stores | yes |
| NAME-F-012 | event handlers and callbacks | manual |
| NAME-F-013 | test files and test descriptions | partly |
| NAME-F-014 | ubiquitous language, English, no pinyin | manual |

## NAME-F-001 — Component files

- PascalCase, multi-word, `.vue`: `OrderCard.vue`, `OrderListView.vue`.
- `App.vue` is the only allowed single-word component; layout/root components may also be
  `AppHeader.vue`, `AppLayout.vue`.
- No `Component`/`Widget`/`Comp` suffix as a role: role comes from the name
  (`OrderSummary`, not `OrderSummaryComponent`).
- File name = component name; tests are `<Component>.test.ts` next to it or under `__tests__`.
- No kebab-case (`order-card.vue`), lowercase (`ordercard.vue`), or generic `index.vue` for a
  named component.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `OrderCard.vue`, `OrderListView.vue` | `orderCard.vue`, `OrderList.vue` (single word) |
| `App.vue`, `AppHeader.vue` | `CommonComponent.vue`, `index.vue` (named component) |

## NAME-F-002 — Component names and template casing

- Declared name (`defineOptions({ name: 'OrderCard' })`, `name: 'OrderCard'`) = PascalCase,
  multi-word, identical to the file name minus `.vue`.
- In templates, prefer kebab-case for in-DOM templates (`<order-card>`); in SFC templates use
  PascalCase consistently (`<OrderCard>`), never mix both in one codebase.
- Registered/global component names PascalCase; no `my-`/`the-` prefixes unless the repository
  uses the official singleton convention (`TheHeader.vue`) consistently.
- Base components use `Base` prefix (`BaseButton.vue`), singleton `The` prefix
  (`TheSidebar.vue`), tightly coupled child `ParentChild.vue` (`OrderCardHeader.vue`).

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `defineOptions({ name: 'OrderCard' })` | `defineOptions({ name: 'order-card' })` |
| `<OrderCard />` / `<order-card />` (one style) | `<orderCard />` |
| `TheHeader.vue`, `BaseButton.vue` | `MyHeader.vue`, `CommonButton.vue` |

## NAME-F-003 — Composables

- File and exported function start with `use`, followed by a PascalCase capability:
  `useOrderFilters.ts` / `useOrderFilters()`.
- Name the capability, not `useData`, `useHelper`, `useUtils`, `useThing`.
- One composable per file; return named refs/functions, not a single `data` object.
- Framework-provided composables keep their official names (`useI18n`, `useRouter`).

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `useOrderFilters.ts`, `usePagination.ts` | `orderFilters.ts`, `useData.ts` |
| `const { filters, resetFilters } = useOrderFilters()` | `const { data } = useFilters()` |

## NAME-F-004 — Props

- Script/type declaration: camelCase (`orderId`, `isEditable`), type PascalCase.
- Template attribute: kebab-case (`:order-id`, `:is-editable`); never camelCase in a template.
- Boolean props use `is`/`has`/`can`/`should` (`isEditable`, `canCancel`) and default to
  `false`; no `flag`/`enable` nouns.
- No `props` suffix in names (`orderProps`); the object is already `props`.
- Required props have no default; optional props have an explicit default or `?`.
- Avoid one-letter or abbreviated names (`id` is allowed as the canonical identifier).

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `defineProps<{ orderId: string; isEditable?: boolean }>()` | `defineProps<{ oid: string; editableFlag: boolean }>()` |
| `<OrderCard :order-id="order.id" :is-editable="canEdit" />` | `<OrderCard :orderId="order.id" />` |
| `props.orderId` | `props.data.orderId` |

## NAME-F-005 — Emits and events

- Event names kebab-case, verb or noun+past participle: `order-selected`, `order-created`,
  `update:modelValue`, `submit`.
- No camelCase/PascalCase event names, no `on` prefix (`onSelected` is a handler, not an event).
- `v-model` uses the official `update:modelValue` (or `update:<propName>`); never invent a
  different event contract.
- Local handler functions use `handle` + PascalCase (`handleOrderSelected`); callback props use
  `on` + PascalCase (`onOrderSelected`).
- Template listeners match the event name exactly: `@order-selected`.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `defineEmits<{ (e: 'order-selected', id: string): void }>()` | `defineEmits<{ (e: 'orderSelected', id: string): void }>()` |
| `@order-selected="handleOrderSelected"` | `@onSelected="handleOrderSelected"` |
| `update:modelValue` | `updateModelValue` |

## NAME-F-006 — Types, interfaces, enums, generics

- PascalCase, noun or noun phrase; no `I` prefix, no `Type`/`Interface` suffix.
- `interface` for object shapes/contracts; `type` for unions, aliases, mapped types.
- Why separate names: `Order` (domain model), `OrderResponseDto` (wire shape),
  `PlaceOrderRequest` (outgoing payload), `OrderStatus` (union/enum).
- Acronyms as words: `OrderId`, `ApiError`, `HttpClient`, `UrlParams`; never `OrderID`,
  `APIError`, `HTTPClient`.
- Generics: `T`, `TResult`, `TItem`; same rule as Java (single capital or `T` + PascalCase).
- Enums: type PascalCase, members PascalCase (`OrderStatus.Pending`) or const objects with
  `UPPER_SNAKE` keys + `as const`; do not mix enum and const-object style in one module.
- No `any` in public types; use `unknown` + narrowing.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `interface OrderResponseDto { ... }` | `interface IOrderResponse { ... }` |
| `type OrderStatus = 'PLACED' \| 'CANCELLED'` | `type OrderStatusType = ...` |
| `function findById<TResult>(...)` | `function findById<ResultType>(...)` |

## NAME-F-007 — Constants

- Module-level immutable primitive/array/object that is a true constant: `UPPER_SNAKE_CASE`
  (`DEFAULT_PAGE_SIZE`, `ORDER_STATUS_LABELS`).
- Exported option objects that are configured clients/stores are not constants:
  camelCase (`httpClient`, `orderStore`).
- Local `const` is a variable, not a constant: camelCase (`const orderId = ...`).
- No magic literals in components; name the value and put it in a module constant.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `export const DEFAULT_PAGE_SIZE = 20` | `export const defaultPageSize = 20` |
| `const orderApi = createOrderApi(httpClient)` | `const ORDER_API = createOrderApi(...)` |
| `const isEditable = computed(...)` | `const IS_EDITABLE = computed(...)` |

## NAME-F-008 — Variables and functions

- camelCase; functions are verb phrases (`fetchOrders`, `formatOrderTime`, `canConfirm`).
- Booleans: `is`/`has`/`can`/`should` (`isLoading`, `hasSelection`, `canSubmit`); never
  `flag`, `loadingFlag`, `notReady`.
- No single letters except loop indices `i/j/k`, coordinates `x/y`, and generic `T`; no `tmp`,
  `temp`, `data`, `info`, `obj`, `val`, `res`, `foo`, `bar`, `test`.
- Length: variables ≤30, functions ≤40; use the domain term, not an abbreviation.
- API functions use transport verbs (`getOrder`, `listOrders`, `createOrder`, `updateOrder`,
  `deleteOrder`); do not suffix with `Api` (`getOrderApi` ❌) because the module already defines
  the API boundary.
- Avoid `handleClick` without an object; prefer `handleOrderSelected`.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `const isLoading = ref(false)` | `const loadingFlag = ref(false)` |
| `function listOrders(params: OrderQuery)` | `function getData()` |
| `for (let i = 0; i < orders.length; i += 1)` | `for (let index1 = 0; ...)` |

## NAME-F-009 — CSS class names and custom properties

- Class selectors kebab-case: `.order-card`, `.order-card__title`, `.order-card--active`.
- BEM is optional but if used must be consistent: `block__element--modifier`; no camelCase,
  PascalCase, or underscores (`order_card`, `orderCard` ❌).
- Component-scoped styles: classes belong to the component; no generic global `.button` unless
  in a design-system layer.
- CSS custom properties kebab-case: `--order-card-padding`, `--color-accent`.
- No IDs for styling; no inline style except dynamic CSS variables.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `.order-card__title`, `.order-card--active` | `.orderCard_title`, `.OrderCardTitle` |
| `--order-card-padding: 12px` | `--orderCardPadding: 12px` |
| `:class="{ 'order-card--active': isActive }"` | `:class="{ orderCardActive: isActive }"` |

## NAME-F-010 — Module file names

- Vue components: PascalCase `.vue` (NAME-F-001).
- TypeScript/JavaScript modules: camelCase (`orderApi.ts`, `orderStore.ts`, `http.ts`,
  `router.ts`, `formatMoney.ts`); do not use kebab-case or PascalCase for non-components.
- Tests: `<module>.test.ts` / `<Component>.test.ts`; ambient types: `<name>.d.ts`;
  `index.ts` only as a deliberate barrel, not for a named domain module.
- Directory names kebab-case or domain nouns: `domains/order`, `shared/lib`; no `Utils`,
  `Common`, `Misc` dumping grounds.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `orderApi.ts`, `orderStore.ts`, `useOrderFilters.ts` | `order-api.ts`, `OrderApi.ts` |
| `orderStore.test.ts` | `orderStoreTest.ts` |
| `domains/order/api/` | `domains/order/APIs/` |

## NAME-F-011 — Pinia stores

- Store factory: `use<Domain>Store` (`useOrderStore`); file `<domain>Store.ts`
  (`orderStore.ts`).
- Store id kebab-case, matching the bounded context: `defineStore('order', ...)`.
- State fields nouns (`orders`, `selectedOrderId`, `isLoading`); actions verbs
  (`fetchOrders`, `selectOrder`, `clearSelection`); getters adjectives/predicates
  (`orderCount`, `hasSelection`).
- No `useStore`, `useCommonStore`, `useGlobalStore`; each store belongs to one context.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `export const useOrderStore = defineStore('order', ...)` | `export const useStore = defineStore('global', ...)` |
| `orderStore.fetchOrders()` | `orderStore.getData()` |

## NAME-F-012 — Event handlers and callbacks (manual)

- Local handler: `handle` + event/action in PascalCase (`handleOrderSelected`,
  `handleSubmit`).
- Callback prop: `on` + event in PascalCase (`onOrderSelected`, `onClose`).
- Do not prefix a plain variable with `handle`: `handleData` is not an event handler unless it
  is passed to a listener.
- A handler name states what it handles; `handleClick` is acceptable only for an inline generic
  handler; prefer the domain object.

## NAME-F-013 — Test files and test descriptions

- File: `<Subject>.test.ts`; component tests colocated or under `__tests__`.
- Description: a sentence describing behaviour and condition, not `works`/`test 1`:
  `it('shows an error when the order fails to load', ...)`.
- Test helper names: `mountOrderCard`, `createOrderFixture`; no `testUtil`, `helper1`.
- `describe` names the subject (`OrderCard`, `orderStore`), not "tests".

This rule is partly automated (file name); descriptions are a manual review item.

## NAME-F-014 — Ubiquitous language (manual)

- Use the same domain terms as the backend API and glossary: `Order`, `Customer`,
  `CreditLimit`; do not invent UI-only synonyms (`Purchase`, `Client`) for the same concept.
- English identifiers only; no pinyin or mixed-language names (`dingdan`, `kehu`).
- DTO/model names mirror the wire contract: `OrderResponseDto` ↔ Java `OrderResponse`;
  mapping happens once in `models/` or `api/`.
- A concept renamed in the domain must be renamed in the frontend in the same slice, or an
  explicit mapper must document the difference.
