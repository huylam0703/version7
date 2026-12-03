import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { useAuth } from '../../AuthContext'
import { alertApi } from '../../api/alert/alertApi'
import { farmApi } from '../../api/farm-device/farmApi'
import { sensorApi } from '../../api/operator/sensorApi'
import { listAlertMissions } from '../../api/alert/alertLookupsApi'
import { getErrorMessage } from '../../api/errorHandler'
import { usePollingResource } from '../../hooks/usePollingResource'
import type { AlertItem, AlertStatus } from '../../types'
import type { AlertListParams } from '../../types/alert'
import { Button, Card, Empty, ErrorBox, Input, Modal, PageHeader, Select, StatCard, Table, alertBadge } from '../../components/Ui'
import { formatDate } from '../../helpers'
import { AlertContent } from '../../components/AlertContent'
import { alertMissionId } from '../../utils/alertPresentation'

const statusLabels: Record<AlertStatus, string> = { open: 'Chưa xử lý', acknowledged: 'Đã xác nhận', closed: 'Đã xử lý', unknown: 'Không xác định' }
const severityOptions = { low: 'Thấp', medium: 'Trung bình', high: 'Cao', critical: 'Nghiêm trọng' } as const
const typeOptions = { OUT_OF_RANGE: 'Vượt ngưỡng', DATA_TIMEOUT: 'Quá thời gian nhận dữ liệu', LOW_BATTERY: 'Pin yếu', COLLECTION_FAILED: 'Thu thập thất bại', MISSION_FAILED: 'Mission thất bại' }

