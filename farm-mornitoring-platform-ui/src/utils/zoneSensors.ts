import type { Zone } from '../types'
import type { SensorNodeDto } from '../types/sensor'

/** Match stable IDs and farm scope, never zone names or proximity guesses. */
export function groupZoneSensors(zones: Zone[], nodes: SensorNodeDto[]) {
  const groups = new Map(zones.map(zone => [zone.id.toLowerCase(), { zone, nodes: [] as SensorNodeDto[] }]))
  const seen = new Set<string>()
  for (const node of nodes) {
    const group = groups.get(node.zoneId?.toLowerCase())
    if (!group || group.zone.farmId.toLowerCase() !== node.farmId?.toLowerCase() || seen.has(node.nodeId.toLowerCase())) continue
    seen.add(node.nodeId.toLowerCase())
    group.nodes.push(node)
  }
  return new Map([...groups.values()].map(group => [group.zone.id, group.nodes]))
}
