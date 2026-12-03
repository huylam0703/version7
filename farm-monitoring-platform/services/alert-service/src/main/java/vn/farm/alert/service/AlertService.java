package vn.farm.alert.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.criteria.Predicate;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import vn.farm.alert.dto.event.AlertCreatedPayload;
import vn.farm.alert.dto.request.CreateAlertRequest;
import vn.farm.alert.dto.response.AlertResponse;
import vn.farm.alert.entity.Alert;
import vn.farm.alert.entity.AlertSeverity;
import vn.farm.alert.entity.AlertStatus;
import vn.farm.alert.entity.ProcessedSensorAlertReading;
import vn.farm.alert.mapper.AlertMapper;
import vn.farm.alert.outbox.AlertOutboxService;
import vn.farm.alert.repository.AlertRepository;
import vn.farm.alert.validation.AlertValidator;
import vn.farm.core.BusinessException;
import vn.farm.alert.dto.response.AlertSummaryResponse;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.Collection;
import java.util.EnumMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class AlertService {

    private final AlertRepository alertRepository;
    private final AlertMapper alertMapper;
    private final AlertValidator alertValidator;
    private final AlertOutboxService alertOutboxService;

    @PersistenceContext
    private EntityManager entityManager;

    @Value("${farm.alert.reminder-seconds:1800}")
    private long reminderSeconds;

    @Value("${farm.alert.notify-each-reading:true}")
    private boolean notifyEachReading;

    @Transactional(isolation = Isolation.SERIALIZABLE)
    public AlertResponse createAlert(CreateAlertRequest request) {
        return createAlert(request, null, null);
    }

    @Transactional(isolation = Isolation.SERIALIZABLE)
    public AlertResponse createMissionAlert(CreateAlertRequest request, UUID farmId) {
        return createAlert(request, null, farmId);
    }

    @Transactional(isolation = Isolation.SERIALIZABLE)
    public Optional<AlertResponse> createSensorAlert(
            CreateAlertRequest request, String sensorCode, UUID farmId) {

        UUID readingId = request.getReadingId();

        if (alertRepository.existsByReadingId(readingId)
                || entityManager.find(ProcessedSensorAlertReading.class, readingId) != null) {
            return Optional.empty();
        }

        // Each distinct measurement gets its own alert/outbox event, even when an
        // earlier alert on this node is still open or belongs to another mission.
        if (notifyEachReading) return Optional.of(createAlert(request, sensorCode, farmId));

        var activeAlerts = alertRepository.findByNodeIdAndSensorCodeAndAlertTypeAndStatusIn(
                request.getNodeId(),
                sensorCode,
                request.getAlertType(),
                List.of(AlertStatus.NEW, AlertStatus.ACKNOWLEDGED)).stream()
                .filter(alert -> java.util.Objects.equals(alert.getFarmId(), farmId)).toList();
        if (!activeAlerts.isEmpty()) {
            entityManager.persist(new ProcessedSensorAlertReading(readingId));
            var active = activeAlerts.getFirst();
            Instant measuredAt = request.getTriggeredAt();
            // Delayed/replayed measurements must not escalate or remind a newer incident.
            if (measuredAt != null && active.getLastMeasuredAt() != null
                    && !measuredAt.isAfter(active.getLastMeasuredAt())) return Optional.empty();
            Instant now = Instant.now();
            Instant lastNotified = active.getLastNotifiedAt() == null ? active.getCreatedAt() : active.getLastNotifiedAt();
            boolean escalation = request.getSeverity().ordinal() > active.getSeverity().ordinal();
            boolean reminder = reminderSeconds > 0 && lastNotified != null
                    && now.isAfter(lastNotified.plusSeconds(Math.max(60, reminderSeconds)));
            active.setLastMeasuredAt(measuredAt);
            if (escalation || reminder) {
                active.setSeverity(request.getSeverity());
                active.setMessage(request.getMessage());
                active.setLastNotifiedAt(now);
                alertOutboxService.saveAlertCreated(new AlertCreatedPayload(active.getId(), active.getAlertType(),
                        active.getSeverity().name(), active.getMessage(), null, readingId, active.getNodeId(),
                        request.getZoneId(), active.getMissionId(), request.getTriggerValue(), measuredAt, active.getFarmId()));
            }
            return Optional.empty();
        }

        return Optional.of(createAlert(request, sensorCode, farmId));
    }

    private AlertResponse createAlert(
            CreateAlertRequest request, String sensorCode, UUID farmId) {
        alertValidator.validateCreate(
                request.getNodeId(),
                request.getMissionId(),
                request.getAlertType(),
                request.getSeverity(),
                request.getMessage()
        );

        if (request.getReadingId() != null
                && alertRepository.existsByReadingId(request.getReadingId())) {
            log.info("Skipping duplicate sensor alert: readingId={}", request.getReadingId());

            throw BusinessException.invalid(
                    "DUPLICATE_SENSOR_ALERT",
                    "Bản ghi cảm biến này đã tạo cảnh báo"
            );
        }

        if (request.getReadingId() == null
                && request.getMissionId() != null
                && alertRepository.existsByMissionIdAndAlertType(
                request.getMissionId(), request.getAlertType())) {
            throw BusinessException.invalid(
                    "DUPLICATE_MISSION_ALERT",
                    "Mission đã có cảnh báo này"
            );
        }

        Alert alert = alertMapper.toAlert(request);
        alert.setStatus(AlertStatus.NEW);
        alert.setCreatedAt(Instant.now());
        alert.setLastNotifiedAt(Instant.now());
        alert.setLastMeasuredAt(request.getTriggeredAt());

        // Task 8: Lưu ID bản ghi cảm biến tạo ra Alert
        // Alert thủ công vẫn có readingId = null
        alert.setSensorCode(sensorCode);
        alert.setReadingId(request.getReadingId());
        alert.setFarmId(farmId);

        Alert savedAlert = alertRepository.save(alert);

        AlertCreatedPayload payload = new AlertCreatedPayload(
                savedAlert.getId(),
                savedAlert.getAlertType(),
                savedAlert.getSeverity().name(),
                savedAlert.getMessage(),
                null,
                savedAlert.getReadingId(),
                savedAlert.getNodeId(),
                request.getZoneId(),
                savedAlert.getMissionId(),
                request.getTriggerValue(),
                request.getTriggeredAt() == null ? Instant.now() : request.getTriggeredAt(),
                savedAlert.getFarmId()
        );

        alertOutboxService.saveAlertCreated(payload);

        return alertMapper.toAlertResponse(savedAlert);
    }

    @Transactional(readOnly = true)
    public AlertSummaryResponse summarize(UUID farmId) {
        var byStatus = new EnumMap<AlertStatus, Long>(AlertStatus.class);
        var bySeverity = new EnumMap<AlertSeverity, Long>(AlertSeverity.class);

        for (AlertStatus status : AlertStatus.values()) {
            byStatus.put(status, 0L);
        }
        for (AlertSeverity severity : AlertSeverity.values()) {
            bySeverity.put(severity, 0L);
        }

        long total = 0;
        for (var row : alertRepository.countByStatusAndSeverity(farmId)) {
            byStatus.merge(row.getStatus(), row.getTotal(), Long::sum);
            bySeverity.merge(row.getSeverity(), row.getTotal(), Long::sum);
            total += row.getTotal();
        }

        return new AlertSummaryResponse(total, byStatus, bySeverity);
    }

    @Transactional(readOnly = true)
    public List<AlertResponse> getAllAlerts(
            UUID nodeId,
            UUID missionId,
            AlertStatus status,
            AlertSeverity severity,
            String alertType,
            UUID farmId) {

        Sort sort = Sort.by(
                Sort.Order.desc("createdAt"),
                Sort.Order.desc("id")
        );

        return alertRepository.findAll((root, query, criteria) -> {
                    List<Predicate> filters = new ArrayList<>();

                    if (farmId != null) {
                        filters.add(criteria.equal(root.get("farmId"), farmId));
                    }

                    if (nodeId != null) {
                        filters.add(criteria.equal(root.get("nodeId"), nodeId));
                    }
                    if (missionId != null) {
                        filters.add(criteria.equal(root.get("missionId"), missionId));
                    }
                    if (status != null) {
                        filters.add(criteria.equal(root.get("status"), status));
                    }
                    if (severity != null) {
                        filters.add(criteria.equal(root.get("severity"), severity));
                    }
                    if (alertType != null) {
                        filters.add(criteria.equal(root.get("alertType"), alertType));
                    }

                    return criteria.and(filters.toArray(Predicate[]::new));
                }, sort)
                .stream()
                .map(alertMapper::toAlertResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public AlertResponse getAlertById(UUID id) {
        return alertMapper.toAlertResponse(findAlertById(id, false));
    }

    @Transactional(readOnly = true)
    public List<AlertResponse> getAlertsByNodeId(UUID nodeId) {
        return alertRepository.findByNodeId(nodeId)
                .stream()
                .map(alertMapper::toAlertResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<AlertResponse> getAlertsByStatus(AlertStatus status) {
        return alertRepository.findByStatus(status)
                .stream()
                .map(alertMapper::toAlertResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<AlertResponse> getAlertsByNodeIdAndStatus(UUID nodeId, AlertStatus status) {
        return alertRepository.findByNodeIdAndStatus(nodeId, status)
                .stream()
                .map(alertMapper::toAlertResponse)
                .toList();
    }

    @Transactional
    public AlertResponse updateStatus(UUID id, AlertStatus newStatus) {
        Alert alert = findAlertById(id, true);

        if (newStatus == null) {
            throw BusinessException.invalid(
                    "INVALID_ALERT_STATUS",
                    "Trạng thái Alert không được null"
            );
        }

        if (newStatus == AlertStatus.ACKNOWLEDGED) {
            alertValidator.validateAcknowledge(alert);
        } else if (newStatus == AlertStatus.RESOLVED) {
            alertValidator.validateResolve(alert);
        } else {
            throw BusinessException.invalid(
                    "INVALID_STATUS_TRANSITION",
                    "Không thể chuyển Alert sang trạng thái: " + newStatus
            );
        }

        alert.setStatus(newStatus);

        Alert savedAlert = alertRepository.save(alert);
        return alertMapper.toAlertResponse(savedAlert);
    }

    @Transactional
    public AlertResponse acknowledgeAlert(UUID id) {
        return updateStatus(id, AlertStatus.ACKNOWLEDGED);
    }

    @Transactional
    public AlertResponse resolveAlert(UUID id) {
        return updateStatus(id, AlertStatus.RESOLVED);
    }

    private Alert findAlertById(UUID id, boolean forUpdate) {
        if (id == null) {
            throw BusinessException.invalid(
                    "INVALID_ALERT_ID",
                    "Alert ID không được null"
            );
        }

        Optional<Alert> alert = forUpdate
                ? alertRepository.findForUpdateById(id)
                : alertRepository.findById(id);

        return alert.orElseThrow(() -> BusinessException.notFound(
                "ALERT_NOT_FOUND",
                "Không tìm thấy Alert với ID: " + id
        ));
    }
}
