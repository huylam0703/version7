package vn.farm.farmdevice.controller;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import vn.farm.core.BusinessException;
import vn.farm.farmdevice.config.WebErrorHandler;
import vn.farm.farmdevice.dto.SummaryDtos.FarmSummaryResponse;
import vn.farm.farmdevice.dto.SummaryDtos.StatusCount;
import vn.farm.farmdevice.service.FarmSummaryService;

class FarmSummaryApiTest {
    private final FarmSummaryService service = mock(FarmSummaryService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new FarmSummaryController(service))
            .setControllerAdvice(new WebErrorHandler()).build();

    private static StatusCount sc(long total) {
        return new StatusCount(total, Map.of("ACTIVE", total));
    }

    @Test
    void withoutFarmIdReturnsAll() throws Exception {
        when(service.summary(null)).thenReturn(new FarmSummaryResponse(null, sc(2), sc(5), sc(9), sc(3), sc(3)));
        mvc.perform(get("/api/v1/farms/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.farmId").doesNotExist())
                .andExpect(jsonPath("$.farms.total").value(2))
                .andExpect(jsonPath("$.sensorNodes.total").value(9))
                .andExpect(jsonPath("$.uavs.byStatus.ACTIVE").value(3));
    }

    @Test
    void withFarmIdFilters() throws Exception {
        UUID id = UUID.randomUUID();
        when(service.summary(id)).thenReturn(new FarmSummaryResponse(id, sc(1), sc(1), sc(1), sc(1), sc(1)));
        mvc.perform(get("/api/v1/farms/summary").param("farmId", id.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.farmId").value(id.toString()));
    }

    @Test
    void unknownFarm404() throws Exception {
        UUID id = UUID.randomUUID();
        when(service.summary(id)).thenThrow(BusinessException.notFound("FARM_NOT_FOUND", "Không tìm thấy nông trại."));
        mvc.perform(get("/api/v1/farms/summary").param("farmId", id.toString()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("FARM_NOT_FOUND"));
    }

    @Test
    void badFarmId400() throws Exception {
        mvc.perform(get("/api/v1/farms/summary").param("farmId", "abc"))
                .andExpect(status().isBadRequest());
    }
}
