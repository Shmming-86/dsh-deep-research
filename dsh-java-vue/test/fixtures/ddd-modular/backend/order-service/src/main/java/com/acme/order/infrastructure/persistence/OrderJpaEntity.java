package com.acme.order.infrastructure.persistence;

import com.acme.order.domain.model.Order;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * JPA persistence model. Deliberately separate from the aggregate: the database schema can
 * change without leaking into the domain.
 */
@Entity
@Table(name = "orders")
public class OrderJpaEntity {

    @Id
    private UUID id;

    @Column(name = "customer_id", nullable = false)
    private String customerId;

    @Column(name = "total_amount", nullable = false, precision = 19, scale = 2)
    private BigDecimal totalAmount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Order.Status status;

    @Column(name = "placed_at", nullable = false)
    private Instant placedAt;

    protected OrderJpaEntity() {
    }

    private OrderJpaEntity(UUID id, String customerId, BigDecimal totalAmount,
                           Order.Status status, Instant placedAt) {
        this.id = id;
        this.customerId = customerId;
        this.totalAmount = totalAmount;
        this.status = status;
        this.placedAt = placedAt;
    }

    static OrderJpaEntity fromDomain(Order order) {
        return new OrderJpaEntity(order.id(), order.customerId(), order.totalAmount(),
                order.status(), order.placedAt());
    }

    Order toDomain() {
        return Order.rehydrate(id, customerId, totalAmount, placedAt, status);
    }
}
