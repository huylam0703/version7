package vn.farm.alert.repository;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import vn.farm.alert.entity.Alert;
import vn.farm.alert.entity.AlertStatus;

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

    boolean existsByNodeIdAndSensorCodeAndAlertTypeAndStatusIn(
            UUID nodeId,
            String sensorCode,
            String alertType,
            Collection<AlertStatus> statuses
    );
}