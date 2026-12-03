import { useCallback, useEffect, useState } from 'react'
import { farmApi } from '../../api/farm-device/farmApi'
import { zoneApi } from '../../api/farm-device/zoneApi'
import { sensorApi } from '../../api'
import type { Farm, SensorType, Zone } from '../../types'
import { usePollingResource } from '../../hooks/usePollingResource'
import { SENSOR_TYPE_LABEL } from '../../types'
import { Card, Empty, ErrorBox, PageHeader, Select, sensorStatusBadge } from '../../components/Ui'
import { MapView } from '../../components/MapView'
import { SensorNodeReadings } from '../../components/SensorNodeReadings'
import { groupLatestSensorReadings } from '../../utils/latestSensorReadings'
import { formatDate } from '../../helpers'

export function SensorMonitorPage() {
  const [farms, setFarms] = useState<Farm[]>([])
  const [zones, setZones] = useState<Zone[]>([])
  const [farmId, setFarmId] = useState('')
  const [zoneId, setZoneId] = useState('')
  const [type, setType] = useState<'' | SensorType>('')

  useEffect(() => {
    farmApi.list().then(setFarms).catch(() => setFarms([]))
  }, [])

  useEffect(() => {
    let active = true
    setZones([])
    zoneApi.list(farmId || undefined)
      .then((list) => { if (active) setZones(list) })
      .catch(() => {})
    return () => { active = false }
  }, [farmId])

  // Nodes provide backend status/lastSeenAt, so refresh that resource too.
  // Farm/zone lookups remain outside polling. Keep successful resources independently.
  const nodeLoader = useCallback((signal: AbortSignal) => sensorApi.list({
    farmId: farmId || undefined, zoneId: zoneId || undefined, sensorType: type || undefined,
  }, signal), [farmId, zoneId, type])
  // Do not require reading location metadata: legacy rows are joined to filtered nodes by ID/UID.
  const readingLoader = useCallback((signal: AbortSignal) => sensorApi.latest({
    includeInvalid: true,
    sensorType: type || undefined,
  }, signal), [type])
  const nodeResource = usePollingResource(JSON.stringify([farmId, zoneId, type]), nodeLoader, 5000)
  const readingResource = usePollingResource(type, readingLoader, 5000)
  const nodes = nodeResource.data ?? []
  const latest = readingResource.data ?? []
  const loading = nodeResource.loading || readingResource.loading
  const error = [nodeResource.error, readingResource.error].filter(Boolean).join(' ')

  const latestByNode = groupLatestSensorReadings(nodes, latest, type || undefined)
  const zonesById = new Map(zones.map((zone) => [zone.id, zone.name]))
  const monitoredNodes = nodes.map((node) => {
    return {
      ...node,
      readings: latestByNode.get(node.id) ?? [],
      zoneName: node.zoneId && zonesById.get(node.zoneId),
    }
  })

  const points = monitoredNodes
    .filter((n) => n.latitude != null && n.longitude != null)
    .map((n) => ({
      id: n.id,
      lat: n.latitude as number,
      lng: n.longitude as number,
      popup: (
        <div className="text-sm">
          <p className="font-medium">{n.name} ({n.code})</p>
          <p>Trạng thái: {sensorStatusBadge(n.status)}</p>
          <p>Lần cuối kết nối: {formatDate(n.lastSeenAt)}</p>
          <SensorNodeReadings readings={n.readings} />
          <p>Phân khu: {n.zoneName || '—'}</p>
        </div>
      ),
    }))

  return (
    <div>
      <PageHeader title="Giám sát cảm biến" description="Xem trạng thái kết nối của các nút cảm biến trên bản đồ trang trại." />
      <ErrorBox message={error ? `${error} Dữ liệu có thể chưa được cập nhật; đang giữ dữ liệu tải thành công gần nhất (nếu có).` : ''} />
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <Select value={farmId} onChange={(e) => { setFarmId(e.target.value); setZoneId('') }}>
          <option value="">Tất cả trang trại</option>
          {farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </Select>
        <Select value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
          <option value="">Tất cả phân khu</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </Select>
        <Select value={type} onChange={(e) => setType(e.target.value as SensorType | '')}>
          <option value="">Tất cả loại cảm biến</option>
          {Object.entries(SENSOR_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>
      <MapView points={points} satellite />
      {loading && <Empty text="Đang tải dữ liệu cảm biến…" />}
      {!loading && !error && nodes.length === 0 && <Empty text="Không có nút cảm biến phù hợp." />}
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {monitoredNodes.map((n) => (
          <Card key={n.id}>
            <div className="flex items-center justify-between">
              <p className="font-medium">{n.name}</p>
              {sensorStatusBadge(n.status)}
            </div>
            <SensorNodeReadings readings={n.readings} />
            <p className="text-xs text-gray-400">Lần cuối kết nối {formatDate(n.lastSeenAt)}</p>
          </Card>
        ))}
      </div>
    </div>
  )
}
