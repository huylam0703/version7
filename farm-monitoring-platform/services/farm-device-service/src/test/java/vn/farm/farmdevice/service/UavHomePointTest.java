package vn.farm.farmdevice.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import vn.farm.core.BusinessException;
import vn.farm.farmdevice.dto.DeviceDtos.CreateUavRequest;
import vn.farm.farmdevice.dto.DeviceDtos.UavResponse;
import vn.farm.farmdevice.dto.DeviceDtos.UpdateUavRequest;
import vn.farm.farmdevice.entity.Farm;
import vn.farm.farmdevice.entity.Uav;
import vn.farm.farmdevice.repository.UavRepository;

class UavHomePointTest {
    private final UavRepository uavs = mock(UavRepository.class);
    private final FarmService farmService = mock(FarmService.class);
    private final UavService service = new UavService(uavs, farmService);
    private final UUID farmId = UUID.randomUUID();
    private final UUID uavId = UUID.randomUUID();
    private Uav uav;

    @BeforeEach
    void setUp() {
        Farm farm = new Farm();
        uav = new Uav();
        uav.setFarm(farm);
        uav.setSerialNo("UAV-001");
        uav.setName("UAV 1");
        when(farmService.getActive(farmId)).thenReturn(farm);
        when(uavs.findById(uavId)).thenReturn(Optional.of(uav));
        when(uavs.save(any(Uav.class))).thenAnswer(i -> i.getArgument(0));
    }

    private CreateUavRequest create(Double lat, Double lng) {
        return new CreateUavRequest(farmId, "UAV-002", "UAV 2", null, null, lat, lng);
    }

    private static UpdateUavRequest update(Double lat, Double lng) {
        return new UpdateUavRequest(null, null, null, lat, lng, null, null);
    }

    @Test
    void createSavesHomePointAndReturnsIt() {
        UavResponse res = service.create(create(10.762622, 106.660172));
        assertThat(res.homeLat()).isEqualTo(10.762622);
        assertThat(res.homeLng()).isEqualTo(106.660172);
    }

    @Test
    void createWithoutHomePointStillWorks() {
        UavResponse res = service.create(create(null, null));
        assertThat(res.homeLat()).isNull();
        assertThat(res.homeLng()).isNull();
    }

    @Test
    void createRejectsOnlyOneCoordinate() {
        assertThatThrownBy(() -> service.create(create(10.0, null))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.create(create(null, 106.0))).isInstanceOf(BusinessException.class);
    }

    @Test
    void createRejectsOutOfRange() {
        assertThatThrownBy(() -> service.create(create(91.0, 106.0))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> service.create(create(10.0, 181.0))).isInstanceOf(BusinessException.class);
    }

    @Test
    void updateChangesHomePoint() {
        service.update(uavId, update(21.0285, 105.8542));
        assertThat(uav.getHomeLat()).isEqualByComparingTo(new BigDecimal("21.0285"));
        assertThat(uav.getHomeLng()).isEqualByComparingTo(new BigDecimal("105.8542"));
    }

    @Test
    void updateOtherFieldsKeepsHomePoint() {
        uav.setHomeLat(new BigDecimal("10.5"));
        uav.setHomeLng(new BigDecimal("106.5"));
        service.update(uavId, new UpdateUavRequest("Tên mới", null, null, null, null, null, null));
        assertThat(uav.getName()).isEqualTo("Tên mới");
        assertThat(uav.getHomeLat()).isEqualByComparingTo(new BigDecimal("10.5"));
    }

    @Test
    void updateRejectsHalfPointWhenNoneStored() {
        assertThatThrownBy(() -> service.update(uavId, update(10.0, null))).isInstanceOf(BusinessException.class);
    }

    @Test
    void updateOneCoordinateOkWhenOtherAlreadyStored() {
        uav.setHomeLat(new BigDecimal("10.5"));
        uav.setHomeLng(new BigDecimal("106.5"));
        service.update(uavId, update(11.0, null));
        assertThat(uav.getHomeLat()).isEqualByComparingTo(new BigDecimal("11.0"));
        assertThat(uav.getHomeLng()).isEqualByComparingTo(new BigDecimal("106.5"));
    }

    @Test
    void clearHomeRemovesPoint() {
        uav.setHomeLat(new BigDecimal("10.5"));
        uav.setHomeLng(new BigDecimal("106.5"));
        service.update(uavId, new UpdateUavRequest(null, null, null, null, null, true, null));
        assertThat(uav.getHomeLat()).isNull();
        assertThat(uav.getHomeLng()).isNull();
    }

    @Test
    void clearHomeWithCoordinatesIsRejected() {
        assertThatThrownBy(() -> service.update(uavId, new UpdateUavRequest(null, null, null, 10.0, 106.0, true, null)))
                .isInstanceOf(BusinessException.class);
    }
}
