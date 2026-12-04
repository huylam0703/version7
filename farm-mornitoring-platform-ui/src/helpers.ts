export const DISPLAY_TIME_ZONE = 'Asia/Ho_Chi_Minh'

/** API Instants use UTC; legacy zone-less backend timestamps are also stored in UTC. */
export function parseInstant(value?: string | null) {
  if (!value?.trim()) return NaN
  let timestamp = value.trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1')
  if (/^\d{4}-\d{2}-\d{2}$/.test(timestamp)) timestamp += 'T00:00:00'
  if (!/(?:z|[+-]\d{2}:?\d{2})$/i.test(timestamp)) timestamp += 'Z'
  return Date.parse(timestamp)
}

/** datetime-local fields are entered in Vietnam time, independently of browser timezone. */
export function parseVietnamDateTime(value?: string) {
  if (!value?.trim()) return NaN
  const timestamp = /(?:z|[+-]\d{2}:?\d{2})$/i.test(value.trim()) ? value : `${value.trim()}+07:00`
  return parseInstant(timestamp)
}

export function toUtcISOString(value: string) {
  const parsed = parseVietnamDateTime(value)
  if (!Number.isFinite(parsed)) throw new Error('Thời gian không hợp lệ.')
  return new Date(parsed).toISOString()
}

export function toVietnamDateTimeInput(value?: string | null) {
  const instant = parseInstant(value)
  if (!Number.isFinite(instant)) return ''
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: DISPLAY_TIME_ZONE, year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(instant))
  const get = (type: string) => parts.find(part => part.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

export function vietnamDateBoundary(value?: string, nextDay = false) {
  if (!value) return undefined
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Ngày không hợp lệ.')
  const midnight = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== value) throw new Error('Ngày không hợp lệ.')
  if (nextDay) midnight.setUTCDate(midnight.getUTCDate() + 1)
  return toUtcISOString(`${midnight.toISOString().slice(0, 10)}T00:00:00`)
}

export function formatCsvDate(value?: string) {
  const instant = parseInstant(value)
  if (!Number.isFinite(instant)) return ''
  return `${toVietnamDateTimeInput(value)}:${String(new Date(instant).getUTCSeconds()).padStart(2, '0')}.${String(new Date(instant).getUTCMilliseconds()).padStart(3, '0')}+07:00`
}

export function formatDate(value?: string | null) {
  if (!value) return '—'
  const date = new Date(parseInstant(value))
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('vi-VN', {
    timeZone: DISPLAY_TIME_ZONE,
    hourCycle: 'h23',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatNumber(value?: number, digits = 1) {
  if (value === undefined || value === null || Number.isNaN(value)) return '—'
  return value.toFixed(digits)
}

export type ReadingScale = { unit?: string; valueKind?: string; adcResolutionBits?: number }

export function normalizeReadingUnit(unit?: string | null) {
  if (!unit?.trim()) return undefined
  const key = unit.trim().toLowerCase()
  if (['%', 'percent', 'percentage', 'pct'].includes(key)) return '%'
  if (['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres'].includes(key)) return 'cm'
  if (['°c', 'celsius', 'degc'].includes(key)) return '°C'
  if (key === 'lux') return 'lux'
  return unit.trim()
}

export function preferredReadingScale(scales: string[], sensorType: string) {
  const units: Record<string, string> = { soilMoisture: '%', airHumidity: '%', waterLevel: 'cm', airTemperature: '°C', lightIntensity: 'lux', ph: 'pH' }
  return scales.includes(units[sensorType]) ? units[sensorType] : scales.at(-1)
}

export function readingQualityClass(status?: string) {
  const base = 'inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold '
  return base + (status === 'VALID' ? 'border-green-300 bg-green-50 text-green-700'
    : status === 'INVALID' ? 'border-red-300 bg-red-50 text-red-700'
    : 'border-stone-300 bg-stone-50 text-stone-600')
}

export function readingScaleLabel({ unit, valueKind, adcResolutionBits }: ReadingScale) {
  if (valueKind === 'ADC_RAW' || unit === 'ADC_COUNT') return `ADC${adcResolutionBits ? ` (${adcResolutionBits} bit)` : ''}`
  return normalizeReadingUnit(unit) || 'Chưa rõ đơn vị'
}

export function statsFromValues(values: number[]) {
  if (values.length === 0) {
    return { min: 0, max: 0, avg: 0 }
  }
  let min = values[0]
  let max = values[0]
  let sum = 0
  for (const value of values) {
    min = Math.min(min, value)
    max = Math.max(max, value)
    sum += value
  }
  return { min, max, avg: sum / values.length }
}

export function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function toId(value: string | number | undefined) {
  return value === undefined ? '' : String(value)
}
