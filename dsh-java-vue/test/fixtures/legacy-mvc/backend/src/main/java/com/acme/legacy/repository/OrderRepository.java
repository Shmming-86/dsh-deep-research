package com.acme.legacy.repository;

import com.acme.legacy.entity.OrderEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface OrderRepository extends JpaRepository<OrderEntity, Long> {

    List<OrderEntity> findByStatus(String status);

    @Query("SELECT o FROM OrderEntity o WHERE o.customerId = :customerId AND o.status = :status")
    List<OrderEntity> findByCustomerAndStatus(@Param("customerId") Long customerId,
                                              @Param("status") String status);

    @Query(value = "SELECT * FROM orders WHERE customer_name LIKE %:keyword%", nativeQuery = true)
    List<OrderEntity> searchByCustomerName(@Param("keyword") String keyword);

    @Query("SELECT o FROM OrderEntity o ORDER BY o.amount DESC")
    List<OrderEntity> findTopByAmount();
}
