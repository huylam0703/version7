import { thresholdApi } from '../alert/thresholdApi'
import { normalizeReadingUnit } from '../../helpers'

type Reading = { sensorType?: string; sensorValue?: number; unit?: string | null; valueKind?: string | null; farmId?: string | null; validationStatus?: string }
const units: Record<string, string> = { AIR_TEMP: '°C', AIR_HUMIDITY: '%', SOIL_MOISTURE: '%', WATER_LEVEL: 'cm', LIGHT: 'lux', PH: 'pH' }

// Display assessment against current warning rules, not a rewrite of stored ingestion quality.
export async function assessReadingQuality<T extends Reading>(rows: T[], signal?: AbortSignal): Promise<T[]> {
  if (!rows.length) return rows
  const thresholds = await thresholdApi.list(signal).catch(error => {
    if (signal?.aborted) throw error
    return null
  })
  return rows.map(row => {
    if (!row) return row
    if (row.validationStatus === 'INVALID') return row
    const code = row.valueKind === 'ADC_RAW' ? `${row.sensorType}_ADC` : row.sensorType
    const candidates = thresholds?.filter(rule => rule.sensorCode === code)
    const rule = candidates?.find(rule => row.farmId && rule.farmId === row.farmId)
      ?? candidates?.find(rule => !rule.farmId)
    const compatible = row.valueKind === 'ADC_RAW' || normalizeReadingUnit(row.unit) === units[row.sensorType ?? '']
    if (!rule || !compatible) return { ...row, validationStatus: 'UNKNOWN' }
    const value = row.sensorValue
    const invalid = typeof value !== 'number' || !Number.isFinite(value) || value < rule.minValue || value > rule.maxValue
    return { ...row, validationStatus: invalid ? 'INVALID' : 'VALID' }
  })
}
