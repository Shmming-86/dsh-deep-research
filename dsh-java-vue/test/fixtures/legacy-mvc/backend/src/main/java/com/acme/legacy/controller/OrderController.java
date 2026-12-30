package com.acme.legacy.controller;

import com.acme.legacy.entity.OrderEntity;
import com.acme.legacy.repository.OrderRepository;
import com.acme.legacy.service.OrderService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Collections;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/orders")
@CrossOrigin("*")
public class OrderController {

    private static final Logger log = LoggerFactory.getLogger(OrderController.class);

    @Autowired
    private OrderRepository orderRepository;

    @Autowired
    private OrderService orderService;

    @GetMapping
    public List<OrderEntity> list(@RequestParam(required = false) String status) {
        System.out.println("GET /api/orders status=" + status);
        if (status == null || status.trim().isEmpty()) {
            return orderRepository.findAll();
        }
        return orderRepository.findByStatus(status);
    }

    @GetMapping("/{id}")
    public OrderEntity get(@PathVariable Long id) {
        OrderEntity order = orderRepository.findById(id).orElse(null);
        if (order == null) {
            throw new RuntimeException("order not found: " + id);
        }
        return order;
    }

    // TODO: replace the entity with OrderDto once the mapper exists.
    @PostMapping
    public OrderEntity create(@RequestBody OrderEntity order) {
        if (order.getAmount() == null || order.getAmount().doubleValue() <= 0) {
            throw new IllegalArgumentException("amount must be positive");
        }
        order.setStatus("NEW");
        System.out.println("creating order " + order.getOrderNo());
        return orderRepository.save(order);
    }

    @PutMapping("/{id}/status")
    public OrderEntity updateStatus(@PathVariable Long id, @RequestParam String status) {
        OrderEntity order = orderRepository.findById(id).orElse(null);
        if (order == null) {
            return null;
        }
        order.setStatus(status);
        log.info("status changed {} -> {}", id, status);
        return orderRepository.save(order);
    }

    @GetMapping("/reports/customer/{customerId}")
    public Map<String, Object> customerReport(@PathVariable Long customerId) {
        return orderService.buildCustomerReport(customerId);
    }

    @RequestMapping("/{id}/history")
    public List<Map<String, Object>> history(@PathVariable Long id) {
        return orderService.buildOrderSummaries(Collections.singletonList(id));
    }

    @DeleteMapping("/{id}")
    public void delete(@PathVariable Long id) {
        orderService.deleteWithAudit(id);
    }
}
