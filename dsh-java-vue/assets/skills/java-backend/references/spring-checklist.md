# Spring Boot 3 backend checklist and recipes

Companion to `java-backend/SKILL.md`; load it for exact Spring idiom and version-gated flags.
**3.2** = Boot 3.2 (Spring 6.1, Hibernate 6.4), **3.3** = Boot 3.3 (Spring 6.1.x, Hibernate
6.5); both require Java 17, Java 21 is the recommended LTS.

## Version-aware matrix

| Area | Boot 3.2 / 3.3 | Replace (Boot 2.x / javax) with |
|---|---|---|
| Namespace | `jakarta.*` only | `javax.persistence/validation/servlet/annotation/transaction` → `jakarta.*` |
| Security DSL | `authorizeHttpRequests`, `requestMatchers` | `authorizeRequests`, `antMatchers`, `WebSecurityConfigurerAdapter` |
| HTTP client | `RestClient` (3.2+); `WebClient` only for reactive | `RestTemplate` for new blocking code |
| API docs | springdoc-openapi 2.x | springfox 2/3 (dead on Boot 3) |
| Test slices | `@MockBean` (deprecated in 3.4) | 3.4+: `@MockitoBean` / `@MockitoSpyBean` |
| Testcontainers | `@ServiceConnection` (3.1+) | `@DynamicPropertySource` boilerplate |
| JPA ids | Hibernate 6: `GenerationType.AUTO` = sequence | legacy `TABLE` generator config |
| Mapping | MapStruct 1.5+ (3.2), 1.6 (3.3) | `BeanUtils.copyProperties` (silent field loss) |

## Boundary — `interfaces/rest`

- [ ] Request/response are records with `jakarta.validation` constraints; no JPA entity reaches HTTP; `@Valid @RequestBody` for bodies; `@Validated` on the class for `@RequestParam`/`@PathVariable` constraints (`@Min`, `@Size`, `@Pattern`); body is bind → validate → one handler call → map → return, under 30 lines.
- [ ] Semantic status: 201+`Location`, 204 delete, 400 validation, 404 missing, 409 rule/state conflict, 500 unknown only; `ProblemDetail` (RFC 7807/9457) with a stable `code` the frontend `ApiError` also uses.
- [ ] Mutating endpoints accept `Idempotency-Key` where retries are realistic; CORS origins from config, never `*`; `spring.jpa.open-in-view=false`.

## Application — `application/command|query`

- [ ] `@Transactional` on the handler's public method, queries `readOnly = true`, never on controllers/repositories or self-invoked methods.
- [ ] No HTTP/MQ call inside the transaction; publish via outbox port or `@TransactionalEventListener(phase = AFTER_COMMIT)`.
- [ ] Commands/Queries are records; handlers are `@Service` classes with constructor injection, no mutable state, one use case each; shared cross-use-case logic goes to a domain service, not a base handler; `REQUIRES_NEW` only for audit/outbox, with its rollback consequence written down.

## Domain — `domain/model`

- [ ] No `org.springframework`, `jakarta.persistence`, `org.hibernate`, `com.fasterxml.jackson`, `com.baomidou` imports.
- [ ] Aggregates expose behaviour, not setters; invariants throw a typed domain exception carrying a code.
- [ ] Value objects are immutable records that validate in the compact constructor; other aggregates are referenced by id, never object graphs; domain events are past-tense records collected in the aggregate and published after commit; one repository interface per root, in domain terms (`Optional<Order> byId(OrderId)`), never Spring Data types.

## Persistence — `infrastructure/persistence`

- [ ] JPA for aggregate writes; projection/MyBatis/jOOQ for read models and reporting. One aggregate, one ORM.
- [ ] N+1 fix order: projection → `@EntityGraph` → `hibernate.default_batch_fetch_size` → two-query fetch; no `join fetch` on a collection with `Pageable`.
- [ ] `@Version` on concurrently edited roots + bounded retry on `OptimisticLockingFailureException`; pessimistic locks only for measured contention.
- [ ] Batch: `hibernate.jdbc.batch_size` 30–50, `order_inserts/updates=true`, driver `rewriteBatchedStatements=true` (MySQL), chunked `flush()`+`clear()`; Flyway/Liquibase owns the schema, `ddl-auto=validate` outside tests, no H2 where prod is PostgreSQL/MySQL; collections `LAZY`, list endpoints use projections, `@Query` named parameters with sort/filter allowlists.

## Security

- [ ] Deny by default (`anyRequest().authenticated()`), explicit public matchers, narrow actuator exposure; `@EnableMethodSecurity` + `@PreAuthorize("hasAuthority('order:write')")` on handlers reachable from several entry points; authorization checks the resource owner/tenant, not just login.
- [ ] Stateless JWT via `spring-boot-starter-oauth2-resource-server`; cookies only with CSRF protection; tenant id is a mandatory repository filter.
- [ ] Request DTOs are explicit allowlists (mass-assignment defence), `@JsonIgnore` is not a security boundary, BCrypt/Argon2 for passwords, no secrets in `application*.yml`; MyBatis `#{}` not `${}`, outbound URLs allowlisted (SSRF).

## Testing

