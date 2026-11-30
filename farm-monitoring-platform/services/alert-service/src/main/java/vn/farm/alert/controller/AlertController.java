package vn.farm.alert.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import vn.farm.alert.dto.request.CreateAlertRequest;
import vn.farm.alert.dto.response.AlertResponse;
import vn.farm.alert.entity.AlertSeverity;
import vn.farm.alert.entity.AlertStatus;
import vn.farm.alert.service.AlertService;
import vn.farm.core.api.ApiResponse;
import vn.farm.alert.dto.response.AlertSummaryResponse;

import io.swagger.v3.oas.annotations.Operation;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/alerts")
@RequiredArgsConstructor
public class AlertController {

    private final AlertService alertService;

    @PreAuthorize("@alertAccess.canManage()")
    @PostMapping
    public ResponseEntity<ApiResponse<AlertResponse>> createAlert(
            @Valid @RequestBody CreateAlertRequest request) {

        AlertResponse result = alertService.createAlert(request);

        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.<AlertResponse>builder()
                        .message("Alert created successfully")
                        .result(result)
                        .build());
    }

    @PreAuthorize("@alertAccess.canView()")
    @Operation(
            summary = "List alerts",
            description = "Combines the supplied filters and returns alerts ordered by createdAt, newest first."
    )
    @GetMapping
    public ApiResponse<List<AlertResponse>> getAllAlerts(
            @RequestParam(required = false) UUID nodeId,
            @RequestParam(required = false) UUID missionId,
            @RequestParam(required = false) AlertStatus status,
            @RequestParam(required = false) AlertSeverity severity,
            @RequestParam(required = false) String alertType,
        @RequestParam(name = "farmId", required = false) UUID farmId){

        return ApiResponse.<List<AlertResponse>>builder()
                .message("Get alerts successfully")
                .result(alertService.getAllAlerts(nodeId, missionId, status, severity, alertType, farmId))
                .build();
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'OPERATOR')")
    @Operation(
            summary = "Summarize alerts",
            description = "Counts alerts by status and severity. Omit farmId to count alerts across all farms."
    )
    @GetMapping("/summary")
    public ApiResponse<AlertSummaryResponse> getAlertSummary(
            @RequestParam(name = "farmId", required = false) UUID farmId) {
        return ApiResponse.<AlertSummaryResponse>builder()
                .message("Get alert summary successfully")
                .result(alertService.summarize(farmId))
                .build();
    }

    @PreAuthorize("@alertAccess.canView()")
    @GetMapping("/{id}")
    public ApiResponse<AlertResponse> getAlertById(@PathVariable UUID id) {

        return ApiResponse.<AlertResponse>builder()
                .message("Get alert successfully")
                .result(alertService.getAlertById(id))
                .build();
    }

    @PreAuthorize("@alertAccess.canView()")
    @GetMapping("/node/{nodeId}")
    public ApiResponse<List<AlertResponse>> getAlertsByNodeId(@PathVariable UUID nodeId) {

        return ApiResponse.<List<AlertResponse>>builder()
                .message("Get node alerts successfully")
                .result(alertService.getAlertsByNodeId(nodeId))
                .build();
    }

    @PreAuthorize("@alertAccess.canView()")
    @GetMapping("/status/{status}")
    public ApiResponse<List<AlertResponse>> getAlertsByStatus(@PathVariable AlertStatus status) {

        return ApiResponse.<List<AlertResponse>>builder()
                .message("Get alerts by status successfully")
                .result(alertService.getAlertsByStatus(status))
                .build();
    }

    // Lọc Alert theo Node ID và trạng thái
    @PreAuthorize("@alertAccess.canView()")
    @GetMapping("/node/{nodeId}/status/{status}")
    public ApiResponse<List<AlertResponse>> getAlertsByNodeIdAndStatus(
            @PathVariable UUID nodeId,
            @PathVariable AlertStatus status) {

        return ApiResponse.<List<AlertResponse>>builder()
                .message("Get alerts by node and status successfully")
                .result(alertService.getAlertsByNodeIdAndStatus(nodeId, status))
                .build();
    }

    @PreAuthorize("@alertAccess.canManage()")
    @PatchMapping("/{id}/acknowledge")
    public ApiResponse<AlertResponse> acknowledgeAlert(@PathVariable UUID id) {

        return ApiResponse.<AlertResponse>builder()
                .message("Alert acknowledged successfully")
                .result(alertService.acknowledgeAlert(id))
                .build();
    }

    @PreAuthorize("@alertAccess.canManage()")
    @PatchMapping("/{id}/resolve")
    public ApiResponse<AlertResponse> resolveAlert(@PathVariable UUID id) {

        return ApiResponse.<AlertResponse>builder()
                .message("Alert resolved successfully")
                .result(alertService.resolveAlert(id))
                .build();
    }
}