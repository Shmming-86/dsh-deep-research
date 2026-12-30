package com.acme.order.interfaces.rest.dto;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * HTTP response contract. The domain aggregate is never serialised directly, so the wire
 * format can evolve independently of the model.
 */
public record OrderResponse(
        String id,
        String customerId,
        String status,
        BigDecimal totalAmount,
        Instant placedAt) {
}
