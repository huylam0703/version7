package vn.farm.alert.repository;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.repository.query.Param;

import vn.farm.alert.entity.Alert;
import vn.farm.alert.entity.AlertStatus;
import vn.farm.alert.entity.AlertSeverity;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.Collection;

public interface AlertRepository
        extends JpaRepository<Alert, UUID>, JpaSpecificationExecutor<Alert> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Alert> findForUpdateById(UUID id);

    List<Alert> findByNodeId(UUID nodeId);

    List<Alert> findByStatus(AlertStatus status);

    List<Alert> findByNodeIdAndStatus(UUID nodeId, AlertStatus status);

    boolean existsByMissionIdAndAlertType(UUID missionId, String alertType);

    boolean existsByReadingId(UUID readingId);


    List<Alert> findTop50ByNotificationPendingTrueOrderByCreatedAtAsc();

    @Transactional
    @Modifying
    @Query("update Alert a set a.notificationPending = false where a.id = :id")
    void markNotificationPublished(UUID id);

    boolean existsByNodeIdAndSensorCodeAndAlertTypeAndStatusIn(
            UUID nodeId,
            String sensorCode,
            String alertType,
            Collection<AlertStatus> statuses
    );

    List<Alert> findByNodeIdAndSensorCodeAndAlertTypeAndStatusIn(
            UUID nodeId, String sensorCode, String alertType, Collection<AlertStatus> statuses);

    interface AlertSummaryCount {
        AlertStatus getStatus();
        AlertSeverity getSeverity();
        long getTotal();
    }

    @Query("""
        select a.status as status, a.severity as severity, count(a) as total
        from Alert a
        where (:farmId is null or a.farmId = :farmId)
        group by a.status, a.severity
        """)
    List<AlertSummaryCount> countByStatusAndSeverity(@Param("farmId") UUID farmId);
}
