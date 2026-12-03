import type { SensorNodeDto } from '../types/sensor'

const labels: Record<string, string> = {
  AIR_TEMP: 'Nhiệt độ', TEMPERATURE: 'Nhiệt độ', AIR_HUMIDITY: 'Độ ẩm không khí', HUMIDITY: 'Độ ẩm không khí',
  SOIL_MOISTURE: 'Độ ẩm đất', WATER_LEVEL: 'Mực nước', LIGHT: 'Ánh sáng', PH: 'pH',
}
const statuses: Record<string, string> = { ACTIVE: 'Đang hoạt động', INACTIVE: 'Ngừng hoạt động', MAINTENANCE: 'Bảo trì', LOST: 'Mất liên lạc' }

export function ZoneSensors({ nodes, loading, error }: { nodes: SensorNodeDto[]; loading?: boolean; error?: string }) {
  if (loading) return <span className="text-sm text-gray-500">Đang tải cảm biến…</span>
  if (error) return <span className="text-sm text-red-600">Không tải được cảm biến</span>
  if (!nodes.length) return <span className="text-sm text-gray-500">Chưa có cảm biến</span>
  const channels = nodes.reduce((total, node) => total + node.channels.filter(channel => channel.active).length, 0)
  return <div className="space-y-2 text-sm">
    <p className="font-medium">{nodes.length} nút · {channels} kênh đang bật</p>
    {nodes.map(node => <div key={node.nodeId}>
      <p className="font-medium">{node.name} <span className="font-normal text-gray-500">({node.deviceUid})</span></p>
      <p className="text-xs text-gray-500">{statuses[node.status] ?? node.status}</p>
      <p className="text-xs">{node.channels.filter(channel => channel.active).map(channel => labels[channel.typeCode] ?? channel.typeCode).join(', ') || 'Chưa có kênh cảm biến đang bật'}</p>
      {(node.lat == null || node.lng == null) && <p className="text-xs text-amber-700">Chưa có tọa độ trên bản đồ</p>}
    </div>)}
  </div>
}
