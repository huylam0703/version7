import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { farmApi } from '../../api/farm-device/farmApi'
import { zoneApi } from '../../api/farm-device/zoneApi'
import { uavApi } from '../../api/farm-device/uavApi'
import { gatewayApi } from '../../api/farm-device/gatewayApi'
import { sensorApi } from '../../api/operator/sensorApi'
import { getErrorMessage, missionApi } from '../../api'
import { missionCreateError, missionReferenceProblems } from '../../api/operator/missionErrors'
import { SENSOR_TYPE_LABEL, type Farm, type Gateway, type SensorNode, type Uav, type Zone } from '../../types'
import { Button, Card, ErrorBox, Input, PageHeader, Select } from '../../components/Ui'
import { FarmZoneMap } from '../../components/FarmZoneMap'
import { containsCenter, defaultFarmMapCenter, isCoordinate, namedBoundary, type Coordinates } from '../../utils/farmZoneGeometry'

import { parseVietnamDateTime, toUtcISOString } from '../../helpers'

type MissionForm = { name: string; farmId: string; uavId: string; gatewayId: string; plannedAt: string; sensorNodeIds: string[] }
type DraftWaypoint = { id: string; latitude: number; longitude: number; nodeIds: string[]; kind: 'node' | 'free' | 'home' | 'return' }

const nodeStatusLabel: Record<string, string> = { online: 'Đang hoạt động', offline: 'Ngừng hoạt động', maintenance: 'Đang bảo trì', lost: 'Mất liên lạc' }
const sameId = (a?: string, b?: string) => a?.trim().toLowerCase() === b?.trim().toLowerCase()

