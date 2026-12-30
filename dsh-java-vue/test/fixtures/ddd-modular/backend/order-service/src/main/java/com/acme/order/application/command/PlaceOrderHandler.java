package com.acme.order.application.command;

import com.acme.order.domain.model.Order;
import com.acme.order.domain.repository.OrderRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * One use case, one transaction boundary. Orchestration only: the aggregate creates itself and
 * the port persists it.
 */
@Service
public class PlaceOrderHandler {

    private final OrderRepository orderRepository;

    public PlaceOrderHandler(OrderRepository orderRepository) {
        this.orderRepository = orderRepository;
    }

    @Transactional
    public Order handle(PlaceOrderCommand command) {
        Order order = Order.place(command.customerId(), command.totalAmount(), Instant.now());
        return orderRepository.save(order);
    }
}