export function AlertsPage() {
  const { user } = useAuth()
  const [search, setSearch] = useSearchParams()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const lock = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const filterKey = search.toString()
  const farmId = search.get('farmId') || undefined
  const canManage = user?.role === 'ADMIN' || user?.role === 'OPERATOR'
  const loader = useCallback((signal: AbortSignal) => {
    const query = new URLSearchParams(filterKey)
    const severity = query.get('severity')
    const status = query.get('status')
    const params: AlertListParams = {
      farmId: query.get('farmId') || undefined, nodeId: query.get('nodeId') || undefined,
      missionId: query.get('missionId') || undefined, alertType: query.get('alertType') || undefined,
      severity: severity === 'low' || severity === 'medium' || severity === 'high' || severity === 'critical' ? severity : undefined,
      status: status === 'open' || status === 'acknowledged' || status === 'closed' ? status : undefined,
    }
    return alertApi.list(params, signal)
  }, [filterKey])
  const alerts = usePollingResource(`alerts:${filterKey}`, loader)
  const summaryLoader = useCallback((signal: AbortSignal) => alertApi.summary(farmId, signal), [farmId])
  const summary = usePollingResource(`alert-summary:${farmId ?? ''}`, summaryLoader)
  const detailLoader = useCallback((signal: AbortSignal) => selectedId ? alertApi.get(selectedId, signal) : Promise.resolve(null), [selectedId])
  const detail = usePollingResource(`alert-detail:${selectedId ?? ''}`, detailLoader, selectedId ? 8000 : 0)
  const lookupLoader = useCallback(async (signal: AbortSignal) => {
    const [farms, nodes, missions] = await Promise.allSettled([
      farmApi.list(signal), sensorApi.list({}, signal), listAlertMissions(signal),
    ])
    return {
      farms: farms.status === 'fulfilled' ? farms.value : [],
      nodes: nodes.status === 'fulfilled' ? nodes.value : [], missions: missions.status === 'fulfilled' ? missions.value : [],
      errors: [farms, nodes, missions].flatMap((r, i) => r.status === 'rejected' ? [`${['Tên trang trại', 'Tên node', 'Tên mission'][i]}: ${getErrorMessage(r.reason)}`] : []),
    }
  }, [])
  const lookup = usePollingResource('alert-lookups', lookupLoader, 0)
  const names = lookup.data
  const missionName = (id?: string) => id ? names?.missions.find(mission => mission.id.toLowerCase() === id.toLowerCase())?.name || (lookup.loading ? 'Đang tải tên nhiệm vụ…' : 'Chưa tải được tên nhiệm vụ') : '—'
  const message = (item: AlertItem) => <AlertContent message={item.message} missionId={item.missionId}
    missionName={missionName(alertMissionId(item.message, item.missionId))} />
  const location = (item: AlertItem) => {
    const node = names?.nodes.find(node => node.id === item.sensorNodeId)
    const mission = names?.missions.find(mission => mission.id === item.missionId)
    const farm = names?.farms.find(farm => farm.id === (node?.farmId || mission?.farmId))
    return farm?.name || '—'
  }
  function filter(name: string, value: string) {
    const next = new URLSearchParams(search)
    if (value) next.set(name, value); else next.delete(name)
    setSearch(next)
  }
  async function act(item: AlertItem, next: 'acknowledged' | 'closed') {
    if (!canManage || lock.current || (next === 'acknowledged' ? item.status !== 'open' : item.status !== 'acknowledged')) return
    lock.current = true
    setBusy(item.id); setActionError('')
    try {
      await alertApi.updateStatus(item.id, next)
      if (alive.current) await Promise.all([alerts.refresh(), summary.refresh(), detail.refresh()])
    } catch (cause) {
      if (alive.current) {
        setActionError(isAxiosError(cause) && cause.response?.status === 409
          ? 'Trạng thái cảnh báo đã thay đổi. Danh sách đang được tải lại; hãy kiểm tra trước khi thao tác tiếp.'
          : getErrorMessage(cause))
        if (isAxiosError(cause) && cause.response?.status === 409) await Promise.all([alerts.refresh(), detail.refresh()])
      }
    } finally {
      lock.current = false
      if (alive.current) setBusy(null)
    }
  }
  const actions = (item: AlertItem) => canManage && <>
    {item.status === 'open' && <Button disabled={busy !== null} variant="outline" onClick={() => { void act(item, 'acknowledged') }}>Xác nhận</Button>}
    {item.status === 'acknowledged' && <Button disabled={busy !== null} variant="ghost" onClick={() => { void act(item, 'closed') }}>Xử lý</Button>}
  </>

  return <div>
    <PageHeader title="Quản lý cảnh báo" description="Cảnh báo từ hệ thống, tự cập nhật mỗi 8 giây." actions={<Button variant="outline" onClick={() => { void alerts.refresh(); void summary.refresh(); void lookup.refresh() }}>Tải lại</Button>} />
    <ErrorBox message={alerts.error ? `${alerts.error}${alerts.loaded ? ' Đang giữ dữ liệu tải thành công gần nhất.' : ''}` : ''} />
    <ErrorBox message={summary.error} /><ErrorBox message={actionError} /><ErrorBox message={lookup.data?.errors.join(' ') || lookup.error} />
    <p className="mb-2 text-xs text-muted">Thống kê theo trang trại đã chọn, không giới hạn bởi các bộ lọc bên dưới.</p>
    <div className="mb-4 grid gap-3 sm:grid-cols-4">
      <StatCard label="Tổng cảnh báo" value={summary.loading ? 'Đang tải…' : summary.data?.total ?? '—'} />
      <StatCard label="Chưa xử lý" value={summary.loading ? 'Đang tải…' : summary.data?.byStatus.NEW ?? '—'} />
      <StatCard label="Đã xác nhận" value={summary.loading ? 'Đang tải…' : summary.data?.byStatus.ACKNOWLEDGED ?? '—'} />
      <StatCard label="Đã xử lý" value={summary.loading ? 'Đang tải…' : summary.data?.byStatus.RESOLVED ?? '—'} />
    </div>
    {summary.data && <p className="mb-4 text-sm text-muted">Thấp: {summary.data.bySeverity.LOW} · Trung bình: {summary.data.bySeverity.MEDIUM} · Cao: {summary.data.bySeverity.HIGH} · Nghiêm trọng: {summary.data.bySeverity.CRITICAL}</p>}
    <div className="mb-4 grid gap-2 sm:grid-cols-3">
      <Select label="Trang trại" value={farmId ?? ''} onChange={e => filter('farmId', e.target.value)}><option value="">Tất cả trang trại</option>{names?.farms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</Select>
      <Select label="Sensor Node" value={search.get('nodeId') || ''} onChange={e => filter('nodeId', e.target.value)}><option value="">Tất cả node</option>{names?.nodes.map(n => <option key={n.id} value={n.id}>{n.name} · {n.code}</option>)}{search.get('nodeId') && !names?.nodes.some(n => n.id === search.get('nodeId')) && <option value={search.get('nodeId')!}>{search.get('nodeId')}</option>}</Select>
      <Select label="Mission" value={search.get('missionId') || ''} onChange={e => filter('missionId', e.target.value)}><option value="">Tất cả mission</option>{names?.missions.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}{search.get('missionId') && !names?.missions.some(m => m.id === search.get('missionId')) && <option value={search.get('missionId')!}>{search.get('missionId')}</option>}</Select>
      <Select label="Trạng thái" value={search.get('status') || ''} onChange={e => filter('status', e.target.value)}><option value="">Tất cả trạng thái</option>{(['open', 'acknowledged', 'closed'] as const).map(s => <option key={s} value={s}>{statusLabels[s]}</option>)}</Select>
      <Select label="Mức độ" value={search.get('severity') || ''} onChange={e => filter('severity', e.target.value)}><option value="">Tất cả mức độ</option>{Object.entries(severityOptions).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</Select>
      <Input label="Loại cảnh báo" list="alert-types" value={search.get('alertType') || ''} onChange={e => filter('alertType', e.target.value)} /><datalist id="alert-types">{Object.entries(typeOptions).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</datalist>
    </div>
    <Card>
      {alerts.loading ? <p>Đang tải cảnh báo…</p> : !alerts.error && !alerts.data?.length ? <Empty text="Không có cảnh báo phù hợp." /> : null}
      {!!alerts.data?.length && <Table headers={['Cảnh báo', 'Trang trại', 'Mission', 'Mức độ', 'Trạng thái', 'Thời gian', 'Thao tác']}>
        {alerts.data.map(item => <tr key={item.id}>
          <td className="px-3 py-2"><button className="text-brand" onClick={() => { setSelectedId(item.id); setActionError('') }}>{item.title}</button><p className="text-xs text-muted">{message(item)}</p></td>
          <td className="px-3 py-2">{location(item)}</td><td className="px-3 py-2">{missionName(item.missionId)}</td>
          <td className="px-3 py-2">{alertBadge(item.severity)}</td><td className="px-3 py-2">{statusLabels[item.status]}</td><td className="px-3 py-2">{formatDate(item.createdAt)}</td>
          <td className="space-x-2 px-3 py-2">{actions(item)}</td>
        </tr>)}
      </Table>}
    </Card>
    <Modal open={selectedId !== null} title="Chi tiết cảnh báo" onClose={() => { if (!busy) setSelectedId(null) }}>
      <ErrorBox message={detail.error} /><ErrorBox message={actionError} />
      {detail.loading ? <p>Đang tải chi tiết…</p> : detail.data && <div className="space-y-3">
        <p className="font-medium">{detail.data.title}</p><p>{message(detail.data)}</p><p>{alertBadge(detail.data.severity)} · {statusLabels[detail.data.status]}</p>
        <p>Thời gian: {formatDate(detail.data.createdAt)}</p><p>Trang trại: {location(detail.data)}</p><p>Mission: {missionName(detail.data.missionId)}</p>
        {detail.data.missionId && user?.role === 'OPERATOR' && <Link className="block text-brand" to={`/missions/${detail.data.missionId}`}>Theo dõi Mission</Link>}
        <div className="flex gap-2">{actions(detail.data)}</div>
      </div>}
    </Modal>
  </div>
}
