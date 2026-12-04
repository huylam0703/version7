import type { SensorReading } from '../types'
import { SENSOR_TYPE_LABEL } from '../types'
import { formatDate, formatNumber, readingScaleLabel, readingQualityClass } from '../helpers'

export function SensorNodeReadings({ readings }: { readings: SensorReading[] }) {
  if (!readings.length) return <p className="mt-2 text-sm text-gray-500">Chưa có bản đo phù hợp.</p>

  return <div className="mt-2 space-y-3">
    {readings.map(reading => (
      <div key={reading.sensorType}>
        <p className="text-sm text-gray-500">{SENSOR_TYPE_LABEL[reading.sensorType]}</p>
        <span className={readingQualityClass(reading.validationStatus)}>{reading.validationStatus === 'VALID' || reading.validationStatus === 'INVALID' ? reading.validationStatus : 'Chưa xác định'}</span>
        {reading.validationStatus === 'INVALID' && <p className="text-sm font-semibold text-red-600">Không hợp lệ (INVALID) — không sử dụng số đo này</p>}
        <p className="text-2xl font-semibold">{formatNumber(reading.value)} <span className="text-sm text-gray-500">{readingScaleLabel(reading)}</span></p>
        <p className="text-xs text-gray-400">Thời điểm đo {formatDate(reading.recordedAt)}</p>
      </div>
    ))}
  </div>
}
