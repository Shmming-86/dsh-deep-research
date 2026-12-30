package com.acme.order.domain.repository;

import com.acme.order.domain.model.Order;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Repository port owned by the domain. Infrastructure provides the implementation; application
 * handlers only ever see this interface, never Spring Data.
 */
public interface OrderRepository {

    Order save(Order order);

    Optional<Order> findById(UUID id);

    List<Order> findByCustomerId(String customerId);

    List<Order> findAll();

    long count();
}
