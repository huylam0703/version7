package vn.farm.alert.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.util.UUID;

@Entity
@Table(name = "dbo_AL_ProcessedSensorAlertReadings")
public class ProcessedSensorAlertReading {

    @Id
    private UUID readingId;

    protected ProcessedSensorAlertReading() {
    }

    public ProcessedSensorAlertReading(UUID readingId) {
        this.readingId = readingId;
    }
}