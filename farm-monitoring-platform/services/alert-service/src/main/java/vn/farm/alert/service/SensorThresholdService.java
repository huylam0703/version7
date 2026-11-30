package vn.farm.alert.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import vn.farm.alert.entity.AlertSeverity;
import vn.farm.alert.entity.SensorThreshold;
import vn.farm.alert.repository.SensorThresholdRepository;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class SensorThresholdService {

    private static final String KEY_PREFIX = "alert:threshold:";
    private static final Duration TTL = Duration.ofMinutes(5);

    private final SensorThresholdRepository thresholds;
    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;

    public Optional<ThresholdValues> findById(String id) {
        String cacheKey = KEY_PREFIX + id;

        try {
            String cached = redis.opsForValue().get(cacheKey);
            if (cached != null) {
                log.debug("Threshold cache hit for {}", id);
                return Optional.of(objectMapper.readValue(cached, ThresholdValues.class));
            }
        } catch (DataAccessException | JsonProcessingException ex) {
            log.warn("Could not read threshold cache for {}: {}", id, ex.getMessage());
        }

        var threshold = thresholds.findById(id)
                .map(rule -> new ThresholdValues(
                        rule.getMinValue(), rule.getMaxValue(), rule.getSeverity()));

        threshold.ifPresent(values -> {
            try {
                redis.opsForValue().set(
                        cacheKey, objectMapper.writeValueAsString(values), TTL);
            } catch (DataAccessException | JsonProcessingException ex) {
                log.warn("Could not write threshold cache for {}: {}", id, ex.getMessage());
            }
        });
        return threshold;
    }

    @Transactional
    public SensorThreshold save(UUID farmId, String sensorCode,
                                double minValue, double maxValue, AlertSeverity severity) {
        SensorThreshold saved = thresholds.save(
                new SensorThreshold(farmId, sensorCode, minValue, maxValue, severity));
        String cacheKey = KEY_PREFIX + saved.getId();

        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                try {
                    redis.delete(cacheKey);
                } catch (DataAccessException ex) {
                    log.warn("Could not evict threshold cache for {}: {}",
                            saved.getId(), ex.getMessage());
                }
            }
        });
        return saved;
    }

    public record ThresholdValues(double minValue, double maxValue, AlertSeverity severity) {}
}