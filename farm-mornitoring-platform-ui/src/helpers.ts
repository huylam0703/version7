export function formatDate(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('vi-VN', {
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

export function readingScaleLabel({ unit, valueKind, adcResolutionBits }: ReadingScale) {
  if (valueKind === 'ADC_RAW') return `ADC${adcResolutionBits ? ` (${adcResolutionBits} bit)` : ''}`
  return unit || 'Chưa rõ đơn vị'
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
