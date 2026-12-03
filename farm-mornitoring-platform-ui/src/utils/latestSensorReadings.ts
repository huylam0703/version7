import type { SensorNode, SensorReading, SensorType } from '../types'
import { parseInstant } from '../helpers'

/** Latest API has no channel identifier: its identity is node + sensor type. */
export function groupLatestSensorReadings(
  nodes: SensorNode[],
  readings: SensorReading[],
  sensorType?: SensorType,
) {
  const nodeIds = new Map(nodes.map(node => [node.id, node.id]))
  for (const node of nodes) {
    if (!nodeIds.has(node.code)) nodeIds.set(node.code, node.id)
  }
  const grouped = new Map<string, Map<SensorType, SensorReading>>()
  for (const reading of readings) {
    if (sensorType && reading.sensorType !== sensorType) continue
    const nodeId = nodeIds.get(reading.sensorNodeId)
    if (!nodeId) continue
    const byType = grouped.get(nodeId) ?? new Map<SensorType, SensorReading>()
    const previous = byType.get(reading.sensorType)
    const time = parseInstant(reading.recordedAt)
    const previousTime = previous ? parseInstant(previous.recordedAt) : NaN
    const timestamp = Number.isFinite(time) ? time : -Infinity
    const previousTimestamp = Number.isFinite(previousTime) ? previousTime : -Infinity
    if (!previous || timestamp > previousTimestamp ||
      (timestamp === previousTimestamp && Number(reading.id) > Number(previous.id))) {
      byType.set(reading.sensorType, reading)
    }
    grouped.set(nodeId, byType)
  }
  return new Map([...grouped].map(([nodeId, byType]) => [
    nodeId,
    [...byType.values()].sort((a, b) => a.sensorType.localeCompare(b.sensorType)),
  ]))
}
