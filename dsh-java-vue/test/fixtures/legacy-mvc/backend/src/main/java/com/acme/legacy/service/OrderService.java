package com.acme.legacy.service;

import com.acme.legacy.entity.OrderEntity;
import com.acme.legacy.repository.OrderRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class OrderService {

    private static final Logger log = LoggerFactory.getLogger(OrderService.class);

    @Autowired
    private OrderRepository orderRepository;

    @PersistenceContext
    private EntityManager entityManager;

    public List<OrderEntity> findAllOrders() {
        return orderRepository.findAll();
    }

    public Map<String, Object> buildCustomerReport(Long customerId) {
        Map<String, Object> report = new HashMap<>();
        List<OrderEntity> orders = orderRepository.findByCustomerAndStatus(customerId, "PAID");
        BigDecimal total = BigDecimal.ZERO;
        int count = 0;
        for (OrderEntity order : orders) {
            if (order.getAmount() == null) {
                continue;
            }
            total = total.add(order.getAmount());
            count++;
        }
        if (count > 0) {
            report.put("average", total.divide(BigDecimal.valueOf(count), 2, RoundingMode.HALF_UP));
        } else {
            report.put("average", BigDecimal.ZERO);
        }
        report.put("total", total);
        report.put("count", count);
        System.out.println("report for customer " + customerId + " -> " + report);
        return report;
    }

    /**
     * Loads one order per id: this is the N+1 query the listing page triggers on every page.
     */
    public List<Map<String, Object>> buildOrderSummaries(List<Long> orderIds) {
        List<Map<String, Object>> summaries = new ArrayList<>();
        for (Long orderId : orderIds) {
            OrderEntity order = orderRepository.findById(orderId).orElse(null);
            if (order == null) {
                continue;
            }
            Map<String, Object> row = new HashMap<>();
            row.put("id", order.getId());
            row.put("orderNo", order.getOrderNo());
            row.put("customerName", order.getCustomerName());
            row.put("amount", order.getAmount());
            row.put("status", order.getStatus());
            summaries.add(row);
        }
        return summaries;
    }

    public List<?> searchOrders(String keyword, String status) {
        StringBuilder sql = new StringBuilder("SELECT * FROM orders WHERE 1=1");
        if (keyword != null && !keyword.isEmpty()) {
            sql.append(" AND customer_name LIKE '%").append(keyword).append("%'");
        }
        if (status != null && !status.isEmpty()) {
            sql.append(" AND status = '").append(status).append("'");
        }
        sql.append(" ORDER BY created_at DESC");
        System.out.println("search sql: " + sql);
        Query query = entityManager.createNativeQuery(sql.toString(), OrderEntity.class);
        return query.getResultList();
    }

    public String exportCsv(List<Long> orderIds) {
        StringBuilder csv = new StringBuilder("id,orderNo,customerName,amount,status\n");
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss");
        try {
            for (Long orderId : orderIds) {
                OrderEntity order = orderRepository.findById(orderId).orElse(null);
                if (order == null) {
                    continue;
                }
                csv.append(order.getId()).append(',')
                        .append(order.getOrderNo()).append(',')
                        .append(order.getCustomerName()).append(',')
                        .append(order.getAmount()).append(',')
                        .append(order.getStatus()).append('\n');
            }
            Date now = new Date();
            csv.append("# exported at ").append(format.format(now)).append('\n');
        } catch (Exception e) {
            log.error("export failed", e);
        }
        return csv.toString();
    }

    public void deleteWithAudit(Long orderId) {
        try {
            orderRepository.deleteById(orderId);
            log.info("order {} deleted", orderId);
        } catch (Exception e) {
            log.error("delete failed for " + orderId, e);
        }
    }

    public void refreshStatuses() {
        List<OrderEntity> orders = orderRepository.findAll();
        for (OrderEntity order : orders) {
            try {
                if ("NEW".equals(order.getStatus())) {
                    order.setStatus("REVIEWING");
                    orderRepository.save(order);
                }
            } catch (Exception e) {
                log.warn("could not refresh order {}", order.getId());
            }
        }
        System.out.println("status refresh finished");
    }

    public BigDecimal calculateDiscount(OrderEntity order) {
        if (order == null || order.getAmount() == null) {
            return BigDecimal.ZERO;
        }
        BigDecimal amount = order.getAmount();
        if (amount.compareTo(new BigDecimal("1000")) >= 0) {
            return amount.multiply(new BigDecimal("0.10"));
        } else if (amount.compareTo(new BigDecimal("500")) >= 0) {
            return amount.multiply(new BigDecimal("0.05"));
        }
        return BigDecimal.ZERO;
    }

    public List<OrderEntity> findByStatuses(String... statuses) {
        if (statuses == null || statuses.length == 0) {
            return Collections.emptyList();
        }
        List<OrderEntity> result = new ArrayList<>();
        for (String status : statuses) {
            result.addAll(orderRepository.findByStatus(status));
        }
        return result;
    }
}
