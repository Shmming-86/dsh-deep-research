---
name: naming-conventions
description: "Apply hard, decidable naming rules for Java and Vue code: packages, classes/interfaces/enums/annotations, constants, fields, methods, parameters, locals, generics and test methods on the backend; component files/names, composables, props/emits, types, constants, CSS classes and stores on the frontend. Use when writing, renaming, or reviewing identifiers, or when a team needs a naming standard with allowed and forbidden examples. Also triggers on 命名规范、命名约定、类名、方法名、变量名、包名、组件命名、props 命名、代码评审。"
whenToUse: "Identifiers are being created, renamed, or reviewed and a repository-wide naming convention must be applied or audited."
---

# Naming conventions — decidable rules, not style advice

Names are the cheapest documentation and the most expensive thing to change later. This skill
turns naming into **hard rules with allowed/forbidden examples**, split by identifier category,
and connects them to read-only automation. It applies to Java/Spring Boot and Vue 3/TypeScript
in the same repository.

## When to use

- Writing new Java or Vue code: pick names per the rule tables before writing the signature.
- Renaming a class/field/component/event and needing the canonical form.
- Reviewing a diff for naming violations, or setting up a team naming standard.
- A legacy repository has mixed conventions and a migration order is needed.

## When not to use

- Deciding the architecture or bounded context (`ddd-architecture`, `java-vue-refactor`).
- Pure formatting/lint issues (use the project formatter; Checkstyle/ESLint configs here cover
  naming only).
- Deciding whether a refactor is safe (`java-vue-review`), or reporting general code debt
  (`java-vue-audit`).

## Core principles

1. **One convention per repository.** Read existing code, `CONTRIBUTING.md`, Checkstyle/ESLint
   config, and the domain glossary first. The rules here are the default; a documented
   repository exception wins, but it must be written down.
2. **New code is always compliant; old code is fixed when touched.** A rename of public API,
   JSON fields, DB columns, or component contracts is a breaking change and gets its own
   verified slice.
3. **Machine-decidable first.** If a rule can be checked by `naming-check.mjs`, Checkstyle, or
   ESLint, do not rely on taste. The remaining semantic rules have a manual checklist.
4. **Names encode the domain, not the mechanism.** `CreditPolicy` beats `CreditCheckHelper`;
   `OrderId` beats `Id`; `isExpired()` beats `checkExpired()`.
5. **ASCII English identifiers.** No pinyin, no mixed language, no Unicode letters or emoji in
   production identifiers (JLS allows Unicode, but the team rule is ASCII).
6. **No abbreviations except the approved set.** `id`, `url`, `http`, `api`, `dto`, `vo` as
   words: `OrderId`, `ApiError`, `HttpClient`. Never `ord`, `usr`, `qty`, `amt`.
7. **Length is a budget, not a goal.** Type ≤40, method/function ≤40, field/variable/parameter
   ≤30, package segment ≤20; prefer a longer clear name to a cryptic short one under the cap.

## Rule map (hard rules + examples)

Full tables with every allowed/forbidden case: `references/java-naming.md` and
`references/frontend-naming.md`.

### Java

