import axiosClient from '../axiosClient'
import { listAll } from '../pagination'
import { sensorNodeApi } from '../farm-device/sensorNodeApi'
import { normalizeReadingUnit, parseInstant, vietnamDateBoundary } from '../../helpers'
import { assessReadingQuality } from '../sensor-data/readingQuality'

import type {
  SensorNodeDto,
  SensorNodeListParams,
} from '../../types/sensor'
import type { SensorNode, SensorReading, SensorType } from '../../types'

export const sensorCodes = {
  soilMoisture: 'SOIL_MOISTURE',
  airTemperature: 'AIR_TEMP',
  airHumidity: 'AIR_HUMIDITY',
  lightIntensity: 'LIGHT',
  ph: 'PH',
  waterLevel: 'WATER_LEVEL',
} satisfies Record<SensorType, string>

const sensorTypes = Object.keys(sensorCodes) as SensorType[]

function toSensorType(code: string | undefined): SensorType | undefined {
  if (code === 'TEMPERATURE') return 'airTemperature'
  if (code === 'HUMIDITY') return 'airHumidity'
  return sensorTypes.find((type) => sensorCodes[type] === code)
}

const toSensorNode = (node: SensorNodeDto, sensorType?: SensorType): SensorNode => ({
  id: node.nodeId,
  code: node.deviceUid,
  name: node.name,
  farmId: node.farmId,
  zoneId: node.zoneId,
  sensorType: sensorType ?? toSensorType(node.channels[0]?.typeCode) ?? 'soilMoisture',
  status:
    node.status === 'ACTIVE' ? 'online' :
    node.status === 'MAINTENANCE' ? 'maintenance' :
    node.status === 'LOST' ? 'lost' :
    'offline',
  latitude: node.lat ?? undefined,
  longitude: node.lng ?? undefined,
  lastSeenAt: node.lastSeenAt ?? undefined,
})

type ReadingDto = {
  id: number
  validationStatus?: 'VALID' | 'INVALID'
  nodeId: string
  sensorType: string
  sensorValue: number
  unit: string | null
  valueKind: 'PHYSICAL' | 'CONVERTED' | 'ADC_RAW' | null
  adcResolutionBits: number | null
  measuredAt: string
  farmId: string | null
  zoneId: string | null
}

type ReadingFilters = {
  includeInvalid?: boolean
  farmId?: string
  zoneId?: string
  sensorNodeId?: string
  sensorNodeCode?: string
  sensorType?: SensorType
  from?: string
  to?: string
}

function dateBoundary(date: string | undefined, nextDay = false) {
  return vietnamDateBoundary(date, nextDay)
}

async function loadReadings(
  path: string,
  { farmId, zoneId, sensorNodeId, sensorNodeCode, sensorType, from, to, includeInvalid }: ReadingFilters,
  signal?: AbortSignal,
): Promise<SensorReading[]> {
  if (from && to && from > to) {
    throw new Error('Ngày bắt đầu phải trước hoặc cùng ngày kết thúc.')
  }

  const params = {
    farmId: farmId || undefined,
    zoneId: zoneId || undefined,
    sensorType: sensorType && sensorCodes[sensorType],
    from: dateBoundary(from),
    to: dateBoundary(to, true),
    validationStatus: includeInvalid ? undefined : 'VALID',
    sortBy: 'measuredAt',
    sortDirection: 'asc',
  }

  const primary = listAll<ReadingDto>(path, { ...params, nodeId: sensorNodeId }, signal)
  const legacy = sensorNodeCode && sensorNodeCode !== sensorNodeId
    ? listAll<ReadingDto>(path, { ...params, nodeId: sensorNodeCode }, signal)
    : []
  const pages = await Promise.all([primary, legacy])

  const assessed = await assessReadingQuality(pages.flat(), signal)
  return assessed.flatMap((reading) => {
    // Malformed/null rows must never become a fabricated zero or crash the monitor.
    if (!reading || !reading.nodeId) return []
    const type = toSensorType(reading.sensorType)
    if (!type || typeof reading.sensorValue !== 'number' || !Number.isFinite(reading.sensorValue)) return []

    return [{
      id: String(reading.id),
      validationStatus: reading.validationStatus,
      sensorNodeId: reading.nodeId,
      sensorType: type,
      value: reading.sensorValue,
      unit: normalizeReadingUnit(reading.unit),
      valueKind: reading.valueKind ?? undefined,
      adcResolutionBits: reading.adcResolutionBits ?? undefined,
      recordedAt: reading.measuredAt,
      farmId: reading.farmId ?? undefined,
      zoneId: reading.zoneId ?? undefined,
    }]
  }).sort((a, b) => parseInstant(a.recordedAt) - parseInstant(b.recordedAt) || Number(a.id) - Number(b.id))
}

export function withReadingLocations(readings: SensorReading[], nodes: SensorNode[]) {
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const nodesByCode = new Map(nodes.map((node) => [node.code, node]))
  return readings.map((reading) => {
    if (reading.farmId && reading.zoneId) return reading
    const node = nodesById.get(reading.sensorNodeId) ?? nodesByCode.get(reading.sensorNodeId)
    return {
      ...reading,
      farmId: reading.farmId ?? node?.farmId,
      zoneId: reading.zoneId ?? node?.zoneId,
    }
  })
}

export const sensorApi = {
  list: async (
    { sensorType, ...params }: SensorNodeListParams & { sensorType?: SensorType } = {},
    signal?: AbortSignal,
  ): Promise<SensorNode[]> => {
    const nodes = params.page !== undefined || params.pageSize !== undefined
      ? (await sensorNodeApi.list({ pageSize: 100, ...params })).items
      : await listAll<SensorNodeDto>('/v1/nodes', params, signal)

    return nodes
      .filter((node) => !sensorType || node.channels.some((channel) => toSensorType(channel.typeCode) === sensorType))
      .map((node) => toSensorNode(node, sensorType))
  },

  get: async (nodeId: string): Promise<SensorNode> => toSensorNode(await sensorNodeApi.get(nodeId)),

  readings: (filters: ReadingFilters = {}, signal?: AbortSignal) =>
    loadReadings('/v1/readings', filters, signal),

  latest: (filters: ReadingFilters = {}, signal?: AbortSignal) =>
    loadReadings('/v1/readings/latest', filters, signal),
}
