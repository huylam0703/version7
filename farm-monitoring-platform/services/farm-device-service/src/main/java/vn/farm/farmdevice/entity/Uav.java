package vn.farm.farmdevice.entity;

import vn.farm.farmdevice.enums.UavStatus;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.Nationalized;
import vn.farm.starter.jpa.AuditableEntity;

@Entity
@Table(name = "FD_Uavs",
        uniqueConstraints = @UniqueConstraint(name = "UQ_FD_Uavs_SerialNo", columnNames = "SerialNo"))
@Getter
@Setter
public class Uav extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(name = "UavId")
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "FarmId", nullable = false)
    private Farm farm;

    @Column(name = "SerialNo", nullable = false, length = 50)
    private String serialNo;

    @Nationalized
    @Column(name = "Name", nullable = false, length = 100)
    private String name;

    @Nationalized
    @Column(name = "Model", length = 100)
    private String model;

    @Column(name = "MaxFlightMin")
    private Short maxFlightMin;

    /** Điểm Home cố định của UAV (WGS84). Cả hai cùng null = chưa đặt. */
    @Column(name = "HomeLat", precision = 9, scale = 6)
    private BigDecimal homeLat;

    @Column(name = "HomeLng", precision = 9, scale = 6)
    private BigDecimal homeLng;

    @Enumerated(EnumType.STRING)
    @Column(name = "Status", nullable = false, length = 15)
    private UavStatus status = UavStatus.READY;
}
