package vn.farm.farmdevice.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Map;
import java.util.UUID;

/** DTO cho GET /api/v1/farms/summary (Dashboard của Admin và UAV Operator). */
public final class SummaryDtos {
    private SummaryDtos() {}

    @Schema(description = "Tổng số và số lượng theo từng trạng thái. byStatus luôn liệt kê đủ mọi trạng thái (giá trị 0 nếu không có).")
    public record StatusCount(long total, Map<String, Long> byStatus) {}

    @Schema(description = "farmId = null nghĩa là thống kê toàn bộ. Gateway chỉ tính khi đã gắn vào UAV của farm.")
    public record FarmSummaryResponse(UUID farmId, StatusCount farms, StatusCount zones, StatusCount sensorNodes,
                                      StatusCount uavs, StatusCount gateways) {}
}
