package vn.farm.farmdevice.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.farm.farmdevice.dto.SummaryDtos.FarmSummaryResponse;
import vn.farm.farmdevice.dto.SummaryDtos.StatusCount;
import vn.farm.farmdevice.entity.FarmStatus;
import vn.farm.farmdevice.entity.GatewayStatus;
import vn.farm.farmdevice.entity.NodeStatus;
import vn.farm.farmdevice.entity.UavStatus;

/**
 * Thống kê trực tiếp bằng GROUP BY trong database (COUNT), không đọc danh sách phân trang.
 * farmId = null: toàn bộ dữ liệu; có farmId: chỉ trong farm đó (404 FARM_NOT_FOUND nếu không có farm).
 */
@Service
@RequiredArgsConstructor
public class FarmSummaryService {
    private final EntityManager em;
    private final FarmService farmService;

    @Transactional(readOnly = true)
    public FarmSummaryResponse summary(UUID farmId) {
        if (farmId != null) farmService.get(farmId);
        return new FarmSummaryResponse(farmId,
                count("Farm", "e.id", FarmStatus.class, farmId),
                count("Zone", "e.farm.id", FarmStatus.class, farmId),
                count("SensorNode", "e.zone.farm.id", NodeStatus.class, farmId),
                count("Uav", "e.farm.id", UavStatus.class, farmId),
                count("Gateway", "e.uav.farm.id", GatewayStatus.class, farmId));
    }

    private <E extends Enum<E>> StatusCount count(String entity, String farmPath, Class<E> statusType, UUID farmId) {
        String jpql = "select e.status, count(e) from " + entity + " e"
                + (farmId == null ? "" : " where " + farmPath + " = :farmId")
                + " group by e.status";
        Query q = em.createQuery(jpql);
        if (farmId != null) q.setParameter("farmId", farmId);
        @SuppressWarnings("unchecked")
        List<Object[]> rows = q.getResultList();
        return toStatusCount(statusType, rows);
    }

    /** Điền đủ mọi trạng thái (0 nếu không có) theo thứ tự khai báo của enum. */
    static <E extends Enum<E>> StatusCount toStatusCount(Class<E> statusType, List<Object[]> rows) {
        Map<E, Long> counts = new EnumMap<>(statusType);
        for (Object[] r : rows) counts.merge(statusType.cast(r[0]), ((Number) r[1]).longValue(), Long::sum);

        Map<String, Long> byStatus = new LinkedHashMap<>();
        long total = 0;
        for (E s : statusType.getEnumConstants()) {
            long n = counts.getOrDefault(s, 0L);
            byStatus.put(s.name(), n);
            total += n;
        }
        return new StatusCount(total, byStatus);
    }
}
