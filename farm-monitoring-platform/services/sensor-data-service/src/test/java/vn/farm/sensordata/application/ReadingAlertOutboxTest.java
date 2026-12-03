package vn.farm.sensordata.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import vn.farm.sensordata.domain.*;
import vn.farm.sensordata.persistence.SensorReadingRepository;
import java.time.LocalDateTime;
import java.util.UUID;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;

class ReadingAlertOutboxTest {
    @ParameterizedTest
    @CsvSource({"AIR_TEMP,°C,PHYSICAL", "AIR_HUMIDITY,%,PHYSICAL", "LIGHT,lux,PHYSICAL",
            "SOIL_MOISTURE,ADC_COUNT,ADC_RAW", "WATER_LEVEL,ADC_COUNT,ADC_RAW"})
    void queuesAllFiveSensorsWithScopeAndMeasurementMetadata(String code, String unit, ReadingValueKind kind) throws Exception {
        var repository = mock(SensorReadingRepository.class);
        var jdbc = mock(JdbcTemplate.class);
        var reading = new SensorReading();
        ReflectionTestUtils.setField(reading, "id", 123L);
        reading.setNodeId(UUID.randomUUID().toString());
        reading.setSensorType(code);
        reading.setSensorValue(30d);
        reading.setUnit(unit);
        reading.setValueKind(kind);
        reading.setAdcResolutionBits(kind == ReadingValueKind.ADC_RAW ? 12 : null);
        reading.setMeasuredAt(LocalDateTime.now());
        var context = new ReadingContext(UUID.randomUUID(), null, UUID.randomUUID(), UUID.randomUUID());
        reading.setContext(context);
        when(repository.saveAndFlush(reading)).thenReturn(reading);
        var mapper = new ObjectMapper().findAndRegisterModules();
        new ReadingAlertOutbox(repository, jdbc, mapper, mock(RabbitTemplate.class)).save(reading, true);
        var payload = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(jdbc).update(eq("INSERT INTO dbo.reading_alert_outbox (reading_id, event_json) VALUES (?, ?)"),
                eq(123L), payload.capture());
        var json = mapper.readTree(payload.getValue()).get("payload");
        assertEquals(code, json.get("sensorCode").asText());
        assertEquals(context.farmId().toString(), json.get("farmId").asText());
        assertEquals(context.missionId().toString(), json.get("missionId").asText());
        assertEquals(kind.name(), json.get("valueKind").asText());
        if (kind == ReadingValueKind.ADC_RAW) assertEquals(12, json.get("adcResolutionBits").asInt());
    }
}
