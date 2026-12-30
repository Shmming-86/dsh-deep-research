package com.acme.order.interfaces.rest;

import com.acme.order.domain.model.Order;
import com.acme.order.interfaces.rest.dto.OrderResponse;
import org.springframework.stereotype.Component;

/**
 * The only place that knows both the domain model and the HTTP DTO.
 */
@Component
public class OrderResponseMapper {

    public OrderResponse toResponse(Order order) {
        return new OrderResponse(
                order.id().toString(),
                order.customerId(),
                order.status().name(),
                order.totalAmount(),
                order.placedAt());
    }
}
