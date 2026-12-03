import { normalizeReadingUnit } from '../helpers'

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const missionPattern = new RegExp(`\\bMission:?\\s+(${uuid})`, 'i')

export function alertMissionId(message = '', missionId?: string) {
  return missionId || message.match(missionPattern)?.[1]
}

export function sensorAlertDetails(message = '') {
  const match = message.match(/^Sensor\s+(\S+)\s+value\s+([+-]?[\d.]+(?:e[+-]?\d+)?)\s*(.*?)\s+is\s+(?:above maximum|below minimum)\s+threshold\b/i)
  if (!match) return null
  return { code: match[1], value: match[2], unit: match[3] === 'ADC_COUNT' ? 'ADC' : normalizeReadingUnit(match[3]) ?? '' }
}

export function readableAlertMessage(message = '') {
  const summary = message.split(/\s*\|\s*(?:Mission|Reading):/i)[0]
  const missionChange = summary.match(/^Mission\s+\S+\s+(?:changed to|ended with status)\s+(\w+)\.?$/i)
  if (missionChange) {
    const statuses: Record<string, string> = { PARTIAL: 'hoàn thành một phần', FAILED: 'thất bại', CANCELLED: 'đã hủy' }
    return `Nhiệm vụ ${statuses[missionChange[1]] ?? 'đã thay đổi trạng thái'}.`
  }
  return summary.replace(new RegExp(uuid, 'gi'), '').replace(/\s{2,}/g, ' ').trim()
}

export function notificationAlertTitle(title: string) {
  const match = title.match(/^Alert\s+(LOW|MEDIUM|HIGH|CRITICAL):\s*([A-Z_]+)(?:\s*\(.*\))?$/i)
  if (!match) return null
  const types: Record<string, string> = { OUT_OF_RANGE: 'Vượt ngưỡng cảnh báo', DATA_TIMEOUT: 'Quá thời gian nhận dữ liệu',
    LOW_BATTERY: 'Pin yếu', COLLECTION_FAILED: 'Thu thập dữ liệu thất bại', MISSION_FAILED: 'Nhiệm vụ thất bại' }
  const type = match[2].toUpperCase()
  return { severity: match[1].toUpperCase(), title: types[type] ?? 'Cảnh báo cảm biến' }
}
