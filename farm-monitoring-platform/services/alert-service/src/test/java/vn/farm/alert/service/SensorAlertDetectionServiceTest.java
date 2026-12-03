package vn.farm.alert.service;

import org.junit.jupiter.api.Test;
import vn.farm.alert.config.SensorAlertProperties;
import vn.farm.alert.dto.event.ReadingsSyncedPayload;
import vn.farm.alert.entity.AlertSeverity;
import vn.farm.alert.entity.SensorThreshold;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static vn.farm.alert.service.SensorAlertDetectionService.DetectionResult.Status.ALERT;
import static vn.farm.alert.service.SensorAlertDetectionService.DetectionResult.Status.NORMAL;

class SensorAlertDetectionServiceTest {

    private final UUID farmId = UUID.randomUUID();
    private final SensorThresholdService thresholds = mock(SensorThresholdService.class);
    private final SensorAlertDetectionService detection =
            new SensorAlertDetectionService(new SensorAlertProperties(), thresholds);

    @Test
    void farmThresholdOverridesGlobalAndIncludesBothBoundaries() {
        configure(null, 10, 40, AlertSeverity.MEDIUM);
        configure(farmId, 18, 35, AlertSeverity.HIGH);

        assertThat(detection.detect(reading(farmId, 18)).status()).isEqualTo(NORMAL);
        assertThat(detection.detect(reading(farmId, 35)).status()).isEqualTo(NORMAL);
        assertThat(detection.detect(reading(farmId, 39)).severity()).isEqualTo(AlertSeverity.HIGH);
        assertThat(detection.detect(reading(farmId, 15)).message()).contains("below minimum");
        assertThat(detection.detect(reading(UUID.randomUUID(), 39)).status()).isEqualTo(NORMAL);
        assertThat(detection.detect(reading(null, 41)).status()).isEqualTo(ALERT);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({
        "AIR_TEMP,26.4,20,21,°C", "AIR_HUMIDITY,75.5,35,40,%", "LIGHT,4000,5000,30000,lux",
        "SOIL_MOISTURE,90,30,80,%", "WATER_LEVEL,4,1,3,cm"
    })
    void detectsEveryPhysicalSensorUsingItsFarmThreshold(String code, double value, double min, double max, String unit) {
        when(thresholds.findById(SensorThreshold.key(farmId, code))).thenReturn(Optional.of(
                new SensorThresholdService.ThresholdValues(min, max, AlertSeverity.MEDIUM)));
        var result = detection.detect(new ReadingsSyncedPayload(UUID.randomUUID(), UUID.randomUUID(), null,
                null, null, UUID.randomUUID(), value, Instant.now(), farmId, code, unit, "PHYSICAL", null));
        assertThat(result.status()).isEqualTo(ALERT);
        assertThat(result.sensorCode()).isEqualTo(code);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"SOIL_MOISTURE", "WATER_LEVEL"})
    void rawCountsUseOnlyExplicitAdcThresholds(String code) {
        when(thresholds.findById(SensorThreshold.key(farmId, code))).thenReturn(Optional.of(
                new SensorThresholdService.ThresholdValues(1, 3, AlertSeverity.HIGH)));
        var reading = new ReadingsSyncedPayload(UUID.randomUUID(), UUID.randomUUID(), null, null, null,
                UUID.randomUUID(), 1021d, Instant.now(), farmId, code, "ADC_COUNT", "ADC_RAW", 12);
        assertThat(detection.detect(reading).status()).isEqualTo(
                SensorAlertDetectionService.DetectionResult.Status.UNCONFIGURED);
        when(thresholds.findById(SensorThreshold.key(farmId, code + "_ADC"))).thenReturn(Optional.of(
                new SensorThresholdService.ThresholdValues(0, 1000, AlertSeverity.HIGH)));
        assertThat(detection.detect(reading).status()).isEqualTo(ALERT);
        assertThat(detection.detect(reading).sensorCode()).isEqualTo(code + "_ADC");
    }

    private void configure(UUID farm, double min, double max, AlertSeverity severity) {
        String id = SensorThreshold.key(farm, "AIR_TEMP");
        var threshold = new SensorThresholdService.ThresholdValues(min, max, severity);

        when(thresholds.findById(id)).thenReturn(Optional.of(threshold));
    }

    private ReadingsSyncedPayload reading(UUID farm, double value) {
        return new ReadingsSyncedPayload(
                UUID.randomUUID(), UUID.randomUUID(), null, null, null, null,
                value, Instant.parse("2026-11-28T00:00:00Z"), farm, "AIR_TEMP", "°C"
        );
    }
}