export function CreateMissionPage() {
  const navigate = useNavigate()
  const [farms, setFarms] = useState<Farm[]>([])
  const [farm, setFarm] = useState<Farm | null>(null)
  const [nodes, setNodes] = useState<SensorNode[]>([])
  const [zones, setZones] = useState<Zone[]>([])
  const [uavs, setUavs] = useState<Uav[]>([])
  const [gateways, setGateways] = useState<Gateway[]>([])
  const [freeWaypoints, setFreeWaypoints] = useState<Record<string, DraftWaypoint>>({})
  const [nodeWaypointLocations, setNodeWaypointLocations] = useState<Record<string, Coordinates>>({})
  const [routeIds, setRouteIds] = useState<string[]>([])
  const [mapMode, setMapMode] = useState<'free' | null>(null)
  const [zoneFilter, setZoneFilter] = useState('')
  const [error, setError] = useState('')
  const [loadingFarmData, setLoadingFarmData] = useState(false)
  const [loadingGateways, setLoadingGateways] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [referenceReloadError, setReferenceReloadError] = useState('')
  const [deviceError, setDeviceError] = useState('')
  const [gatewayError, setGatewayError] = useState('')
  const submitLock = useRef(false)
  const mounted = useRef(true)
  const farmRequest = useRef(0)
  const gatewayRequest = useRef(0)
  const freeSequence = useRef(0)
  const [form, setForm] = useState<MissionForm>({ name: '', farmId: '', uavId: '', gatewayId: '', plannedAt: '', sensorNodeIds: [] })

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => { farmApi.list().then(data => { if (mounted.current) setFarms(data.filter(item => item.isActive !== false)) }).catch(e => { if (mounted.current) setError(getErrorMessage(e)) }) }, [])
  useEffect(() => {
    const request = ++farmRequest.current
    if (!form.farmId) return
    Promise.all([farmApi.get(form.farmId), zoneApi.list(form.farmId), sensorApi.list({ farmId: form.farmId }), uavApi.list(form.farmId)])
      .then(([farmData, zoneData, nodeData, uavData]) => { if (mounted.current && request === farmRequest.current) { setFarm(farmData); setZones(zoneData); setNodes(nodeData.map(node => ({ ...node, zoneName: zoneData.find(zone => sameId(zone.id, node.zoneId))?.name }))); setUavs(uavData); setDeviceError('') } })
      .catch(e => { if (mounted.current && request === farmRequest.current) { setDeviceError(getErrorMessage(e)); setError(getErrorMessage(e)) } })
      .finally(() => { if (mounted.current && request === farmRequest.current) setLoadingFarmData(false) })
  }, [form.farmId])
  useEffect(() => {
    const request = ++gatewayRequest.current
    if (!form.uavId) return
    gatewayApi.list(form.uavId).then(data => { if (mounted.current && request === gatewayRequest.current) { setGateways(data); setGatewayError('') } }).catch(e => { if (mounted.current && request === gatewayRequest.current) { setGatewayError(getErrorMessage(e)); setError(getErrorMessage(e)) } }).finally(() => { if (mounted.current && request === gatewayRequest.current) setLoadingGateways(false) })
  }, [form.uavId])

  const selectedNodes = useMemo(() => form.sensorNodeIds.map(id => nodes.find(node => node.id === id)).filter((node): node is SensorNode => !!node), [form.sensorNodeIds, nodes])
  const selectedUav = uavs.find(item => item.id === form.uavId)
  const home: Coordinates | undefined = selectedUav && isCoordinate(selectedUav.homeLat, selectedUav.homeLng)
    ? [selectedUav.homeLat!, selectedUav.homeLng!]
    : undefined
  const visibleNodes = nodes.filter(node => !zoneFilter || sameId(node.zoneId, zoneFilter))
  const nodeWaypoints = useMemo(() => Object.fromEntries(selectedNodes.filter(node => isCoordinate(node.latitude, node.longitude)).map(node => { const point = nodeWaypointLocations[node.id] || [node.latitude as number, node.longitude as number] as Coordinates; return [`node-${node.id}`, { id: `node-${node.id}`, latitude: point[0], longitude: point[1], nodeIds: [node.id], kind: 'node' as const }] })) as Record<string, DraftWaypoint>, [selectedNodes, nodeWaypointLocations])
  const middleWaypoints = routeIds.map(id => nodeWaypoints[id] || freeWaypoints[id]).filter((item): item is DraftWaypoint => !!item)
  const routeWaypoints: DraftWaypoint[] = home ? [{ id: 'home', latitude: home[0], longitude: home[1], nodeIds: [], kind: 'home' }, ...middleWaypoints, { id: 'return', latitude: home[0], longitude: home[1], nodeIds: [], kind: 'return' }] : middleWaypoints
  const waypointOrder = Object.fromEntries(routeWaypoints.map((waypoint, index) => [waypoint.id, index + 1]))
  const farmBoundary = farm ? namedBoundary(farm) : undefined
  const zoneBoundaries = zones.flatMap(zone => { const boundary = namedBoundary(zone); return boundary ? [boundary] : [] })
  const mapCenter: Coordinates = isCoordinate(farm?.latitude, farm?.longitude) ? [farm!.latitude!, farm!.longitude!] : defaultFarmMapCenter
  const mapPoints = [...nodes.filter(node => !form.sensorNodeIds.includes(node.id) && isCoordinate(node.latitude, node.longitude)).map(node => ({ id: `node-${node.id}`, lat: node.latitude!, lng: node.longitude!, kind: 'node' as const, popup: `${node.name} · ${node.zoneName || node.code}` })), ...routeWaypoints.map(waypoint => ({ id: waypoint.id, lat: waypoint.latitude, lng: waypoint.longitude, kind: waypoint.kind, draggable: waypoint.kind !== 'home' && waypoint.kind !== 'return', popup: waypoint.kind === 'home' ? 'Điểm xuất phát (Home cố định của UAV)' : waypoint.kind === 'return' ? 'Tự động quay về Home' : waypoint.kind === 'free' ? 'Waypoint bay qua' : undefined }))]

  function pointIsValid(point: Coordinates) { return isCoordinate(point[0], point[1]) && (!farmBoundary || containsCenter(farmBoundary.polygon, point)) }
  function toggleNode(id: string) { setForm(current => { const selected = current.sensorNodeIds.includes(id); setRouteIds(ids => selected ? ids.filter(routeId => routeId !== `node-${id}`) : [...ids, `node-${id}`]); return { ...current, sensorNodeIds: selected ? current.sensorNodeIds.filter(nodeId => nodeId !== id) : [...current.sensorNodeIds, id] } }) }
  function addFreeWaypoint(point: Coordinates) { if (!pointIsValid(point)) return setError('Waypoint phải nằm trong ranh giới trang trại.'); const id = `free-${++freeSequence.current}`; setFreeWaypoints(current => ({ ...current, [id]: { id, latitude: point[0], longitude: point[1], nodeIds: [], kind: 'free' } })); setRouteIds(current => [...current, id]); setMapMode(null); setError('') }
  function moveWaypoint(id: string, delta: number) { setRouteIds(current => { const index = current.indexOf(id); const next = index + delta; if (index < 0 || next < 0 || next >= current.length) return current; const result = [...current]; [result[index], result[next]] = [result[next], result[index]]; return result }) }
  function removeWaypoint(id: string) { if (id.startsWith('node-')) return toggleNode(id.slice(5)); setFreeWaypoints(current => { const next = { ...current }; delete next[id]; return next }); setRouteIds(current => current.filter(item => item !== id)) }
  function dragWaypoint(id: string, point: Coordinates) { if (!pointIsValid(point) || id === 'home' || id === 'return') return; if (id.startsWith('node-')) return setNodeWaypointLocations(current => ({ ...current, [id.slice(5)]: point })); if (id.startsWith('free-')) setFreeWaypoints(current => ({ ...current, [id]: { ...current[id], latitude: point[0], longitude: point[1] } })) }

  async function reloadReferences() {
    const farmVersion = ++farmRequest.current
    const gatewayVersion = ++gatewayRequest.current
    try {
      const [freshFarms, freshZones, freshNodes, freshUavs, freshGateways] = await Promise.all([
        farmApi.list(), zoneApi.list(form.farmId), sensorApi.list({ farmId: form.farmId }),
        uavApi.list(form.farmId), gatewayApi.list(form.uavId),
      ])
      if (!mounted.current || farmVersion !== farmRequest.current || gatewayVersion !== gatewayRequest.current) return
      const freshFarm = freshFarms.find(item => sameId(item.id, form.farmId) && item.isActive !== false)
      const freshUav = freshFarm && freshUavs.find(item => sameId(item.id, form.uavId) && sameId(item.farmId, form.farmId) && item.status === 'ready')
      const freshGateway = freshUav && freshGateways.find(item => sameId(item.id, form.gatewayId) && sameId(item.uavId, freshUav.id) && item.status === 'ready')
      const validNodes = new Set(freshNodes.filter(node => freshFarm && sameId(node.farmId, form.farmId) && node.status === 'online' && isCoordinate(node.latitude, node.longitude) && freshZones.some(zone => sameId(zone.id, node.zoneId))).map(node => node.id))
      setFarms(freshFarms.filter(item => item.isActive !== false))
      setFarm(freshFarm || null)
      setZones(freshFarm ? freshZones : [])
      setNodes(freshFarm ? freshNodes.map(node => ({ ...node, zoneName: freshZones.find(zone => sameId(zone.id, node.zoneId))?.name })) : [])
      setUavs(freshFarm ? freshUavs : [])
      setGateways(freshUav ? freshGateways : [])
      setForm(current => ({ ...current, farmId: freshFarm ? current.farmId : '', uavId: freshUav ? current.uavId : '', gatewayId: freshGateway ? current.gatewayId : '', sensorNodeIds: current.sensorNodeIds.filter(nodeId => validNodes.has(nodeId)) }))
      setRouteIds(current => current.filter(routeId => !routeId.startsWith('node-') || validNodes.has(routeId.slice(5))))
      setZoneFilter(current => freshZones.some(zone => sameId(zone.id, current)) ? current : '')
      setReferenceReloadError('')
      setDeviceError('')
      setGatewayError('')
    } catch (cause) {
      if (mounted.current && farmVersion === farmRequest.current && gatewayVersion === gatewayRequest.current) {
        setReferenceReloadError(`Không tải lại được danh sách thiết bị. ${getErrorMessage(cause)} Vui lòng tải lại thiết bị trước khi tạo nhiệm vụ.`)
      }
    }
  }

  async function retryReferences() {
    if (submitLock.current) return
    submitLock.current = true
    setSubmitting(true)
    try { await reloadReferences() } finally { submitLock.current = false; if (mounted.current) setSubmitting(false) }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (submitLock.current || loadingFarmData || loadingGateways || referenceReloadError || deviceError || gatewayError) return
    setError('')
    if (!form.name.trim()) return setError('Vui lòng nhập tên nhiệm vụ.')
    if (!farm || !form.uavId || !form.gatewayId) return setError('Vui lòng chọn trang trại, UAV và Gateway hợp lệ.')
    if (!home) return setError('UAV chưa có điểm Home. Vui lòng thiết lập Home trong Quản lý UAV trước khi tạo nhiệm vụ.')
    if (!selectedNodes.length) return setError('Vui lòng chọn ít nhất một nút cảm biến.')
    const missing = selectedNodes.find(node => !isCoordinate(node.latitude, node.longitude)); if (missing) return setError(`Nút ${missing.name} chưa có tọa độ nên không thể tạo waypoint.`)
    if (selectedNodes.some(node => node.status !== 'online')) return setError('Chỉ có thể chọn nút cảm biến đang hoạt động (ACTIVE).')
    if (form.plannedAt && (!Number.isFinite(parseVietnamDateTime(form.plannedAt)) || parseVietnamDateTime(form.plannedAt) <= Date.now())) return setError('Thời gian dự kiến phải ở tương lai.')
    submitLock.current = true
    setSubmitting(true)
    try {
      const created = await missionApi.create({ name: form.name.trim(), farmId: form.farmId, uavId: form.uavId, gatewayId: form.gatewayId, scheduledAt: form.plannedAt ? toUtcISOString(form.plannedAt) : undefined, sensorNodeIds: selectedNodes.map(node => node.id), waypoints: routeWaypoints.map(waypoint => ({ latitude: waypoint.latitude, longitude: waypoint.longitude, nodeIds: waypoint.nodeIds })) })
      if (mounted.current) navigate(`/missions/${created.id}`)
    } catch (cause) {
      if (!mounted.current) return
      setError(missionCreateError(cause))
      if (missionReferenceProblems(cause).length) await reloadReferences()
    } finally {
      submitLock.current = false
      if (mounted.current) setSubmitting(false)
    }
  }

  return <div>
    <PageHeader title="Tạo nhiệm vụ thu thập dữ liệu" description="Chọn node cảm biến và waypoint bay qua. UAV xuất phát và tự quay về Home đã lưu trong cấu hình UAV." />
    <ErrorBox message={error} />
    <ErrorBox message={referenceReloadError} />
    {(referenceReloadError || deviceError || gatewayError) && <Button type="button" variant="outline" disabled={submitting} onClick={() => { void retryReferences() }}>Tải lại thiết bị</Button>}
    <form className="grid gap-4 xl:grid-cols-[minmax(340px,0.85fr)_minmax(0,1.5fr)]" onSubmit={onSubmit}>
      <fieldset disabled={submitting} className="contents">
      <Card className="space-y-4">
        <Input label="Tên nhiệm vụ" value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} maxLength={150} required />
        <Select label="Trang trại" value={form.farmId} onChange={event => { farmRequest.current++; setFarm(null); setNodes([]); setZones([]); setUavs([]); setGateways([]); setFreeWaypoints({}); setNodeWaypointLocations({}); setRouteIds([]); setMapMode(null); setZoneFilter(''); setLoadingFarmData(!!event.target.value); setForm(current => ({ ...current, farmId: event.target.value, uavId: '', gatewayId: '', sensorNodeIds: [] })) }} required><option value="">Chọn trang trại</option>{farms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
        <Select label="UAV (chỉ UAV sẵn sàng)" value={form.uavId} onChange={event => { setGateways([]); setMapMode(null); setLoadingGateways(!!event.target.value); setForm(current => ({ ...current, uavId: event.target.value, gatewayId: '' })) }} disabled={!form.farmId || loadingFarmData} required><option value="">{loadingFarmData ? 'Đang tải UAV…' : deviceError ? 'Không tải được UAV' : 'Chọn UAV'}</option>{uavs.filter(item => item.status === 'ready').map(item => <option key={item.id} value={item.id}>{item.name} · {item.code} · Sẵn sàng</option>)}</Select>
        {form.uavId && <p className="-mt-2 text-xs text-muted">{home ? `Home UAV: ${home[0].toFixed(6)}, ${home[1].toFixed(6)} · lộ trình tự thêm điểm xuất phát và quay về.` : 'UAV này chưa có Home. Hãy thiết lập trong Quản lý UAV.'}</p>}
        <Select label="Gateway (đã gắn với UAV, trạng thái sẵn sàng)" value={form.gatewayId} onChange={event => setForm(current => ({ ...current, gatewayId: event.target.value }))} disabled={!form.uavId || loadingGateways} required><option value="">{!form.uavId ? 'Chọn UAV trước' : loadingGateways ? 'Đang tải Gateway…' : gatewayError ? 'Không tải được Gateway' : 'Chọn Gateway'}</option>{gateways.filter(item => item.status === 'ready' && item.uavId === form.uavId).map(item => <option key={item.id} value={item.id}>{item.name} · {item.code} · Sẵn sàng</option>)}</Select>
        <Input label="Thời gian dự kiến — giờ Việt Nam UTC+7 (không bắt buộc)" type="datetime-local" value={form.plannedAt} onChange={event => setForm(current => ({ ...current, plannedAt: event.target.value }))} />
        <div><div className="mb-2 flex items-center justify-between gap-2"><p className="text-sm font-medium">Node và waypoint ({routeWaypoints.length})</p><Select aria-label="Lọc node theo phân khu" value={zoneFilter} onChange={event => setZoneFilter(event.target.value)} disabled={!form.farmId}><option value="">Tất cả phân khu</option>{zones.map(zone => <option key={zone.id} value={zone.id}>{zone.name}</option>)}</Select></div><div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-line p-3">{!form.farmId ? <p className="text-sm text-muted">Chọn trang trại để tải node.</p> : loadingFarmData ? <p className="text-sm text-muted">Đang tải phân khu và cảm biến…</p> : deviceError ? <p className="text-sm text-red-600">Không tải được danh sách thiết bị. Vui lòng tải lại thiết bị.</p> : visibleNodes.length === 0 ? <p className="text-sm text-muted">Không có node trong phân khu này.</p> : visibleNodes.map(node => <label key={node.id} className="flex cursor-pointer items-start gap-2 rounded-md p-1 text-sm hover:bg-surface-muted"><input className="mt-1" type="checkbox" checked={form.sensorNodeIds.includes(node.id)} onChange={() => toggleNode(node.id)} /><span className="min-w-0 flex-1"><span className="block font-medium">{node.name} <span className="font-normal text-muted">({node.code})</span></span><span className="block text-xs text-muted">{node.zoneName || 'Chưa rõ phân khu'} · {SENSOR_TYPE_LABEL[node.sensorType]} · {nodeStatusLabel[node.status]} · {isCoordinate(node.latitude, node.longitude) ? `${node.latitude}, ${node.longitude}` : 'Thiếu tọa độ'}</span></span></label>)}</div></div>
        <div><p className="mb-2 text-sm font-medium">Lộ trình waypoint</p><ol className="space-y-1">{routeWaypoints.map((waypoint, index) => <li key={waypoint.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-white">{index + 1}</span><span className="min-w-0 flex-1 truncate">{waypoint.kind === 'home' ? 'Home · điểm xuất phát' : waypoint.kind === 'return' ? 'Return · tự động quay về' : waypoint.kind === 'free' ? 'Waypoint bay qua' : selectedNodes.find(node => node.id === waypoint.nodeIds[0])?.name || 'Node'}</span>{waypoint.kind !== 'home' && waypoint.kind !== 'return' && <><Button type="button" variant="outline" disabled={index === 1 || (!home && index === 0)} onClick={() => moveWaypoint(waypoint.id, -1)}>↑</Button><Button type="button" variant="outline" disabled={index === routeWaypoints.length - 1 - (home ? 1 : 0)} onClick={() => moveWaypoint(waypoint.id, 1)}>↓</Button><Button type="button" variant="outline" onClick={() => removeWaypoint(waypoint.id)}>Bỏ</Button></>}</li>)}</ol></div>
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={submitting || loadingFarmData || loadingGateways}>{submitting ? 'Đang tạo…' : 'Tạo nhiệm vụ'}</Button><Button type="button" variant="outline" onClick={() => navigate('/missions')}>Hủy</Button></div>
      </Card>
        <Card className="space-y-3"><div><h2 className="font-medium">Bản đồ và tuyến waypoint</h2><p className="text-sm text-muted">Home và Return lấy cùng tọa độ Home cố định của UAV; Home luôn đầu tuyến, Return luôn cuối tuyến.</p></div><div className="flex flex-wrap gap-2"><Button type="button" variant={mapMode === 'free' ? 'primary' : 'outline'} disabled={!form.farmId} onClick={() => setMapMode(mapMode === 'free' ? null : 'free')}>{mapMode === 'free' ? 'Hủy thêm waypoint' : 'Thêm waypoint bay qua'}</Button><span className="self-center text-xs text-muted">{mapMode ? 'Nhấn vào vị trí hợp lệ trên bản đồ.' : 'Có thể kéo marker waypoint để chỉnh vị trí; Home cố định theo UAV.'}</span></div><FarmZoneMap center={home || mapCenter} destination={home ? { point: home } : form.farmId ? { point: mapCenter } : undefined} fitBoundary={farmBoundary?.polygon} farm={farmBoundary} zones={zoneBoundaries} points={mapPoints} waypointOrder={waypointOrder} onPointClick={id => id.startsWith('node-') && toggleNode(id.slice(5))} onPointDrag={dragWaypoint} mapClickEnabled={mapMode === 'free'} onMapClick={addFreeWaypoint} height={560} /><div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"><span className="text-orange-700">● Node thu thập</span><span className="text-blue-700">● Waypoint bay qua</span><span className="text-violet-700">● Home</span><span className="text-red-700">● Return</span></div></Card>
      </fieldset>
    </form>
  </div>
}
