import { useEffect, useState } from 'react'
import { dashboardApi } from '../../api/dashboardApi'
import { missionApi } from '../../api/operator/missionApi'
import { uavApi } from '../../api/farm-device/uavApi'
import { getErrorMessage } from '../../api/errorHandler'
import type { Mission, Uav } from '../../types'
import type { FarmSummary, MissionSummary } from '../../types/dashboard'
import { Card, Empty, ErrorBox, PageHeader, StatCard, Table, missionBadge } from '../../components/Ui'
import { formatDate } from '../../helpers'

type Load<T> = { data: T | null; loading: boolean; error: string }
const initial = <T,>(): Load<T> => ({ data: null, loading: true, error: '' })
const display = (value: number | undefined, loading: boolean) => loading ? 'Đang tải…' : value ?? '—'

export function OperatorDashboardPage() {
  const [farm, setFarm] = useState<Load<FarmSummary>>(initial)
  const [summary, setSummary] = useState<Load<MissionSummary>>(initial)
  const [missions, setMissions] = useState<Load<Mission[]>>(initial)
  const [uavs, setUavs] = useState<Load<Uav[]>>(initial)

  useEffect(() => {
    const controller = new AbortController()
    let live = true
    const run = <T,>(promise: Promise<T>, setter: (value: Load<T>) => void) =>
      promise.then((data) => { if (live) setter({ data, loading: false, error: '' }) })
        .catch((error: unknown) => { if (live) setter({ data: null, loading: false, error: getErrorMessage(error) }) })
    run(dashboardApi.farmSummary(undefined, controller.signal), setFarm)
    run(dashboardApi.missionSummary(undefined, controller.signal), setSummary)
    run(missionApi.recent({ size: 8 }, controller.signal), setMissions)
    run(uavApi.list(), setUavs)
    return () => { live = false; controller.abort() }
  }, [])

  const names = new Map((uavs.data ?? []).map((item) => [item.id, item.name || item.code]))
  return <div>
    <PageHeader title="Tổng quan vận hành" description="Tổng quan về thiết bị và các nhiệm vụ thu thập dữ liệu. Bảng điều khiển này không có chức năng điều khiển chuyến bay." />
    <ErrorBox message={farm.error && `Thống kê thiết bị: ${farm.error}`} />
    <ErrorBox message={summary.error && `Thống kê nhiệm vụ: ${summary.error}`} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Nút cảm biến" value={display(farm.data?.sensorNodes.total, farm.loading)} />
      <StatCard label="Thiết bị bay UAV" value={display(farm.data?.uavs.total, farm.loading)} />
      <StatCard label="Bộ thu" value={display(farm.data?.gateways.total, farm.loading)} />
      <StatCard label="Nhiệm vụ đang thực hiện" value={display(summary.data?.running, summary.loading)} />
    </div>
    <Card className="mt-4"><h3 className="mb-3 font-medium">Nhiệm vụ gần đây</h3>
      <ErrorBox message={missions.error} /><ErrorBox message={uavs.error && `Tên UAV: ${uavs.error}`} />
      {missions.loading ? <p className="text-sm text-muted">Đang tải…</p> : !missions.error && !missions.data?.length ? <Empty text="Chưa có nhiệm vụ." /> : null}
      {missions.data?.length ? <Table headers={['Nhiệm vụ', 'Trạng thái', 'UAV', 'Thời gian']}>{missions.data.map((item) => <tr key={item.id}>
        <td className="px-3 py-2">{item.name}</td><td className="px-3 py-2">{missionBadge(item.status)}</td>
        <td className="px-3 py-2">{names.get(item.uavId ?? '') ?? (uavs.error ? 'Không tải được tên' : uavs.loading ? 'Đang tải…' : item.uavId ?? '—')}</td>
        <td className="px-3 py-2">{formatDate(item.scheduledAt)}</td>
      </tr>)}</Table> : null}
    </Card>
  </div>
}
