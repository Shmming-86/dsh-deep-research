package com.acme.order.domain.model;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Order aggregate root.
 *
 * <p>Holds the order lifecycle invariants and deliberately has no Spring, Jakarta, Hibernate
 * or Jackson dependency: the domain package is checked by an ArchUnit test.
 */
public final class Order {

    public enum Status {
        PLACED,
        CONFIRMED,
        CANCELLED
    }

    private final UUID id;
    private final String customerId;
    private final BigDecimal totalAmount;
    private final Instant placedAt;
    private Status status;

    private Order(UUID id, String customerId, BigDecimal totalAmount, Instant placedAt, Status status) {
        this.id = Objects.requireNonNull(id, "id");
        this.customerId = requireText(customerId, "customerId");
        this.totalAmount = requirePositive(totalAmount);
        this.placedAt = Objects.requireNonNull(placedAt, "placedAt");
        this.status = Objects.requireNonNull(status, "status");
    }

    public static Order place(String customerId, BigDecimal totalAmount, Instant placedAt) {
        return new Order(UUID.randomUUID(), customerId, totalAmount, placedAt, Status.PLACED);
    }

    public static Order rehydrate(UUID id, String customerId, BigDecimal totalAmount,
                                  Instant placedAt, Status status) {
        return new Order(id, customerId, totalAmount, placedAt, status);
    }

    public void confirm() {
        if (status != Status.PLACED) {
            throw new IllegalStateException("only a placed order can be confirmed, was " + status);
        }
        this.status = Status.CONFIRMED;
    }

    public void cancel(String reason) {
        if (status == Status.CONFIRMED) {
            throw new IllegalStateException("confirmed orders cannot be cancelled directly");
        }
        requireText(reason, "cancellation reason");
        this.status = Status.CANCELLED;
    }

    public UUID id() {
        return id;
    }

    public String customerId() {
        return customerId;
    }

    public BigDecimal totalAmount() {
        return totalAmount;
    }

    public Instant placedAt() {
        return placedAt;
    }

    public Status status() {
        return status;
    }

    private static String requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + " is required");
        }
        return value;
    }

    private static BigDecimal requirePositive(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0) {
            throw new IllegalArgumentException("totalAmount must be positive");
        }
        return amount;
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof Order order && id.equals(order.id);
    }

    @Override
    public int hashCode() {
        return id.hashCode();
    }
}
