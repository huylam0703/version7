
package uav_gateway_simulator.dto.request;

import java.time.LocalDateTime;
import java.util.UUID;

public record SensorReadingRequest(
        String nodeId,
        String sensorType,
        Double sensorValue,
        LocalDateTime measuredAt,
        LocalDateTime collectedAt,
        Double latitude,
        Double longitude,
        String unit,
        String valueKind,
        Integer adcResolutionBits,
        UUID missionId,
        UUID executionId,
        UUID farmId
) {

    public SensorReadingRequest(String nodeId, String sensorType, Double sensorValue,
                                LocalDateTime measuredAt, LocalDateTime collectedAt,
                                Double latitude, Double longitude, String unit, String valueKind,
                                Integer adcResolutionBits, UUID missionId, UUID executionId) {
        this(nodeId, sensorType, sensorValue, measuredAt, collectedAt, latitude, longitude,
                unit, valueKind, adcResolutionBits, missionId, executionId, null);
    }

    public SensorReadingRequest withFarmId(UUID farmId) {
        return new SensorReadingRequest(nodeId, sensorType, sensorValue, measuredAt, collectedAt,
                latitude, longitude, unit, valueKind, adcResolutionBits, missionId, executionId, farmId);
    }

    // Legacy payloads/outbox entries have no context; never invent IDs for them.
    public SensorReadingRequest(String nodeId, String sensorType, Double sensorValue,
                                LocalDateTime measuredAt, LocalDateTime collectedAt,
                                Double latitude, Double longitude, String unit,
                                String valueKind, Integer adcResolutionBits) {
        this(nodeId, sensorType, sensorValue, measuredAt, collectedAt, latitude, longitude,
                unit, valueKind, adcResolutionBits, null, null);
    }

    // Backward compatibility for existing tests
    public SensorReadingRequest(
            String nodeId,
            String sensorType,
            Double sensorValue,
            LocalDateTime measuredAt,
            LocalDateTime collectedAt,
            Double latitude,
            Double longitude
    ) {
        this(
                nodeId,
                sensorType,
                sensorValue,
                measuredAt,
                collectedAt,
                latitude,
                longitude,
                null,
                null,
                null
        );
    }
}
