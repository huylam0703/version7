import { useEffect, useState } from 'react'
import { farmApi } from '../../api/farm-device/farmApi'
import { zoneApi } from '../../api/farm-device/zoneApi'
import { getErrorMessage, sensorApi } from '../../api'
import type { Farm, SensorNode, SensorReading, SensorType, Zone } from '../../types'
import { SENSOR_TYPE_LABEL } from '../../types'
import { Card, Empty, ErrorBox, PageHeader, Select, sensorStatusBadge } from '../../components/Ui'
import { MapView } from '../../components/MapView'
import { formatDate, formatNumber, readingScaleLabel } from '../../helpers'

export function SensorMonitorPage() {
  const [nodes, setNodes] = useState<SensorNode[]>([])
  const [latest, setLatest] = useState<SensorReading[]>([])
  const [loading, setLoading] = useState(true)
  const [farms, setFarms] = useState<Farm[]>([])
  const [zones, setZones] = useState<Zone[]>([])
  const [farmId, setFarmId] = useState('')
  const [zoneId, setZoneId] = useState('')
  const [type, setType] = useState<'' | SensorType>('')
  const [error, setError] = useState('')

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

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const filters = { farmId: farmId || undefined, zoneId: zoneId || undefined, sensorType: type || undefined }
    setError('')
    setLoading(true)
    setNodes([])
    setLatest([])

    // Sensor nodes supply the location and status. Sensor Data supplies the readings.
    Promise.allSettled([
      sensorApi.list(filters, signal),
      sensorApi.latest({ sensorType: filters.sensorType }, signal),
    ]).then(([nodeResult, readingResult]) => {
      if (signal.aborted) return
      if (nodeResult.status === 'fulfilled') setNodes(nodeResult.value)
      if (readingResult.status === 'fulfilled') setLatest(readingResult.value)
      const failure = [nodeResult, readingResult].find((result) => result.status === 'rejected')
      if (failure) setError(getErrorMessage(failure.reason))
      setLoading(false)
    })

    return () => controller.abort()
  }, [farmId, zoneId, type])

  const latestByNode = new Map(latest.map((reading) => [reading.sensorNodeId, reading]))
  const zonesById = new Map(zones.map((zone) => [zone.id, zone.name]))
  const monitoredNodes = nodes.map((node) => {
    const reading = latestByNode.get(node.id) ?? latestByNode.get(node.code)
    return {
      ...node,
      sensorType: reading?.sensorType ?? node.sensorType,
      lastValue: reading?.value,
      unit: reading && readingScaleLabel(reading),
      measuredAt: reading?.recordedAt,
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
          <p>Giá trị đo: {formatNumber(n.lastValue)} {n.unit}</p>
          <p>Thời điểm đo: {formatDate(n.measuredAt)}</p>
          <p>Phân khu: {n.zoneName || '—'}</p>
        </div>
      ),
    }))

  return (
    <div>
      <PageHeader title="Giám sát cảm biến" description="Xem trạng thái kết nối của các nút cảm biến trên bản đồ trang trại." />
      <ErrorBox message={error} />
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
            <p className="text-sm text-gray-500">{SENSOR_TYPE_LABEL[n.sensorType]}</p>
            <p className="mt-2 text-2xl font-semibold">{formatNumber(n.lastValue)} <span className="text-sm text-gray-500">{n.unit}</span></p>
            <p className="text-xs text-gray-400">Thời điểm đo {formatDate(n.measuredAt)}</p>
            <p className="text-xs text-gray-400">Lần cuối kết nối {formatDate(n.lastSeenAt)}</p>
          </Card>
        ))}
      </div>
    </div>
  )
}