| Rule | Allowed ✅ | Forbidden ❌ |
|---|---|---|
| `NAME-J-001` package | `com.acme.order.domain.model` | `com.Acme.Order_Service`, `com.acme.order-service` |
| `NAME-J-002` type | `Order`, `HttpClient`, `OrderDto` | `order`, `HTTPClient`, `OrderDTO` |
| `NAME-J-003` role/suffix | `PlaceOrderRequest`, `JpaOrderRepository` | `PlaceOrderReq`, `OrderRepositoryImpl`, `OrderEntity` in domain, `OrderManager` |
| `NAME-J-004` constant | `MAX_RETRY_COUNT`, `ORDER_PLACED` | `maxRetryCount` (`static final`), `OrderPlaced` enum value |
| `NAME-J-005` field | `totalAmount`, `active`, `timeoutMillis` | `Total_Amount`, `isActive` field, `strName`, `timeout` (unit missing) |
| `NAME-J-006` method | `cancel(OrderId)`, `isExpired()`, `toResponse()` | `doCancel()`, `getExpired()`, `processData()` |
| `NAME-J-007` parameter | `orderId`, `pageSize`, `dryRun` | `id`, `n`, `param`, `temp` in a public method |
| `NAME-J-008` local | `for (int i = 0; ...)`, `orderId`, `e` | `for (int index1...)`, `data`, `obj`, `tmp`, `res` |
| `NAME-J-009` generic | `T`, `K`, `V`, `RequestT` | `Type`, `TResult`, `KEY` |
| `NAME-J-010` test | `OrderAggregateTest`, `should_reject_when_credit_exceeded()` | `TestOrder`, `test1()`, `works()` |
| `NAME-J-011` boolean | `active` field + `isActive()`; `hasPermission()` | `isActive` field; `getExpired()`; `isNotReady` |
| `NAME-J-012` annotation | `@Audited`, `@ValidOrder` | `@AuditedAnnotation`, `@IAudited` |
| `NAME-J-013` language | `CreditLimit`, `OrderId` | `dingdan`, `Purchase` for `Order` in the same context |

### Frontend

| Rule | Allowed ✅ | Forbidden ❌ |
|---|---|---|
| `NAME-F-001` component file | `OrderCard.vue`, `OrderListView.vue` | `orderCard.vue`, `OrderList.vue` (single word), `CommonComponent.vue` |
| `NAME-F-002` component name | `defineOptions({ name: 'OrderCard' })` | `name: 'order-card'`, mixed `<OrderCard>`/`<order-card>` |
| `NAME-F-003` composable | `useOrderFilters.ts`, `usePagination()` | `orderFilters.ts`, `useData()` |
| `NAME-F-004` props | `orderId`, `isEditable`; `:order-id` | `oid`, `editableFlag`, `:orderId` |
| `NAME-F-005` emits | `order-selected`, `update:modelValue` | `orderSelected`, `onSelected` event |
| `NAME-F-006` type | `OrderStatus`, `OrderResponseDto`, `TResult` | `IOrder`, `OrderStatusType`, `APIError` |
| `NAME-F-007` constant | `export const DEFAULT_PAGE_SIZE = 20` | `export const defaultPageSize = 20` (true constant) |
| `NAME-F-008` variable/function | `isLoading`, `fetchOrders`, `handleOrderSelected` | `loadingFlag`, `getData`, `data`, `tmp` |
| `NAME-F-009` CSS | `.order-card__title`, `--order-card-padding` | `.orderCard_title`, `--orderCardPadding` |
| `NAME-F-010` module file | `orderApi.ts`, `orderStore.ts`, `http.ts` | `order-api.ts`, `OrderApi.ts` |
| `NAME-F-011` store | `useOrderStore`, `defineStore('order', ...)` | `useStore`, `defineStore('global', ...)` |
| `NAME-F-012` handler | `handleOrderSelected`, `onOrderSelected` | `handleData`, `onClick` as a prop name |
| `NAME-F-013` test | `OrderCard.test.ts`, descriptive `it('...')` | `test1.ts`, `it('works')` |
| `NAME-F-014` language | `Order`, `CreditLimit` | `dingdan`, `Purchase` for the same concept |

## Workflow

### Phase 0 — Establish the local convention

1. Read `CONTRIBUTING.md`, `README`, Checkstyle/ESLint configs, and the domain glossary.
2. Run the checker to see the existing baseline; do not assume the repository follows this
   pack's defaults.
3. Record deviations in the repository (ADR or `docs/naming-exceptions.md`) before adding code.

### Phase 1 — Name while writing

1. Pick the rule row for each identifier before writing it; fix the name before the code grows
   around it.
