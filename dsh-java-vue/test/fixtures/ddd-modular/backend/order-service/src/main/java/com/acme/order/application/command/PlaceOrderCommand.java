package com.acme.order.application.command;

import java.math.BigDecimal;

/**
 * Command accepted by the application layer. Validation of the HTTP payload happens at the
 * boundary ({@code PlaceOrderRequest}); the domain still enforces its own invariants.
 */
public record PlaceOrderCommand(String customerId, BigDecimal totalAmount) {
}