- [ ] Pyramid: domain unit (no Spring) → application with mocked ports → `@WebMvcTest` → one `@SpringBootTest` + Testcontainers per use case; `@ServiceConnection` for PostgreSQL/MySQL/Kafka; ArchUnit: `domain..` framework-free, `interfaces..` must not import `..infrastructure..`.
- [ ] Refactors start with a characterization test pinning status/body/error code; deterministic time via injected `Clock`; query-count test for each list endpoint touched via Hibernate statistics, rollback test for each new transaction.

## Observability

- [ ] Actuator `health,info,metrics,prometheus` exposed; liveness/readiness probes; details `when-authorized`.
- [ ] Micrometer `Observation` around use cases and outbound clients; bounded tags (`context`, `usecase`, `outcome`), never user/order ids.
- [ ] SLF4J parameterized logs, JSON encoder in prod, `traceId`/`spanId` in MDC, one line per request outcome; no PII, tokens, or request bodies.

## Recipes
**R1 — thin controller.** One handler call, DTO mapping, semantic status.

```java
@RestController
@RequestMapping("/api/orders")
class OrderController {
    private final CreateOrderHandler createOrder;
    private final OrderApiMapper mapper;
    @PostMapping
    ResponseEntity<OrderResponse> create(@Valid @RequestBody CreateOrderRequest request) {
        var order = createOrder.handle(request.toCommand());
        return ResponseEntity.created(URI.create("/api/orders/" + order.id())).body(mapper.toResponse(order));
    }
}
```
**R2 — RFC 7807 handler.** Domain exception → stable `code`; validation → field errors.

```java
@RestControllerAdvice
class ApiExceptionHandler {
    @ExceptionHandler(DomainRuleViolation.class)
    ProblemDetail onRule(DomainRuleViolation e) {
        var pd = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
        pd.setProperty("code", e.code());
        return pd;
    }
    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail onInvalid(MethodArgumentNotValidException e) {
        var pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Validation failed");
        pd.setProperty("errors", e.getFieldErrors().stream()
                .map(f -> Map.of("field", f.getField(), "code", f.getCode())).toList());
        return pd;
    }
}
```
**R3 — aggregate with a value object.** Framework-free; invariants throw with a code.

```java
public record Money(BigDecimal amount, Currency currency) {
    public Money {
        Objects.requireNonNull(amount); Objects.requireNonNull(currency);
        if (amount.scale() > 2) throw new DomainRuleViolation("MONEY_SCALE", "max 2 decimals");
    }
}

public final class Order {
    private final OrderId id; private OrderStatus status; private final List<OrderLine> lines;
    public void cancel(String reason) {
        if (status == OrderStatus.SHIPPED) throw new DomainRuleViolation("ORDER_SHIPPED", "cannot cancel");
        this.status = OrderStatus.CANCELLED;
        register(new OrderCancelled(id.value(), reason, Instant.now()));
    }
}
```
**R4 — repository port + JPA adapter.** Application code sees only the port.

```java
// domain/repository
public interface OrderRepository { Optional<Order> byId(OrderId id); void save(Order order); }

// infrastructure/persistence
@Repository
class JpaOrderRepository implements OrderRepository {
    private final OrderJpaRepository jpa; private final OrderPersistenceMapper mapper;
    public Optional<Order> byId(OrderId id) { return jpa.findById(id.value()).map(mapper::toDomain); }
    public void save(Order order) { jpa.save(mapper.toEntity(order)); }
}
```
**R5 — MapStruct mapper, fail on unmapped fields.**

```java
@Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.ERROR)
interface OrderApiMapper {
    @Mapping(target = "id", source = "id.value")
    @Mapping(target = "status", source = "status", qualifiedByName = "statusToApi")
    OrderResponse toResponse(Order order);
}
```
**R6 — transactional handler with idempotency.** The unique index on the key is the real guard.

```java
@Service
class CreateOrderHandler {
    private final OrderRepository orders; private final ProcessedCommandRepository processed;
    @Transactional
    public Order handle(CreateOrderCommand cmd) {
        if (processed.exists(cmd.idempotencyKey())) return orders.byId(cmd.orderId()).orElseThrow();
        var order = Order.place(OrderId.newId(), cmd.lines(), cmd.paymentMethod());
        orders.save(order);
        processed.mark(cmd.idempotencyKey());   // concurrent duplicate -> constraint violation -> 409/retry
        return order;
    }
}
```
**R7 — ArchUnit rule.** Fails the build on a dependency inversion.

```java
@AnalyzeClasses(packages = "com.acme", importOptions = ImportOption.DoNotIncludeTests.class)
class ArchitectureTest {
    @ArchTest static final ArchRule domain_is_framework_free =
        noClasses().that().resideInAPackage("..domain..").should().dependOnClassesThat()
            .resideInAnyPackage("org.springframework..", "jakarta.persistence..", "org.hibernate..",
                "com.fasterxml.jackson..", "com.baomidou..", "..infrastructure..");
}
```
**R8 — Testcontainers integration test.** `@ServiceConnection` replaces `@DynamicPropertySource`.

```java
@SpringBootTest
@Testcontainers
class CreateOrderIT {
    @Container @ServiceConnection
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
    @Autowired CreateOrderHandler handler;
    @Test void rolls_back_when_payment_port_fails() { /* assert no rows persisted */ }
}
```
