import { useEffect, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { farmApi } from '../../api/farm-device/farmApi'
import { dashboardApi, type ChartSeries } from '../../api/dashboardApi'
import { alertApi } from '../../api/alert/alertApi'
import { missionApi } from '../../api/operator/missionApi'
import { getErrorMessage } from '../../api/errorHandler'
import type { AlertItem, Farm, Mission } from '../../types'
import type { FarmSummary, MissionSummary } from '../../types/dashboard'
import type { AlertSummary } from '../../types/alert'
import { Card, Empty, ErrorBox, PageHeader, Select, StatCard, Table, alertBadge, missionBadge } from '../../components/Ui'
import { formatDate } from '../../helpers'
import { AlertContent } from '../../components/AlertContent'
import { useAlertMissionNames } from '../../hooks/useAlertMissionNames'
import { alertMissionId } from '../../utils/alertPresentation'

type Load<T> = { data: T | null; loading: boolean; error: string }
const initial = <T,>(): Load<T> => ({ data: null, loading: true, error: '' })
const failed = <T,>(reason: unknown): Load<T> => ({ data: null, loading: false, error: getErrorMessage(reason) })
const succeeded = <T,>(data: T): Load<T> => ({ data, loading: false, error: '' })
const display = (value: number | undefined, loading: boolean) => loading ? 'Đang tải…' : value ?? '—'
const PIE_COLORS = ['#0f766e', '#a8a29e', '#d97706', '#dc2626']
const statuses = ['ACTIVE', 'INACTIVE', 'MAINTENANCE', 'LOST'] as const
const labels = ['Hoạt động', 'Không hoạt động', 'Bảo trì', 'Mất tín hiệu']
type Range = '24h' | '7d' | '30d'

const missionStatusMessage = /^Mission ([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})( ended with status .+)$/i

async function loadRecentAlerts(farmId: string | undefined, signal: AbortSignal): Promise<AlertItem[]> {
  const alerts = await alertApi.recent(farmId, signal)
  const rows = alerts.map((alert) => {
    const match = alert.message?.match(missionStatusMessage)
    return { alert, missionId: match ? alert.missionId ?? match[1] : undefined, statusMessage: match?.[2] }
  })
  const missionIds = new Set(rows.flatMap(({ missionId }) => missionId ? [missionId] : []))
  const missionNames = new Map(await Promise.all([...missionIds].map(async (id) => {
    const mission = await missionApi.get(id, signal).catch(() => undefined)
    return [id, mission?.name?.trim()] as const
  })))

  return rows.map(({ alert, missionId, statusMessage }) => {
    if (!missionId) return alert
    const name = missionNames.get(missionId) || 'không rõ tên'
    return { ...alert, message: `Mission ${name}${statusMessage}` }
  })
}

function SensorChart({ title, state, color }: { title: string; state: Load<ChartSeries>; color: string }) {
  return <>
    <h3 className="mb-3 font-medium">{title}{state.data?.unit ? ` (${state.data.unit})` : ''}</h3>
    <ErrorBox message={state.error} />
    {state.loading ? <p className="text-sm text-muted">Đang tải biểu đồ…</p> : null}
    {!state.loading && !state.error && !state.data?.points.length ? <Empty text="Chưa có dữ liệu cảm biến." /> : null}
    {!state.loading && !state.error && state.data?.points.length ? <div className="h-48"><ResponsiveContainer>
      <LineChart data={state.data.points}><XAxis dataKey="time" hide /><YAxis /><Tooltip labelFormatter={(value) => formatDate(String(value))} />
        <Line type="monotone" dataKey="value" name={title} stroke={color} strokeWidth={2} dot={false} connectNulls={false} />
      </LineChart>
    </ResponsiveContainer></div> : null}
  </>
}

export function DashboardPage() {
  const [farms, setFarms] = useState<Load<Farm[]>>(initial)
  const [farmId, setFarmId] = useState('')
  const [range, setRange] = useState<Range>('7d')
  const [farm, setFarm] = useState<Load<FarmSummary>>(initial)
  const [missionSummary, setMissionSummary] = useState<Load<MissionSummary>>(initial)
  const [alertSummary, setAlertSummary] = useState<Load<AlertSummary>>(initial)
  const [lastCollection, setLastCollection] = useState<Load<string | null>>(initial)
  const [alerts, setAlerts] = useState<Load<AlertItem[]>>(initial)
  const [missions, setMissions] = useState<Load<Mission[]>>(initial)
  const [charts, setCharts] = useState<Load<ChartSeries>[]>([initial(), initial(), initial()])
  const alertMissionNames = useAlertMissionNames(alerts.data ?? [], farmId)

  useEffect(() => {
    let live = true
    farmApi.list().then((data) => { if (live) setFarms(succeeded(data)) })
      .catch((error: unknown) => { if (live) setFarms(failed(error)) })
    return () => { live = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let live = true
    const selected = farmId || undefined
    setFarm(initial()); setMissionSummary(initial()); setAlertSummary(initial())
    setLastCollection(initial()); setAlerts(initial()); setMissions(initial())
    const run = <T,>(promise: Promise<T>, setter: (value: Load<T>) => void) =>
      promise.then((data) => { if (live) setter(succeeded(data)) })
        .catch((error: unknown) => { if (live) setter(failed(error)) })
    run(dashboardApi.farmSummary(selected, controller.signal), setFarm)
    run(dashboardApi.missionSummary(selected, controller.signal), setMissionSummary)
    run(dashboardApi.alertSummary(selected, controller.signal), setAlertSummary)
    run(dashboardApi.lastCollection(selected, controller.signal), setLastCollection)
    run(loadRecentAlerts(selected, controller.signal), setAlerts)
    run(missionApi.recent({ farmId: selected, size: 5 }, controller.signal), setMissions)
    return () => { live = false; controller.abort() }
  }, [farmId])

  useEffect(() => {
    const controller = new AbortController()
    let live = true
    setCharts([initial(), initial(), initial()])
    dashboardApi.charts(farmId || undefined, range, controller.signal).then((results) => {
      if (live) setCharts(results.map((result) => result.error ? failed(result.error) : result.data ? succeeded(result.data) : failed(new Error('Biểu đồ không có dữ liệu'))))
    }).catch((error: unknown) => { if (live) setCharts([failed(error), failed(error), failed(error)]) })
    return () => { live = false; controller.abort() }
  }, [farmId, range])

  const nodes = farm.data?.sensorNodes
  const distribution = statuses.map((status, index) => ({ name: labels[index], value: nodes?.byStatus[status] ?? 0 }))
  const names = new Map((farms.data ?? []).map((item) => [item.id, item.name]))
  return <div>
    <PageHeader title="Tổng quan trang trại" description="Tổng quan về trang trại, cảm biến, cảnh báo và nhiệm vụ thu thập dữ liệu bằng UAV." actions={<div className="flex gap-2">
      <Select value={farmId} onChange={(event) => setFarmId(event.target.value)}><option value="">Tất cả trang trại</option>
        {(farms.data ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
      <Select value={range} onChange={(event) => setRange(event.target.value as Range)}>
        <option value="24h">24 giờ qua (biểu đồ)</option><option value="7d">7 ngày qua (biểu đồ)</option><option value="30d">30 ngày qua (biểu đồ)</option>
      </Select>
    </div>} />
    <ErrorBox message={farms.error && `Danh sách trang trại: ${farms.error}`} />
    <ErrorBox message={farm.error && `Thống kê trang trại: ${farm.error}`} />
    <ErrorBox message={missionSummary.error && `Thống kê nhiệm vụ: ${missionSummary.error}`} />
    <ErrorBox message={alertSummary.error && `Thống kê cảnh báo: ${alertSummary.error}`} />
    <ErrorBox message={lastCollection.error && `Lần thu thập gần nhất: ${lastCollection.error}`} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Trang trại" value={display(farm.data?.farms.total, farm.loading)} />
      <StatCard label="Phân khu" value={display(farm.data?.zones.total, farm.loading)} />
      <StatCard label="Nút cảm biến" value={display(nodes?.total, farm.loading)} />
      <StatCard label="Cảm biến hoạt động" value={display(nodes?.byStatus.ACTIVE, farm.loading)} />
      <StatCard label="Cảm biến không hoạt động" value={display(nodes?.byStatus.INACTIVE, farm.loading)} />
      <StatCard label="Cảnh báo đang mở" value={display(alertSummary.data ? (alertSummary.data.byStatus.NEW ?? 0) + (alertSummary.data.byStatus.ACKNOWLEDGED ?? 0) : undefined, alertSummary.loading)} />
      <StatCard label="Nhiệm vụ UAV đang thực hiện" value={display(missionSummary.data?.running, missionSummary.loading)} />
      <StatCard label="Thu thập dữ liệu gần nhất" value={lastCollection.loading ? 'Đang tải…' : lastCollection.error ? '—' : lastCollection.data ? formatDate(lastCollection.data) : 'Chưa có dữ liệu thu thập'} />
    </div>
    <div className="mt-6 grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2"><SensorChart title="Nhiệt độ không khí" state={charts[0]} color="#c45c26" /></Card>
      <Card><h3 className="mb-3 font-medium">Trạng thái nút cảm biến</h3>
        {farm.loading ? <p className="text-sm text-muted">Đang tải…</p> : null}
        {!farm.loading && !farm.error && !nodes?.total ? <Empty text="Chưa có nút cảm biến." /> : null}
        {!farm.loading && !farm.error && nodes?.total ? <><div className="h-56"><ResponsiveContainer><PieChart>
          <Pie data={distribution} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70}>{distribution.map((item, index) => <Cell key={item.name} fill={PIE_COLORS[index]} />)}</Pie><Tooltip />
        </PieChart></ResponsiveContainer></div><div className="flex flex-wrap gap-2 text-xs text-muted">{distribution.map((item, index) => <span key={item.name} style={{ color: PIE_COLORS[index] }}>{item.name}: {item.value}</span>)}</div></> : null}
      </Card>
      <Card><SensorChart title="Độ ẩm đất" state={charts[1]} color="#1d4ed8" /></Card>
      <Card><SensorChart title="Độ ẩm không khí" state={charts[2]} color="#b45309" /></Card>
    </div>
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <Card><h3 className="mb-3 font-medium">Cảnh báo gần đây</h3><ErrorBox message={alerts.error} />
        {alerts.loading ? <p className="text-sm text-muted">Đang tải…</p> : !alerts.error && !alerts.data?.length ? <Empty text="Chưa có cảnh báo." /> : null}
        {alerts.data?.length ? <Table headers={['Cảnh báo', 'Mức độ', 'Thời gian']}>{alerts.data.map((item) => <tr key={item.id}>
          <td className="px-3 py-2"><AlertContent message={item.message} missionId={item.missionId} missionName={alertMissionNames[(alertMissionId(item.message, item.missionId) ?? '').toLowerCase()]} /></td><td className="px-3 py-2">{alertBadge(item.severity)}</td><td className="px-3 py-2">{formatDate(item.createdAt)}</td>
        </tr>)}</Table> : null}</Card>
      <Card><h3 className="mb-3 font-medium">Nhiệm vụ gần đây</h3><ErrorBox message={missions.error} />
        {missions.loading ? <p className="text-sm text-muted">Đang tải…</p> : !missions.error && !missions.data?.length ? <Empty text="Chưa có nhiệm vụ." /> : null}
        {missions.data?.length ? <Table headers={['Nhiệm vụ', 'Trạng thái', 'Trang trại']}>{missions.data.map((item) => <tr key={item.id}>
          <td className="px-3 py-2">{item.name}</td><td className="px-3 py-2">{missionBadge(item.status)}</td>
          <td className="px-3 py-2">{names.get(item.farmId ?? '') ?? (farms.error ? 'Không tải được tên' : farms.loading ? 'Đang tải…' : item.farmId ?? '—')}</td>
        </tr>)}</Table> : null}</Card>
    </div>
  </div>
}
