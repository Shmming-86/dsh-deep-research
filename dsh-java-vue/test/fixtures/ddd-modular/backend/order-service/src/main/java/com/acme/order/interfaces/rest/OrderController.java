package com.acme.order.interfaces.rest;

import com.acme.order.application.command.PlaceOrderCommand;
import com.acme.order.application.command.PlaceOrderHandler;
import com.acme.order.application.query.OrderQueryHandler;
import com.acme.order.domain.model.Order;
import com.acme.order.interfaces.rest.dto.OrderResponse;
import com.acme.order.interfaces.rest.dto.PlaceOrderRequest;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.util.List;
import java.util.UUID;

/**
 * Thin HTTP adapter: binding, validation, one handler call, response mapping. No business
 * rules, no repository access, no transaction annotation.
 */
@RestController
@RequestMapping("/api/orders")
public class OrderController {

    private final PlaceOrderHandler placeOrderHandler;
    private final OrderQueryHandler orderQueryHandler;
    private final OrderResponseMapper mapper;

    public OrderController(PlaceOrderHandler placeOrderHandler,
                           OrderQueryHandler orderQueryHandler,
                           OrderResponseMapper mapper) {
        this.placeOrderHandler = placeOrderHandler;
        this.orderQueryHandler = orderQueryHandler;
        this.mapper = mapper;
    }

    @PostMapping
    public ResponseEntity<OrderResponse> place(@Valid @RequestBody PlaceOrderRequest request) {
        Order order = placeOrderHandler.handle(
                new PlaceOrderCommand(request.customerId(), request.totalAmount()));
        return ResponseEntity
                .created(URI.create("/api/orders/" + order.id()))
                .body(mapper.toResponse(order));
    }

    @GetMapping("/{id}")
    public OrderResponse get(@PathVariable UUID id) {
        Order order = orderQueryHandler.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        org.springframework.http.HttpStatus.NOT_FOUND, "order " + id + " not found"));
        return mapper.toResponse(order);
    }

    @GetMapping
    public List<OrderResponse> list(@RequestParam(required = false) String customerId) {
        List<Order> orders = customerId == null || customerId.isBlank()
                ? orderQueryHandler.findAll()
                : orderQueryHandler.findByCustomer(customerId);
        return orders.stream().map(mapper::toResponse).toList();
    }
}
