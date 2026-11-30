package vn.farm.alert.dto.response;

import io.swagger.v3.oas.annotations.media.Schema;
import vn.farm.alert.entity.AlertSeverity;
import vn.farm.alert.entity.AlertStatus;

import java.util.Map;

public record AlertSummaryResponse(
        @Schema(description = "Total number of matching alerts", example = "2")
        long total,

        @Schema(description = "Alert counts by status",
                example = "{\"NEW\":2,\"ACKNOWLEDGED\":0,\"RESOLVED\":0}")
        Map<AlertStatus, Long> byStatus,

        @Schema(description = "Alert counts by severity",
                example = "{\"LOW\":0,\"MEDIUM\":0,\"HIGH\":2,\"CRITICAL\":0}")
        Map<AlertSeverity, Long> bySeverity
) {}