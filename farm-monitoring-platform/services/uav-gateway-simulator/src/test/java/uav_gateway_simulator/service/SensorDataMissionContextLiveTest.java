package uav_gateway_simulator.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import uav_gateway_simulator.client.SensorDataClient;
import uav_gateway_simulator.dto.request.SensorReadingRequest;
import uav_gateway_simulator.dto.response.WaypointResponse;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Opt-in: writes two NEW diagnostic readings, never updates historical data.
 * Uses synthetic sample/context IDs and real Sensor Data + JWT + persistence.
 * This is not a real ESP32/Mission execution end-to-end test. */
@EnabledIfEnvironmentVariable(named = "SENSOR_CONTEXT_LIVE_TEST", matches = "true")
class SensorDataMissionContextLiveTest {
    @TempDir
    Path directory;

    @Test
    void storesAndQueriesBothIdsThroughTheRealSensorDataService() {
        var json = new JsonMapper();
        var tokens = mock(TokenService.class);
        when(tokens.getAccessToken()).thenReturn(required("SENSOR_CONTEXT_WRITE_TOKEN"));
        var client = new SensorDataClient(RestClient.builder().requestInterceptor((request, body, execution) -> {
            // Only the measurement payload is logged; never log Authorization.
            System.out.println("LIVE_SENSOR_CONTEXT_PAYLOAD=" + new String(body, StandardCharsets.UTF_8));
            return execution.execute(request, body);
        }), tokens, required("SENSOR_CONTEXT_WRITE_URL"));
        var outbox = new SensorReadingOutbox(directory.toString(), json);
        var service = new SensorCollectionService(client, outbox);
        var node = UUID.randomUUID();
        var missionA = UUID.randomUUID();
        var executionA = UUID.randomUUID();
        var missionB = UUID.randomUUID();
        var executionB = UUID.randomUUID();
        var waypoint = new WaypointResponse(UUID.randomUUID(), 1, new BigDecimal("10.03"),
                new BigDecimal("105.78"), null, null, List.of(node));
        var mapper = new Esp32ReadingMapper();
        var a = mapper.map(missionA, executionA, node, json.readTree("{\"light\":100}"), waypoint).getFirst();
        var mappedB = mapper.map(missionB, executionB, node, json.readTree("{\"light\":101}"), waypoint).getFirst();
        // Backend deduplication is node/type/time, so use distinct timestamps for distinct samples.
        var b = new SensorReadingRequest(mappedB.nodeId(), mappedB.sensorType(), mappedB.sensorValue(),
                a.measuredAt().plusSeconds(1), a.collectedAt().plusSeconds(1), mappedB.latitude(),
                mappedB.longitude(), mappedB.unit(), mappedB.valueKind(), mappedB.adcResolutionBits(),
                mappedB.missionId(), mappedB.executionId());
        assertEquals(SensorCollectionService.Delivery.SYNCHRONIZED, service.collectAndSend(List.of(a)));
        assertEquals(SensorCollectionService.Delivery.SYNCHRONIZED, service.collectAndSend(List.of(b)));
        var reader = RestClient.builder().baseUrl(required("SENSOR_CONTEXT_READ_URL"))
                .defaultHeader("Authorization", "Bearer " + required("SENSOR_CONTEXT_READ_TOKEN")).build();
        assertScope(reader, json, missionA, executionA, node, 100);
        assertScope(reader, json, missionB, executionB, node, 101);
        var wrong = query(reader, json, missionA, executionB);
        assertEquals(0, wrong.get("total").asInt());
        System.out.println("LIVE_SENSOR_CONTEXT_RESULT: missionA=" + missionA + ", executionA=" + executionA
                + ", missionB=" + missionB + ", executionB=" + executionB + ", node=" + node
                + ", totals=1/1, crossedExecutionTotal=0");
    }

    private void assertScope(RestClient reader, JsonMapper json, UUID mission, UUID execution, UUID node, double value) {
        var page = query(reader, json, mission, execution);
        assertEquals(1, page.get("total").asInt());
        var reading = page.get("items").get(0);
        assertEquals(mission.toString(), reading.get("missionId").asString());
        assertEquals(execution.toString(), reading.get("executionId").asString());
        assertEquals(node.toString(), reading.get("nodeId").asString());
        assertEquals(value, reading.get("sensorValue").asDouble());
        assertEquals("VALID", reading.get("validationStatus").asString());
    }

    private JsonNode query(RestClient reader, JsonMapper json, UUID mission, UUID execution) {
        var body = reader.get().uri(uri -> uri.path("/api/v1/readings")
                .queryParam("missionId", mission).queryParam("executionId", execution)
                .queryParam("page", 1).queryParam("pageSize", 20).build())
                .retrieve().body(String.class);
        return json.readTree(body);
    }

    private static String required(String key) {
        var value = System.getenv(key);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing live test configuration: " + key);
        return value;
    }
}
