# Java naming rules (hard rules and examples)

Companion to `naming-conventions/SKILL.md`. Every rule here is decidable by a human
reviewer and, where marked, by `scripts/naming-check.mjs` or Checkstyle. Source
versions are listed in `references/tooling-and-review.md`.

Conventions: `✅` allowed, `❌` forbidden, `⚠️` allowed only with a documented
repository exception. "Length" is measured in characters. "ASCII" means `A-Z`,
`a-z`, `0-9` only; no `_` or `$` unless the rule says so.

## Rule index

| Rule | Scope | Automated |
|---|---|---|
| NAME-J-001 | package/module | yes |
| NAME-J-002 | class / interface / enum / record | yes |
| NAME-J-003 | role prefixes and suffixes (DTO/VO/Request/Response/Impl) | partly |
| NAME-J-004 | constants and enum constants | yes |
| NAME-J-005 | fields | yes |
| NAME-J-006 | methods | yes |
| NAME-J-007 | parameters | yes |
| NAME-J-008 | local variables and catch parameters | yes |
| NAME-J-009 | generic type parameters | yes |
| NAME-J-010 | test classes and test methods | yes |
| NAME-J-011 | boolean names | yes |
| NAME-J-012 | annotation types | yes |
| NAME-J-013 | ubiquitous language, English, no pinyin/synonyms | manual |

## NAME-J-001 — Packages and modules

- Lowercase ASCII, dot-separated, reverse domain prefix: `com.acme.order`.
- One word per segment, no separators inside a segment, segment ≤20 chars, full name ≤80.
- Layer names follow the DDD baseline exactly: `domain`, `application`, `infrastructure`,
  `interfaces`; package by context before layer.
- No `_`, `$`, hyphen, uppercase, spaces, or non-ASCII.
- No placeholder package (`com.example`, `test`, `tmp`) in production code.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `com.acme.order.domain.model` | `com.Acme.Order_Service` |
| `com.acme.order.interfaces.rest` | `com.acme.order-service` |
| `com.acme.order.infrastructure.persistence` | `com.acme.order.impl` as a package role |

## NAME-J-002 — Classes, interfaces, enums, records

- UpperCamelCase (PascalCase), ASCII, noun or noun phrase.
- Acronyms are words: `XmlHttpRequest`, `HttpClient`, `OrderId`, `OrderUrl`, `OrderDto`,
  `OrderVo`. Never `XMLHTTPRequest`, `HTTPClient`, `OrderID`, `OrderURL`, `OrderDTO`.
- No special prefix/suffix (`mName`, `s_name`, `kName`), no `_` or `$`.
- Length ≤40; a name longer than 30 needs a clear domain term.
- Class = singular noun (`Order`, not `Orders`); utility-only classes may be plural
  (`Orders`) only when they are non-instantiable static helpers.
- Interface = role, noun or `-able` adjective (`OrderRepository`, `Payable`); no `I` prefix.
- Enum type = singular (`OrderStatus`); annotation type UpperCamelCase (`@Validated`).

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `class Order`, `interface Payable` | `class order`, `interface IOrderRepository` |
| `class HttpClient`, `class OrderDto` | `class HTTPClient`, `class OrderDTO` |
| `record Money(BigDecimal amount, Currency currency)` | `record MONEY_RECORD(...)` |

## NAME-J-003 — Role prefixes and suffixes

Approved role suffixes: `Controller`, `Service`, `Repository`, `Handler`, `Command`,
`Query`, `Request`, `Response`, `Dto`, `Vo`, `Exception`, `Config`, `Mapper`, `Test`, `IT`.

- `Request`/`Response` are HTTP transport types and live under `interfaces`.
- `Command`/`Query` are application inputs and live under `application`.
- `Dto`/`Vo` are explicit transport/read-model carriers; they must not be domain entities.
- `Entity` is only a persistence model (`OrderJpaEntity`) in `infrastructure/persistence`;
  the domain aggregate is `Order`, not `OrderEntity`.
- Do not use `Impl` for a new implementation: name it by mechanism (`JpaOrderRepository`,
  `InMemoryOrderRepository`). `*Impl` is a review warning, not a compile error.
