package vn.farm.mission.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import vn.farm.mission.entity.Mission;
import vn.farm.mission.entity.MissionStatus;
import vn.farm.mission.mapper.MissionMapper;
import vn.farm.mission.repository.MissionRepository;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MissionDashboardTest {

    @Mock
    MissionRepository missionRepository;

    @Mock
    MissionMapper missionMapper;

    @InjectMocks
    MissionService service;

    @Test void summaryAllIncludesZeroCounts() {
        MissionRepository.StatusCount row = mock(MissionRepository.StatusCount.class);
        when(row.getStatus()).thenReturn(MissionStatus.RUNNING);
        when(row.getCount()).thenReturn(12L);
        when(missionRepository.summarizeAll()).thenReturn(List.of(row));
        var result = service.getMissionSummary(null);
        assertEquals(12L, result.total());
        assertEquals(12L, result.running());
        assertEquals(0L, result.failed());
        verify(missionRepository).summarizeAll();
    }

    @Test void summaryFarmUsesFarmQueryAndReturnsZeroForEmptyFarm() {
        UUID farmId = UUID.randomUUID();
        when(missionRepository.summarizeByFarm(farmId)).thenReturn(List.of());
        assertEquals(0L, service.getMissionSummary(farmId).total());
        verify(missionRepository).summarizeByFarm(farmId);
        verify(missionRepository, never()).summarizeAll();
    }

    @Test void listSortsByCreationTimeAndStableId() {
        Pageable expected = PageRequest.of(0, 5, Sort.by(Sort.Direction.ASC, "createdAt")
                .and(Sort.by(Sort.Direction.ASC, "missionId")));
        when(missionRepository.findAll(org.mockito.ArgumentMatchers.<Specification<Mission>>any(), eq(expected)))
                .thenReturn(Page.empty(expected));
        assertTrue(service.getAllMissions(0, 5, MissionStatus.RUNNING, UUID.randomUUID(), Sort.Direction.ASC).isEmpty());
        verify(missionRepository).findAll(org.mockito.ArgumentMatchers.<Specification<Mission>>any(), eq(expected));
    }
}
