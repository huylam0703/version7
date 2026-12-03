import { useEffect, useMemo, useState } from 'react'
import { getErrorMessage, missionApi } from '../../api'
import { telemetryApi } from '../../api/operator/telemetryApi'
import { farmApi } from '../../api/farm-device/farmApi'
import { sensorNodeApi } from '../../api/farm-device/sensorNodeApi'
import { zoneApi } from '../../api/farm-device/zoneApi'
import type { Mission } from '../../types'
import type { FlightTelemetry } from '../../types/telemetry'
import { Card, Empty, ErrorBox, PageHeader, Select, StatCard, missionBadge } from '../../components/Ui'
import { MapView } from '../../components/MapView'
import { readBoundary, leafletRings } from '../../utils/farmZoneGeometry'

const activeStatuses = new Set(['running', 'inProgress'])
const flightStatusLabel: Record<string, string> = {
  READY: 'Sẵn sàng',
  FLYING: 'Đang bay',
  COLLECTING: 'Đang thu thập',
  RECOVERING: 'Đang khôi phục',
  DISCONNECTED: 'Mất kết nối',
  COMPLETED: 'Đã hoàn thành',
  PARTIAL: 'Hoàn thành một phần',
  FAILED: 'Thất bại',
  CANCELLED: 'Đã hủy',
}

function formatNumber(value: number | null | undefined, suffix = '') {
  return value == null || !Number.isFinite(value) ? 'Chưa có dữ liệu' : `${value.toFixed(2)}${suffix}`
}

