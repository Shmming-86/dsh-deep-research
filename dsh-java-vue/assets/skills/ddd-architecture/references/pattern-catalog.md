# Tactical pattern catalog

Loaded from `ddd-architecture/SKILL.md`. Each pattern gives the **trigger** that makes it earn its
place, its **shape** (framework-free Java; Spring wiring lives in `java-backend`), the **failure
mode** meaning it was misapplied, and the **test signal** that proves it works.

## 1. Aggregate

**Trigger.** Two or more objects must be consistent at the same instant, and a command changes
them together. The aggregate is the transaction boundary.

```java
public final class Order {
    private final OrderId id; private OrderStatus status; private final List<OrderLine> lines;
    public static Order place(OrderId id, List<OrderLine> lines) {
        if (lines.isEmpty()) throw new DomainRuleViolation("ORDER_EMPTY", "order needs a line");
        return new Order(id, OrderStatus.PLACED, List.copyOf(lines));
    }
    public void cancel() {
        if (status != OrderStatus.PLACED) throw new DomainRuleViolation("ORDER_NOT_PLACEABLE", "only placed orders");
        this.status = OrderStatus.CANCELLED;
        register(new OrderCancelled(id.value(), Instant.now()));
    }
}
```

**Failure mode.** A god aggregate spanning order, payment, and stock (lock contention, long transactions); an anemic aggregate
with setters that lets callers violate invariants; an invariant that reads another aggregate inside the same transaction.

**Test signal.** Plain JUnit constructs the aggregate and asserts each invariant throws with its
code — no Spring, no database; the handler test asserts one flush per use case.

## 2. Value object

**Trigger.** A primitive carries rules, units, validation, or format (`Money`, `Email`,
`DateRange`, `OrderId`), or two fields always travel together.

```java
public record Money(BigDecimal amount, Currency currency) {
    public Money {
        Objects.requireNonNull(amount); Objects.requireNonNull(currency);
        if (amount.scale() > 2) throw new DomainRuleViolation("MONEY_SCALE", "max 2 decimals");
    }
    public Money plus(Money other) {
        if (!currency.equals(other.currency)) throw new DomainRuleViolation("CURRENCY_MISMATCH", "currency differs");
        return new Money(amount.add(other.amount), currency);
    }
}
```

**Failure mode.** Validation repeated at every call site instead of once in the constructor;
`double`/`float` for money; a mutable value object with setters; equality by identity.

**Test signal.** Parameterized tests for every invalid construction, plus an equality/immutability
test proving two equal instances are interchangeable.

## 3. Domain event

**Trigger.** Something happened that another aggregate or context must react to, or consistency
between aggregates can be eventual. Events are facts, never commands.

```java
public record OrderPlaced(UUID orderId, UUID customerId, Money total, Instant occurredAt) {}
// inside the aggregate
private final List<Object> events = new ArrayList<>();
protected void register(Object event) { events.add(event); }
public List<Object> pullEvents() { var copy = List.copyOf(events); events.clear(); return copy; }
```

**Failure mode.** An event that tells the consumer what to do (a command named like an event); events carrying JPA entities or the
whole aggregate; handlers running inside the publishing transaction; publication before commit without an outbox (dual write).

**Test signal.** A handler test where the downstream port throws proves no event escapes before
commit; a consumer test replays the same event twice and asserts idempotency; a serialization
contract test pins the payload.

## 4. Repository port and adapter

**Trigger.** The aggregate must be loaded and saved and the domain must stay free of persistence
types, or a second implementation (in-memory, another store) is plausible.

```java
// domain/repository — domain language only
public interface OrderRepository { Optional<Order> byId(OrderId id); void save(Order order); }
// test double, same interface — domain tests need no container
final class InMemoryOrderRepository implements OrderRepository {
    private final Map<OrderId, Order> store = new HashMap<>();
    public Optional<Order> byId(OrderId id) { return Optional.ofNullable(store.get(id)); }
    public void save(Order order) { store.put(order.id(), order); }
}
```

**Failure mode.** One repository per table; the port returning `Page`, `EntityManager`, or a JPA entity; transaction
control inside the adapter; a repository returning a read DTO (that is a read model, not a repository).

**Test signal.** Domain and application tests run with the in-memory double and no persistence
mock; an adapter test round-trips an aggregate and asserts every field, including nulls and
collections.

## 5. Domain service

**Trigger.** A stateless rule spans two or more aggregates or is not a natural method on one
aggregate — and it contains no I/O.

```java
public final class TransferPolicy {
    public boolean canTransfer(Account from, Account to, Money amount) {
        return !from.id().equals(to.id()) && from.balance().isAtLeast(amount) && !from.isFrozen();
    }
}
```

**Failure mode.** The "domain service" grows repository calls, transactions, or external HTTP and becomes an application service
in the wrong package; a service invented to avoid modelling behaviour on the aggregate; a static utility class used as a service.

**Test signal.** A unit test passes plain aggregates in, asserts a boolean or a new value out, and
uses no mocks — if it needs a mock, it is not a domain service.

## 6. Anti-corruption layer (ACL)

**Trigger.** A legacy system, vendor API, or a second bounded context has a model and language
that must not enter the domain.

```java
public final class ErpCustomerAdapter implements CustomerDirectory {
    private final ErpClient erp;                       // infrastructure
    public Customer find(CustomerId id) {
        var dto = erp.fetch(id.value());               // vendor shape
        return new Customer(id, dto.displayName(), "A".equals(dto.category()) ? Tier.GOLD : Tier.STANDARD);
    }
}
```

**Failure mode.** The ACL mirrors every vendor field instead of the domain's needs; no mapping test, so a vendor rename changes
behaviour silently; the ACL sits in `domain`; vendor errors leak through as HTTP 500 instead of a translated domain failure.

**Test signal.** A mapping test with a recorded vendor payload — unknown fields ignored, optional
fields absent, vendor error translated. The domain never imports the vendor package (ArchUnit:
`domain..` must not depend on `..external..`).

## 7. Specification

**Trigger.** The same predicate is needed for validation, filtering, and authorization, or rules
compose with `and`/`or`/`not` and change independently.

```java
public interface OrderSpecification { boolean isSatisfiedBy(Order order); }

public final class HighValueOrder implements OrderSpecification {
    public boolean isSatisfiedBy(Order order) {
        return order.total().amount().compareTo(BigDecimal.valueOf(10_000)) >= 0;
    }
}
```

**Failure mode.** The specification duplicates SQL that is also hand-written in a query; it becomes a generic query
builder; a one-off inline `if` is wrapped in a class for ceremony; the predicate reads mutable external state.

**Test signal.** A truth-table test per specification and per composition; the same instance is
reused by the validator and the query filter and both agree on a shared fixture.

## 8. Read model / CQRS-lite

**Trigger.** List screens, dashboards, or reporting need a shape the aggregate does not provide,
and read cost (or query count) dominates. Reads do not need invariants.

```java
public record OrderSummary(UUID id, String status, BigDecimal total) {}

public interface OrderSummaryQuery {
    Slice<OrderSummary> list(OrderFilter filter, Pageable page);
}
```

**Failure mode.** Full event-sourced CQRS adopted as the default for a CRUD app; the read model is written synchronously
in the write transaction (dual write); projections drift silently because no test compares them to the write model.

**Test signal.** A query contract test pins the projection columns; an eventual-consistency test
writes through the command side, delivers the event, then asserts the read model — with the
consumer replayed twice to prove idempotency.