- Vague role suffixes `Manager`, `Helper`, `Util`, `Data`, `Info`, `Object`, `Temp` are
  rejected when they replace a real role; `OrderManager` must become `OrderService` or
  `OrderPolicy`.
- Never abbreviate suffixes: no `Req`, `Resp`, `Svc`, `Repo`, `Ctrl`, `DTO` (all caps).

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `PlaceOrderRequest`, `OrderResponse` | `PlaceOrderReq`, `OrderResp` |
| `PlaceOrderCommand`, `JpaOrderRepository` | `PlaceOrderCommandImpl`, `OrderManager` |
| `domain.model.Order` + `infrastructure.persistence.OrderJpaEntity` | `domain.model.OrderEntity` |

## NAME-J-004 — Constants and enum constants

- `static final` deeply immutable fields → `UPPER_SNAKE_CASE`.
- `static final Logger logger` / `log` is the only lowercase exception.
- `static final` mutable objects are **not** constants: use lowerCamelCase and justify, or
  replace with an immutable type.
- Enum constants → `UPPER_SNAKE_CASE`; no lowercase or PascalCase enum values.
- Numeric literal suffixes use uppercase `L` (`0L`).

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `private static final int MAX_RETRY_COUNT = 3;` | `private static final int maxRetryCount = 3;` |
| `ORDER_PLACED`, `PAYMENT_FAILED` | `OrderPlaced`, `paymentFailed` |
| `private static final Logger logger = ...` | `private static final Logger LOGGER = ...` (team choice; pick one) |

## NAME-J-005 — Fields

- lowerCamelCase, noun or noun phrase; no `_`/`$`; no `m_`/`s_`/`k` prefixes; no Hungarian
  type prefixes (`strName`, `iCount`, `bEnabled`).
- Length ≤30; no single-letter fields.
- Boolean field: adjective without `is` prefix (`active`, `enabled`, `deleted`), because the
  accessor already reads `isActive()`. Do not name the field `isActive`.
- A field that stores a unit carries the unit (`timeoutMillis`, not `timeout`).
- Never expose public mutable fields; use a value object or accessor.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `private BigDecimal totalAmount;` | `private BigDecimal Total_Amount;` |
| `private boolean active;` | `private boolean isActive;` |
| `private long timeoutMillis;` | `private long timeout;` (ambiguous unit) |

## NAME-J-006 — Methods

- lowerCamelCase, verb or verb phrase (`placeOrder`, `cancel`, `findById`).
- Accessors: `getX()` for non-boolean, `isX()`/`hasX()`/`canX()` for boolean, `setX()` for
  mutation. A boolean never uses `get`.
- Predicates: `is`/`has`/`can`/`should`/`must` + adjective/noun (`isExpired`, `hasPermission`).
- Conversion: `toX` for a new independent object, `asX` for a view, `xValue` for primitives.
- Static factories: `of`, `from`, `valueOf`, `create`, `newInstance`; no `getInstance` on a
  factory that creates (semantic distinction, manual review).
- No vague names: `doSomething`, `process`, `handleData`, `execute2`, `manage`, `run` without
  a domain object. No `_` except test-method logical separators.
- Length ≤40.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `placeOrder(PlaceOrderCommand command)` | `doOrderProcess(cmd)` |
| `isExpired()`, `hasPermission(UserId id)` | `getExpired()`, `permissionCheck()` |
| `toResponse(Order order)` | `convertOrderToResponseDto(order)` (overlong) |

## NAME-J-007 — Parameters

- lowerCamelCase, noun or noun phrase; document units and identifiers (`customerId`,
  `timeoutMillis`, `pageSize`).
- Public methods: no one-character parameters; no `tmp`, `value1`, `param`, `arg`.
- Length ≤30; approved abbreviations only (`id`, `url`, `http`, `dto`, `vo`).
- Booleans use the same predicate vocabulary as methods (`includeDeleted`, `dryRun`).

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `void cancel(OrderId orderId, String reason)` | `void cancel(OrderId id, String s)` |
| `findPage(int pageSize, int pageNumber)` | `findPage(int n, int p)` |

## NAME-J-008 — Local variables and catch parameters