2. Prefer the domain glossary term; if the term is missing, add it to the glossary first.
3. Keep one concept/one name across API, frontend, and database; if a transport name differs,
   make the mapping explicit (`models/`) and document it.
4. For a rename, use the refactor skill: tests first, rename via IDE, verify, commit separately.

### Phase 2 — Check

```bash
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format json
node <skill-base>/../../scripts/naming-check.mjs --root <repo> --format markdown
```

Then run the language-native gates:

```bash
# Java: Checkstyle naming rules (config example in references/checkstyle-naming.xml)
mvn -q checkstyle:check
# Frontend: eslint-plugin-vue + @typescript-eslint/naming-convention
pnpm eslint .
```

Do not duplicate findings: the checker covers file-level Java/Vue rules ESLint/Checkstyle
cannot see; the linters cover AST-level rules the checker misses.

### Phase 3 — Manual semantics

Run the checklist in `references/tooling-and-review.md` §5. The checker cannot judge whether a
name reflects the domain, whether a role suffix is honest, or whether a test name describes a
behaviour.

## Output contract

For a naming review or standard proposal, return:

```markdown
## Naming verdict
<compliant / violations found / needs convention decision>

## Violations
| Rule | Location | Current | Allowed form | Why |
|---|---|---|---|---|
| NAME-J-002 | `OrderDTO.java:12` | `OrderDTO` | `OrderDto` | Acronyms are words (Google Java Style §5.3) |

## Convention decisions
- <camelCase vs kebab-case files, enum vs const object, BEM vs utility, etc.>

## Automated evidence
- `naming-check`: <n> findings (rule ids)
- Checkstyle / ESLint: <command and result>
- Manual checklist: <passed items / open questions>

## Migration notes
- <new code hard rules; touched legacy fixed; public renames listed as breaking changes>
```

Write prose in the user's language; identifiers, commands, and rule ids stay English.

## Red flags

- "We will rename everything later" → new code follows the rules now; legacy renames are
  separate, verified slices.
- A name is vague (`Helper`, `Manager`, `Data`, `Info`, `Util`) and the justification is
  "it's obvious" → it is not; name the responsibility.
- Boolean named `flag`/`enable`/`notReady`, or a method returning boolean named `getX` → fix.
- Suffix lies: `OrderEntity` in `domain`, `OrderDto` used as an aggregate, `Request` used as a
  command, `Impl` added to a new class → fix the role or the name.
- Acronyms in caps (`URL`, `DTO`, `API`) → convert to words (`Url`, `Dto`, `Api`).
- Renaming a public API field/component prop/event without updating both stacks and tests →
  breaking change; make it an explicit slice.
- Copying identifiers from a legacy module into a new context (`LegacyOrderService` reused) →
  re-derive the name from the domain.
- A file name does not match its component/store/export → imports and stack traces lie.

## Sources and versions

Full table with URLs and versions in `references/tooling-and-review.md` §1. Primary sources:
Java Language Specification SE 21 §3.8/§6.1; Oracle Code Conventions §9 (last revision
1999-04-20); Google Java Style Guide §5 (commit `a9c5f82`, accessed 2026-11-17);
Effective Java 3rd ed. Item 68 (2018); Vue 3.5.45 Style Guide;
eslint-plugin-vue 10.12.1; typescript-eslint 8.73.0 naming-convention;
Airbnb JavaScript Style Guide / eslint-config-airbnb 19.0.4; Checkstyle 14.4.0.

## Related skills

- `java-backend` — apply the Java rules while implementing.
- `vue-frontend` — apply the frontend rules while implementing.
- `java-vue-review` — check names in a diff and return blocking/non-blocking findings.
- `java-vue-refactor` — rename in behaviour-preserving slices, tests first.
- `java-vue-audit` — repo-wide naming findings as part of code debt.
- `module-structure` — where the named type/component belongs (context/domain/layer).
- `java-vue` — routes a request that is only about naming to this skill.
