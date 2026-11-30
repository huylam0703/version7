package vn.farm.farmdevice.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import vn.farm.farmdevice.dto.SummaryDtos.StatusCount;
import vn.farm.farmdevice.entity.NodeStatus;
import vn.farm.farmdevice.entity.UavStatus;

class FarmSummaryServiceTest {
    @Test
    void fillsEveryStatusWithZeroAndSumsTotal() {
        StatusCount c = FarmSummaryService.toStatusCount(UavStatus.class,
                List.of(new Object[] {UavStatus.READY, 3L}, new Object[] {UavStatus.IN_MISSION, 2L}));
        assertThat(c.total()).isEqualTo(5);
        assertThat(c.byStatus()).containsExactly(
                org.assertj.core.api.Assertions.entry("READY", 3L),
                org.assertj.core.api.Assertions.entry("IN_MISSION", 2L),
                org.assertj.core.api.Assertions.entry("MAINTENANCE", 0L),
                org.assertj.core.api.Assertions.entry("RETIRED", 0L));
    }

    @Test
    void emptyResultGivesAllZero() {
        StatusCount c = FarmSummaryService.toStatusCount(NodeStatus.class, List.of());
        assertThat(c.total()).isZero();
        assertThat(c.byStatus()).hasSize(NodeStatus.values().length).containsValue(0L);
    }

    @Test
    void numberTypesFromDatabaseAreAccepted() {
        StatusCount c = FarmSummaryService.toStatusCount(UavStatus.class,
                List.<Object[]>of(new Object[] {UavStatus.READY, Integer.valueOf(4)}));
        assertThat(c.byStatus().get("READY")).isEqualTo(4L);
    }
}
