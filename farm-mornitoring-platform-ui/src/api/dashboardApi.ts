import { farmApi } from './farm-device/farmApi'
import { missionApi } from './operator/missionApi'
import { alertApi } from './alert/alertApi'
import { readingApi } from './sensor-data/readingApi'
import { sensorCodes } from './operator/sensorApi'
import type { TimePoint } from '../types/reading'

export type ChartSeries = { points: { time: string; value: number }[]; unit: string | null }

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
    const codes = [sensorCodes.airTemperature, sensorCodes.soilMoisture, sensorCodes.airHumidity]
    const results = await Promise.allSettled(codes.map((sensorType) =>
      readingApi.timeSeries({ farmId, sensorType, from, to, interval, validationStatus: 'VALID', valueKind: 'PHYSICAL' }, signal)))
    return results.map((result, index) => {
      if (result.status === 'rejected') return { error: result.reason, data: null }
      const rows: TimePoint[] = result.value.filter((point) => point.sensorType === codes[index] && point.valueKind === 'PHYSICAL')
      const units = [...new Set(rows.map((point) => `${point.unit ?? ''}|${point.adcResolutionBits ?? ''}`))]
      if (units.length > 1) return { error: new Error('Dữ liệu biểu đồ có nhiều đơn vị'), data: null }
      const data: ChartSeries = {
        unit: rows[0]?.unit ?? null,
        points: rows.map((point) => ({ time: point.bucketStart, value: point.avg }))
          .sort((a, b) => Date.parse(a.time) - Date.parse(b.time)),
      }
      return { error: null, data }
    })
  },
}
