package com.acme.order.infrastructure.persistence;

import com.acme.order.domain.model.Order;
import com.acme.order.domain.repository.OrderRepository;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Adapter that implements the domain port with JPA. Nothing outside this package imports
 * {@link OrderJpaEntity}.
 */
@Repository
public class JpaOrderRepository implements OrderRepository {

    private final EntityManager entityManager;

    public JpaOrderRepository(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    @Override
    public Order save(Order order) {
        OrderJpaEntity entity = OrderJpaEntity.fromDomain(order);
        if (entityManager.find(OrderJpaEntity.class, order.id()) == null) {
            entityManager.persist(entity);
        } else {
            entityManager.merge(entity);
        }
        return order;
    }

    @Override
    public Optional<Order> findById(UUID id) {
        return Optional.ofNullable(entityManager.find(OrderJpaEntity.class, id))
                .map(OrderJpaEntity::toDomain);
    }

    @Override
    public List<Order> findByCustomerId(String customerId) {
        return entityManager.createQuery(
                        "select o from OrderJpaEntity o where o.customerId = :customerId order by o.placedAt desc",
                        OrderJpaEntity.class)
                .setParameter("customerId", customerId)
                .getResultList()
                .stream()
                .map(OrderJpaEntity::toDomain)
                .toList();
    }

    @Override
    public List<Order> findAll() {
        return entityManager.createQuery(
                        "select o from OrderJpaEntity o order by o.placedAt desc",
                        OrderJpaEntity.class)
                .getResultList()
                .stream()
                .map(OrderJpaEntity::toDomain)
                .toList();
    }

    @Override
    public long count() {
        return entityManager.createQuery("select count(o) from OrderJpaEntity o", Long.class)
                .getSingleResult();
    }
}
