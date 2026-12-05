package vn.farm.farmdevice.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import vn.farm.farmdevice.dto.SummaryDtos.FarmSummaryResponse;
import vn.farm.farmdevice.service.FarmSummaryService;

@RestController
@RequiredArgsConstructor
public class FarmSummaryController {
    private final FarmSummaryService service;

    /** "/summary" là đường dẫn cố định nên được ưu tiên hơn "/api/v1/farms/{farmId}". */
    @GetMapping("/api/v1/farms/summary")
    @PreAuthorize("hasAnyRole('ADMIN','OPERATOR','SERVICE')")
    @Operation(summary = "Thống kê Farm, Zone, Sensor Node, UAV, Gateway theo trạng thái",
            description = "Không truyền farmId thì thống kê toàn bộ. Gateway chỉ tính khi đã gắn vào UAV của farm.")
    public FarmSummaryResponse summary(
            @Parameter(description = "Lọc theo một farm (tùy chọn)") @RequestParam(required = false) UUID farmId) {
        return service.summary(farmId);
    }
}
