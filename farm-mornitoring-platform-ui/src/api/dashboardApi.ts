import { farmApi } from './farm-device/farmApi'
import { missionApi } from './operator/missionApi'
import { alertApi } from './alert/alertApi'
import { readingApi } from './sensor-data/readingApi'
import { sensorCodes } from './operator/sensorApi'
import type { TimePoint } from '../types/reading'
import { normalizeReadingUnit, parseInstant } from '../helpers'

export type ChartSeries = { points: { time: string; value: number }[]; unit: string | null; emptyMessage?: string }

export const dashboardSensors = [
  { code: sensorCodes.airTemperature, title: 'Nhiệt độ không khí', unit: '°C', color: '#c45c26' },
  { code: sensorCodes.soilMoisture, title: 'Độ ẩm đất', unit: '%', color: '#15803d' },
  { code: sensorCodes.airHumidity, title: 'Độ ẩm không khí', unit: '%', color: '#1d4ed8' },
  { code: sensorCodes.waterLevel, title: 'Mực nước', unit: 'cm', color: '#0891b2' },
  { code: sensorCodes.lightIntensity, title: 'Cường độ ánh sáng', unit: 'lux', color: '#b45309' },
] as const

export const dashboardApi = {
  farmSummary: (farmId?: string, signal?: AbortSignal) => farmApi.summary(farmId, signal),
  missionSummary: (farmId?: string, signal?: AbortSignal) => missionApi.summary(farmId, signal),
  alertSummary: (farmId?: string, signal?: AbortSignal) => alertApi.summary(farmId, signal),
  lastCollection: async (farmId?: string, signal?: AbortSignal) => {
    const page = await readingApi.list({ farmId, page: 1, pageSize: 1, sortBy: 'collectedAt', sortDirection: 'desc' }, signal)
    return page.items[0]?.collectedAt ?? null
  },
  charts: async (farmId: string | undefined, range: '24h' | '7d' | '30d', signal?: AbortSignal) => {
    const now = Date.now()
    const days = range === '24h' ? 1 : range === '7d' ? 7 : 30
    const from = new Date(now - days * 86400000).toISOString()
    const to = new Date(now).toISOString()
    const interval = range === '30d' ? 'DAY' : 'HOUR'
    const codes = dashboardSensors.map(sensor => sensor.code)
    const results = await Promise.allSettled(codes.map((sensorType) =>
      readingApi.timeSeries({ farmId, sensorType, from, to, interval, validationStatus: 'VALID' }, signal)))
    return results.map((result, index) => {
      if (result.status === 'rejected') return { error: result.reason, data: null }
      const expectedUnit = dashboardSensors[index].unit
      const rows: TimePoint[] = result.value.filter((point) => point.sensorType === codes[index]
        && (point.valueKind === 'PHYSICAL' || point.valueKind === 'CONVERTED')
        && normalizeReadingUnit(point.unit) === expectedUnit && Number.isFinite(parseInstant(point.bucketStart)))
      // Backend groups direct and calibrated readings separately: merge equal-unit
      // buckets by sample count, never mix raw ADC into a physical chart.
      const buckets = new Map<number, { sum: number; count: number }>()
      for (const point of rows) {
        if (!Number.isFinite(point.avg) || !Number.isFinite(point.count) || point.count <= 0) continue
        const key = parseInstant(point.bucketStart)
        const bucket = buckets.get(key) ?? { sum: 0, count: 0 }
        bucket.sum += point.avg * point.count
        bucket.count += point.count
        buckets.set(key, bucket)
      }
      const data: ChartSeries = {
        unit: expectedUnit,
        emptyMessage: buckets.size === 0 && result.value.some(point => point.sensorType === codes[index] && point.valueKind === 'ADC_RAW')
          ? `Dữ liệu hiện có chưa được quy đổi sang ${expectedUnit}.` : undefined,
        points: [...buckets].sort(([a], [b]) => a - b)
          .map(([time, bucket]) => ({ time: new Date(time).toISOString(), value: bucket.sum / bucket.count })),
      }
      return { error: null, data }
    })
  },
}