- lowerCamelCase, noun or noun phrase; no `_`/`$`; no Hungarian prefixes.
- Single letters allowed only for loop indices `i/j/k` and coordinates `x/y`; catch parameter
  `e` is allowed; the unnamed variable `_` is allowed by Java 21.
- Ban meaningless names: `tmp`, `temp`, `data`, `info`, `obj`, `val`, `res`, `foo`, `bar`,
  `test`, `value`, `result` (when `result` does not describe the actual result).
- Length ≤30; initialize close to first use.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `for (int i = 0; i < size; i++)` | `for (int index1 = 0; index1 < size; index1++)` (index1 is vague) |
| `catch (IllegalStateException e)` | `catch (IllegalStateException ex1)` |
| `OrderId orderId = command.orderId();` | `var data = command.orderId();` |

## NAME-J-009 — Generic type parameters

- A single capital letter, optionally a digit: `T`, `E`, `K`, `V`, `X`, `R`, `T2`.
- Or a class-style descriptor ending in `T`: `RequestT`, `ResultT`.
- No lowercase, no `TYPE`, `Type`, `TResult`, `ElementType` (except `ElementType` from the JDK
  is an imported type, not a declaration).

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `<T> T findById(OrderId id)` | `<Type> Type findById(OrderId id)` |
| `<K, V> Map<K, V> index(...)` | `<Key, Value> Map<Key, Value> index(...)` |
| `<RequestT> RequestT parse(...)` | `<TResult> TResult parse(...)` |

## NAME-J-010 — Test classes and test methods

- Unit test class: `<Subject>Test` (`OrderAggregateTest`); integration test class:
  `<Subject>IT` (`OrderRepositoryIT`). Test class lives in `src/test/java`.
- Test method describes an observable behaviour or invariant; `should_<expected>_when_<state>`
  is the default (`should_reject_when_credit_exceeded`), or a sentence-like camelCase
  (`orderCannotBePlacedWithoutCustomer`). Architecture tests may name the invariant
  (`domainDoesNotDependOnFrameworks`).
- Ban `test`, `test1`, `testMethod`, `works`, `foo`; no test depends on execution order.
- Test data builders: `OrderTestData`, not `TestUtil`/`DataHelper`.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `should_reject_when_credit_exceeded()` | `test1()` |
| `orderCannotBePlacedWithoutCustomer()` | `testOrder()` |
| `class OrderAggregateTest` | `class TestOrder` |

## NAME-J-011 — Boolean names

- Field/record component: adjective without `is` (`active`, `enabled`, `deleted`, `paid`).
- Method: `is`/`has`/`can`/`should`/`must` + adjective/noun (`isActive`, `hasItems`,
  `canCancel`); never `getActive`.
- Avoid negations: `isNotReady` → `isReady` with inverted branches; `nonEmpty` is allowed only
  when it is the domain term.
- Database column names may keep `is_` prefixes; map explicitly in the persistence model.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `private boolean active; public boolean isActive()` | `private boolean isActive;` |
| `boolean canCancel()` | `boolean getCanCancel()` |
| `boolean hasPermission(...)` | `boolean permission(...)` |

## NAME-J-012 — Annotation types

- UpperCamelCase; name the constraint or behaviour (`@ValidOrder`, `@Audited`), not the
  mechanism (`@OrderAnnotation` is forbidden).
- No suffix `Annotation`; no `I` prefix; no `_`/`$`.
- Retention/target are separate concerns; do not encode them in the name.

| ✅ Allowed | ❌ Forbidden |
|---|---|
| `@Audited`, `@ValidOrder` | `@AuditedAnnotation`, `@IAudited` |

## NAME-J-013 — Ubiquitous language (manual)

- Use the domain glossary spelling exactly: `Order`, `Customer`, `CreditLimit`; do not create
  synonyms (`Purchase`, `Client`, `LimitAmount`) in the same bounded context.
- English identifiers only; no pinyin or mixed-language names (`dingdan`, `kehuId`).
- One term per concept across Java, Vue, API fields, database columns, and error codes. The
  same concept must not be `OrderNo` in Java and `orderNumber` in TypeScript unless a mapping
  is explicit and documented.
- Names describe intent, not implementation (`CreditPolicy`, not `CreditCheckHelper`).

This rule is reviewed manually; `naming-check.mjs` cannot infer meaning.
