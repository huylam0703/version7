package vn.farm.alert.controller;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import vn.farm.alert.entity.AlertSeverity;
import vn.farm.alert.entity.SensorThreshold;
import vn.farm.alert.repository.SensorThresholdRepository;
import vn.farm.alert.service.SensorThresholdService;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/thresholds")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class SensorThresholdController {
    private final SensorThresholdRepository thresholds;
    private final SensorThresholdService thresholdService;

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'OPERATOR')")
    public List<SensorThreshold> list() {
        return thresholds.findAll();
    }

    @PutMapping
    public SensorThreshold save(@Valid @RequestBody ThresholdRequest request) {
        if (!Double.isFinite(request.minValue()) || !Double.isFinite(request.maxValue())
                || request.minValue() > request.maxValue()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Threshold requires finite min <= max");
        }
        if (request.sensorCode().endsWith("_ADC") && (request.minValue() < 0
                || request.maxValue() > Integer.MAX_VALUE
                || request.minValue() != Math.rint(request.minValue())
                || request.maxValue() != Math.rint(request.maxValue()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "ADC thresholds require nonnegative integer counts");
        }

        return thresholdService.save(
                request.farmId(),
                request.sensorCode(),
                request.minValue(),
                request.maxValue(),
                request.severity()
        );
    }

    public record ThresholdRequest(
            UUID farmId,
            @NotNull @Pattern(regexp = "AIR_TEMP|AIR_HUMIDITY|SOIL_MOISTURE|LIGHT|PH|WATER_LEVEL|SOIL_MOISTURE_ADC|WATER_LEVEL_ADC")
            String sensorCode,
            @NotNull Double minValue,
            @NotNull Double maxValue,
            @NotNull AlertSeverity severity
    ) {}
}