export function FlightMonitoringPage() {
  const [missions, setMissions] = useState<Mission[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [details, setDetails] = useState<Record<string, Mission>>({})
  const [telemetry, setTelemetry] = useState<Record<string, FlightTelemetry>>({})
  const [telemetryErrors, setTelemetryErrors] = useState<Record<string, string>>({})
  const [farmData, setFarmData] = useState<Record<string, Awaited<ReturnType<typeof farmApi.get>>>>({})
  const [zoneData, setZoneData] = useState<Record<string, Awaited<ReturnType<typeof zoneApi.list>>>>({})
  const [nodeData, setNodeData] = useState<Record<string, Awaited<ReturnType<typeof sensorNodeApi.list>>>>({})
  const [filter, setFilter] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  async function loadMissions() {
    try {
      const data = await missionApi.list()
      setMissions(data)
      setSelectedId(current => current || data.find(item => activeStatuses.has(item.status))?.id || data[0]?.id || '')
      setError('')
    } catch (cause) {
      setError(getErrorMessage(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadMissions()
    // missionApi.list also resolves Farm/UAV/Gateway names; refresh it at a
    // human-scale cadence instead of re-fetching all four APIs every 5 seconds.
    const timer = window.setInterval(() => { void loadMissions() }, 15000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const active = missions.filter(item => activeStatuses.has(item.status))
    if (active.length === 0) return

    let disposed = false
    let timer: number | undefined
    let inFlight = false
    const refresh = async () => {
      if (disposed || inFlight) return
      inFlight = true
      try {
        await Promise.all(active.map(async mission => {
          try {
            const snapshot = await telemetryApi.get(mission.id)
            if (disposed) return
            setTelemetry(current => {
              const previous = current[mission.id]
              if (previous && new Date(previous.timestamp).getTime() > new Date(snapshot.timestamp).getTime()) return current
              return { ...current, [mission.id]: snapshot }
            })
            setTelemetryErrors(current => { const next = { ...current }; delete next[mission.id]; return next })
          } catch (cause) {
            if (!disposed) setTelemetryErrors(current => ({ ...current, [mission.id]: getErrorMessage(cause) }))
          }
        }))
      } finally {
        inFlight = false
        if (!disposed) timer = window.setTimeout(() => { void refresh() }, 5000)
      }
    }
    void refresh()
    return () => { disposed = true; if (timer) window.clearTimeout(timer) }
  }, [missions])

  useEffect(() => {
    if (!selectedId) return
    const current = details[selectedId]
    if (current) return
    let disposed = false
    const loadDetail = async () => {
      try {
        const detail = await missionApi.get(selectedId)
        if (disposed) return
        setDetails(value => ({ ...value, [selectedId]: detail }))
        if (detail.farmId) {
          const [farm, zones, nodes] = await Promise.all([
            farmApi.get(detail.farmId),
            zoneApi.list(detail.farmId),
            sensorNodeApi.list({ farmId: detail.farmId, pageSize: 100 }),
          ])
          if (!disposed) {
            setFarmData(value => ({ ...value, [detail.farmId!]: farm }))
            setZoneData(value => ({ ...value, [detail.farmId!]: zones }))
            setNodeData(value => ({ ...value, [detail.farmId!]: nodes }))
          }
        }
      } catch (cause) {
        if (!disposed) setError(getErrorMessage(cause))
      }
    }
    void loadDetail()
    return () => { disposed = true }
  }, [details, selectedId])

  const filteredMissions = missions.filter(item => !filter || item.status === filter)
  const selectedMission = details[selectedId] || missions.find(item => item.id === selectedId)
  const selectedTelemetry = selectedId ? telemetry[selectedId] : undefined
  const farm = selectedMission?.farmId ? farmData[selectedMission.farmId] : undefined
  const selectedFarmId = selectedMission?.farmId
  const zones = useMemo(() => selectedFarmId ? zoneData[selectedFarmId] || [] : [], [selectedFarmId, zoneData])
  const nodes = useMemo(() => selectedFarmId ? nodeData[selectedFarmId]?.items || [] : [], [selectedFarmId, nodeData])

  const mapModel = useMemo(() => {
    const waypoints = selectedMission?.waypoints || []
    const waypointPoints = waypoints.map((point, index) => ({
      id: `waypoint-${point.order ?? index + 1}`,
      lat: point.latitude,
      lng: point.longitude,
      popup: `Waypoint ${point.order ?? index + 1}${point.nodeIds?.length ? ` · ${point.nodeIds.length} Node` : ' · Bay qua'}`,
    }))
    const selectedNodeIds = new Set(selectedMission?.sensorNodeIds || [])
    const sensorPoints = nodes.filter(node => selectedNodeIds.has(node.nodeId) && node.lat != null && node.lng != null).map(node => ({
      id: `node-${node.nodeId}`,
      lat: node.lat!,
      lng: node.lng!,
      popup: `Sensor Node: ${node.name}`,
    }))
    const flightPoint = selectedTelemetry ? [{
      id: `uav-${selectedTelemetry.missionId}`,
      lat: selectedTelemetry.latitude,
      lng: selectedTelemetry.longitude,
      heading: selectedTelemetry.headingDeg,
      kind: 'uav' as const,
      label: selectedMission?.uavName || selectedMission?.uavId || 'UAV',
      status: selectedTelemetry.flightStatus,
      timestamp: selectedTelemetry.timestamp,
      popup: `UAV · ${flightStatusLabel[selectedTelemetry.flightStatus] || selectedTelemetry.flightStatus}`,
    }] : activeStatuses.has(selectedMission?.status || '') && waypointPoints[0] ? [{
      id: `uav-${selectedMission!.id}`,
      lat: waypointPoints[0].lat,
      lng: waypointPoints[0].lng,
      kind: 'uav' as const,
      label: selectedMission?.uavName || selectedMission?.uavId || 'UAV',
      status: 'Chờ Telemetry',
      popup: 'UAV · Đang chờ vị trí Telemetry đầu tiên (điểm Home)',
    }] : []
    const farmBoundary = farm ? readBoundary(farm) : undefined
    const boundaryPolygons = [
      ...(farmBoundary ? [leafletRings(farmBoundary)[0]] : []),
      ...zones.flatMap(zone => { const boundary = readBoundary(zone); return boundary ? [leafletRings(boundary)[0]] : [] }),
    ]
    const allPoints = [...waypointPoints, ...sensorPoints, ...flightPoint]
    const currentSeq = selectedTelemetry?.currentWaypointSeq
    const completedPath = currentSeq == null ? [] : waypointPoints
      .filter(point => Number(point.id.replace('waypoint-', '')) <= currentSeq)
      .map(point => [point.lat, point.lng] as [number, number])
    const remainingPath = currentSeq == null ? [] : [
      ...(selectedTelemetry ? [[selectedTelemetry.latitude, selectedTelemetry.longitude] as [number, number]] : []),
      ...waypointPoints
        .filter(point => Number(point.id.replace('waypoint-', '')) > currentSeq)
        .map(point => [point.lat, point.lng] as [number, number]),
    ]
    const center = selectedTelemetry ? [selectedTelemetry.latitude, selectedTelemetry.longitude] as [number, number]
      : waypointPoints[0] ? [waypointPoints[0].lat, waypointPoints[0].lng] as [number, number]
        : [10.76, 106.66] as [number, number]
    return { points: allPoints, path: waypointPoints.map(point => [point.lat, point.lng] as [number, number]), completedPath, remainingPath, polygons: boundaryPolygons, center }
  }, [farm, nodes, selectedMission, selectedTelemetry, zones])

  const runningCount = missions.filter(item => activeStatuses.has(item.status)).length
  const telemetryCount = Object.keys(telemetry).length

  return (
    <div>
      <PageHeader title="Giám sát chuyến bay" description="Theo dõi vị trí UAV và tiến độ Mission từ Telemetry thực tế." />
      <ErrorBox message={error} />
      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Tổng số UAV/Mission" value={String(missions.length)} />
        <StatCard label="Mission đang chạy" value={String(runningCount)} />
        <StatCard label="Telemetry đang nhận" value={`${telemetryCount}/${runningCount}`} />
        <StatCard label="Trạng thái kết nối" value={runningCount === 0 ? 'Không có Mission chạy' : telemetryCount === runningCount ? 'Đang kết nối' : 'Thiếu dữ liệu'} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[18rem_1fr]">
        <Card className="space-y-3">
          <Select label="Lọc trạng thái" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="">Tất cả trạng thái</option>
            <option value="running">Đang chạy</option>
            <option value="planned">Đã lập kế hoạch</option>
            <option value="completed">Đã hoàn thành</option>
            <option value="failed">Thất bại</option>
            <option value="cancelled">Đã hủy</option>
          </Select>
          <Select label="Mission đang xem" value={selectedId} onChange={event => setSelectedId(event.target.value)}>
            <option value="">Chọn Mission</option>
            {filteredMissions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
          {filteredMissions.length === 0 && <Empty text="Không có Mission phù hợp." />}
          <div className="space-y-2">
            {filteredMissions.map(item => {
              const snapshot = telemetry[item.id]
              return <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`w-full rounded-xl border p-3 text-left ${selectedId === item.id ? 'border-brand bg-brand-soft' : 'border-line'}`}>
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{item.name}</span>{missionBadge(item.status)}</div>
                <p className="mt-1 text-xs text-muted">{item.uavName || item.uavId || 'Chưa có UAV'}</p>
                <p className="text-xs text-muted">{snapshot ? flightStatusLabel[snapshot.flightStatus] || snapshot.flightStatus : telemetryErrors[item.id] ? 'Chưa có Telemetry' : 'Đang tải Telemetry…'}</p>
              </button>
            })}
          </div>
        </Card>
        <div className="space-y-4">
          {loading ? <Card>Đang tải Mission…</Card> : !selectedMission ? <Card><Empty text="Chọn Mission để theo dõi." /></Card> : <>
            <Card className="grid gap-3 sm:grid-cols-4">
              <div><p className="text-xs text-muted">Mission</p><p className="font-medium">{selectedMission.name}</p></div>
              <div><p className="text-xs text-muted">UAV / Farm</p><p className="font-medium">{selectedMission.uavName || selectedMission.uavId || '—'} · {selectedMission.farmName || selectedMission.farmId || '—'}</p></div>
              <div><p className="text-xs text-muted">Flight Status</p><p className="font-medium">{selectedTelemetry ? flightStatusLabel[selectedTelemetry.flightStatus] || selectedTelemetry.flightStatus : 'Chưa có Telemetry'}</p></div>
              <div><p className="text-xs text-muted">Waypoint</p><p className="font-medium">{selectedTelemetry?.currentWaypointSeq ?? '—'} → {selectedTelemetry?.targetWaypointSeq ?? '—'}</p></div>
            </Card>
            <MapView center={mapModel.center} points={mapModel.points} polygons={mapModel.polygons} path={mapModel.path} completedPath={mapModel.completedPath} remainingPath={mapModel.remainingPath} height={560} />
            <Card className="grid gap-3 sm:grid-cols-4">
              <div><p className="text-xs text-muted">Latitude / Longitude</p><p className="font-medium">{selectedTelemetry ? `${formatNumber(selectedTelemetry.latitude)}, ${formatNumber(selectedTelemetry.longitude)}` : 'Chưa có dữ liệu'}</p></div>
              <div><p className="text-xs text-muted">Độ cao / Tốc độ</p><p className="font-medium">{selectedTelemetry ? `${formatNumber(selectedTelemetry.altitudeM, ' m')} / ${formatNumber(selectedTelemetry.speedMps, ' m/s')}` : 'Chưa có dữ liệu'}</p></div>
              <div><p className="text-xs text-muted">Hướng / Pin</p><p className="font-medium">{selectedTelemetry ? `${formatNumber(selectedTelemetry.headingDeg, '°')} / ${formatNumber(selectedTelemetry.batteryPercent, '%')}` : 'Chưa có dữ liệu'}</p></div>
              <div><p className="text-xs text-muted">Cập nhật gần nhất</p><p className="font-medium">{selectedTelemetry ? new Date(selectedTelemetry.timestamp).toLocaleString('vi-VN') : 'Chưa có dữ liệu'}</p></div>
            </Card>
          </>}
        </div>
      </div>
    </div>
  )
}
