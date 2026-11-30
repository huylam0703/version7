package vn.farm.farmdevice.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import vn.farm.core.BusinessException;
import vn.farm.farmdevice.dto.InternalDtos.InternalUav;
import vn.farm.farmdevice.entity.Farm;
import vn.farm.farmdevice.entity.Uav;
import vn.farm.farmdevice.repository.FarmRepository;
import vn.farm.farmdevice.repository.GatewayRepository;
import vn.farm.farmdevice.repository.SensorNodeRepository;
import vn.farm.farmdevice.repository.UavRepository;

class InternalUavLookupTest {
    private final UavRepository uavs = mock(UavRepository.class);
    private final InternalLookupService service = new InternalLookupService(mock(SensorNodeRepository.class),
            mock(GatewayRepository.class), mock(FarmRepository.class), uavs);
    private final UUID id = UUID.randomUUID();

    @Test
    void returnsHomePoint() {
        Uav u = new Uav();
        u.setFarm(new Farm());
        u.setSerialNo("UAV-001");
        u.setHomeLat(new BigDecimal("10.762622"));
        u.setHomeLng(new BigDecimal("106.660172"));
        when(uavs.findById(id)).thenReturn(Optional.of(u));

        InternalUav res = service.uavById(id);
        assertThat(res.serialNo()).isEqualTo("UAV-001");
        assertThat(res.homeLat()).isEqualTo(10.762622);
        assertThat(res.homeLng()).isEqualTo(106.660172);
    }

    @Test
    void homeIsNullWhenNotSet() {
        Uav u = new Uav();
        u.setFarm(new Farm());
        when(uavs.findById(id)).thenReturn(Optional.of(u));
        InternalUav res = service.uavById(id);
        assertThat(res.homeLat()).isNull();
        assertThat(res.homeLng()).isNull();
    }

    @Test
    void unknownUavIs404() {
        when(uavs.findById(id)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.uavById(id)).isInstanceOf(BusinessException.class);
    }
}
