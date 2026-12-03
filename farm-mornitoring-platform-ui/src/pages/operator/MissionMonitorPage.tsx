import { useEffect, useRef, useState } from 'react'
import { formatDate, parseInstant } from '../../helpers'
import { Link, useParams } from 'react-router-dom'
import { getErrorMessage, missionApi } from '../../api'
import { telemetryApi } from '../../api/operator/telemetryApi'
import { isMissingMissionProgress } from '../../api/operator/missionErrors'
import { farmApi } from '../../api/farm-device/farmApi'
import { gatewayApi } from '../../api/farm-device/gatewayApi'
import { uavApi } from '../../api/farm-device/uavApi'
import type { Mission } from '../../types'
import type { FlightTelemetry } from '../../types/telemetry'

import type {
  MissionProgressDto,
  MissionStatusLogDto,
} from '../../types/mission'
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorBox,
  PageHeader,
  StatCard,
  missionBadge,
} from '../../components/Ui'
import { MapView } from '../../components/MapView'

const missionLogStatusLabels: Partial<Record<string, string>> = {
  DRAFT: 'Bản nháp',
  PLANNED: 'Đã lên lịch',
  RUNNING: 'Đang thực hiện',
  IN_PROGRESS: 'Đang thực hiện',
  PAUSED: 'Tạm dừng',
  COMPLETED: 'Đã hoàn thành',
  PARTIAL: 'Hoàn thành một phần',
  FAILED: 'Thất bại',
  CANCELLED: 'Đã hủy',
}

function missionLogStatus(status: string | null) {
  return status ? missionLogStatusLabels[status.toUpperCase()] ?? status : '—'
}

export function MissionMonitorPage() {
  const { id } = useParams()
  const [mission, setMission] = useState<Mission | null>(null)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<MissionProgressDto | null>(null)
  const [statusLogs, setStatusLogs] = useState<MissionStatusLogDto[]>([])
  const [actionLoading, setActionLoading] = useState(false)
  const [pendingAction, setPendingAction] = useState<'plan' | 'start' | 'cancel' | null>(null)
  const [telemetry, setTelemetry] = useState<FlightTelemetry | null>(null)
  const [telemetryError, setTelemetryError] = useState('')
  const [resources, setResources] = useState({
    detail: 'loading', progress: 'loading', logs: 'loading', progressError: '', logsError: '',
  })
  const missingMissionRef = useRef(false)
  const telemetryStartedAtRef = useRef<number | null>(null)

  const refreshRef = useRef<(() => Promise<void>) | null>(null)
  const missionStatus = mission?.id === id ? mission?.status : undefined

  useEffect(() => {
    if (!id) return
    let disposed = false
    let timer: number | undefined
    let inFlight = false
    let refreshRequested = false
    let delayMs = 8000
    let terminalAttempts = 0
    let namesLoaded = false
    const controller = new AbortController()
    const { signal } = controller
    const terminalStatuses = ['completed', 'partial', 'failed', 'cancelled']
    missingMissionRef.current = false
    setMission(null)
    setProgress(null)
    setStatusLogs([])
    setTelemetry(null)
    setTelemetryError('')
    setPendingAction(null)
    setActionLoading(false)
    setResources({ detail: 'loading', progress: 'loading', logs: 'loading', progressError: '', logsError: '' })

    const refresh = async () => {
      if (disposed) return
      if (inFlight) { refreshRequested = true; return }
      if (timer) window.clearTimeout(timer)
      inFlight = true
      let shouldContinue = true
      try {
        const data = await missionApi.get(id, signal)
        if (disposed) return
        const terminal = terminalStatuses.includes(data.status)
        // Fetch history after detail so a newly observed terminal state gets its final logs.
        const resourcesRequest = Promise.allSettled([
          missionApi.statusLogs(id, signal),
          missionApi.progress(id, signal),
        ])
        const namesRequest = !namesLoaded ? Promise.all([
          data.farmId ? farmApi.get(data.farmId, signal).catch(() => null) : null,
          data.uavId ? uavApi.get(data.uavId, signal).catch(() => null) : null,
          data.gatewayId ? gatewayApi.get(data.gatewayId, signal).catch(() => null) : null,
        ]) : Promise.resolve(null)
        const [[logsResult, progressResult], names] = await Promise.all([resourcesRequest, namesRequest])
        if (disposed) return
        const logsData = logsResult.status === 'fulfilled' ? logsResult.value : null
        const progressData = progressResult.status === 'fulfilled' ? progressResult.value : null
        const progressMissing = progressResult.status === 'rejected' && isMissingMissionProgress(progressResult.reason)
        setResources({
          detail: 'success',
          progress: progressResult.status === 'fulfilled' ? 'success' : progressMissing ? 'empty' : 'error',
          logs: logsResult.status === 'fulfilled' ? (logsResult.value.length ? 'success' : 'empty') : 'error',
          progressError: progressResult.status === 'rejected' && !progressMissing ? getErrorMessage(progressResult.reason) : '',
          logsError: logsResult.status === 'rejected' ? getErrorMessage(logsResult.reason) : '',
        })
        namesLoaded = true
        setMission(current => ({
          ...data,
          farmName: names ? names[0]?.name : current?.farmName,
          uavName: names ? names[1]?.name || names[1]?.code : current?.uavName,
          gatewayName: names ? names[2]?.name || names[2]?.code : current?.gatewayName,
        }))
        if (progressData !== null) setProgress(progressData)
        else if (progressMissing) setProgress(null)
        if (logsData !== null) setStatusLogs(logsData)
        setError('')
        delayMs = 8000
        // Retry a failed final history request at most twice on the same timer.
        if (terminal) {
          terminalAttempts++
          shouldContinue = logsData === null && terminalAttempts < 3
        } else terminalAttempts = 0
      } catch (cause) {
        if (!disposed) {
          const status = (cause as { response?: { status?: number } })?.response?.status
          setError(getErrorMessage(cause))
          setResources(current => ({ ...current, detail: 'error' }))
          if (status === 401 || status === 403 || status === 404) missingMissionRef.current = true
          else if (status === 429) delayMs = Math.min(delayMs * 2, 60000)
          if (terminalAttempts > 0) shouldContinue = ++terminalAttempts < 3
        }
      } finally {
        inFlight = false
        if (!disposed && !missingMissionRef.current && (shouldContinue || refreshRequested)) {
          const delay = refreshRequested ? 0 : delayMs
          refreshRequested = false
          timer = window.setTimeout(() => { void refresh() }, delay)
        }
      }
    }
    refreshRef.current = refresh
    void refresh()
    return () => {
      disposed = true
      controller.abort()
      if (timer) window.clearTimeout(timer)
      if (refreshRef.current === refresh) refreshRef.current = null
    }
  }, [id])

  useEffect(() => {
    if (!id || !missionStatus || ['draft', 'planned'].includes(missionStatus)) return
    let disposed = false
    let timer: number | undefined
    let delayMs = 3000
    let inFlight = false
    const controller = new AbortController()
    const active = missionStatus === 'running' || missionStatus === 'inProgress'
    telemetryStartedAtRef.current = Date.now()
    const refresh = async () => {
      if (disposed || inFlight) return
      inFlight = true
      try {
        const snapshot = await telemetryApi.get(id, controller.signal)
        if (disposed) return
        setTelemetry(current => current && parseInstant(current.timestamp) > parseInstant(snapshot.timestamp) ? current : snapshot)
        setTelemetryError('')
        delayMs = 3000
      } catch (cause) {
        if (!disposed) {
          const status = (cause as { response?: { status?: number } })?.response?.status
          const inStartupGrace = status === 404 && active && telemetryStartedAtRef.current != null &&
            Date.now() - telemetryStartedAtRef.current < 15000
          if (inStartupGrace) {
            setTelemetryError('')
            delayMs = 2000
          } else {
            setTelemetryError(getErrorMessage(cause))
            delayMs = status === 404 ? 10000 : status === 429 ? Math.min(delayMs * 2, 60000) : 5000
          }
        }
      } finally {
        inFlight = false
        if (!disposed && active) timer = window.setTimeout(() => { void refresh() }, delayMs)
      }
    }
    void refresh()
    return () => {
      disposed = true
      controller.abort()
      if (timer) window.clearTimeout(timer)
    }
  }, [id, missionStatus])

  async function executeAction() {
    if (!id) return
    const refresh = refreshRef.current
    const isCurrent = () => refresh !== null && refreshRef.current === refresh

    try {
      setActionLoading(true)
      setError('')

      if (pendingAction === 'plan') await missionApi.plan(id)
      if (pendingAction === 'start') await missionApi.start(id)
      if (pendingAction === 'cancel') await missionApi.cancel(id)
      if (isCurrent()) await refresh?.()
    } catch (e) {
      if (isCurrent()) setError(getErrorMessage(e))
    } finally {
      if (isCurrent()) {
        setActionLoading(false)
        setPendingAction(null)
      }
    }
  }

  const waypointPoints = (mission?.waypoints || []).map((waypoint, index) => ({
    id: `waypoint-${waypoint.order ?? index + 1}`,
    lat: waypoint.latitude,
    lng: waypoint.longitude,
    popup: `Waypoint ${waypoint.order ?? index + 1}${waypoint.sensorNodeId ? ` · ${waypoint.sensorNodeId}` : ''}`,
  }))
  const mapPoints = waypointPoints.length > 0 ? waypointPoints :
    mission?.latitude != null && mission.longitude != null
      ? [{ id: mission.id, lat: mission.latitude, lng: mission.longitude, popup: mission.name }]
      : []
  const missionIsActive = mission?.status === 'running' || mission?.status === 'inProgress'
  const homeWaypoint = [...waypointPoints].sort((a, b) => Number(a.id.replace('waypoint-', '')) - Number(b.id.replace('waypoint-', '')))[0]
  const waitingAtHome = !telemetry && missionIsActive && homeWaypoint
  const uavPoint = telemetry ? [{
    id: `uav-${telemetry.missionId}`,
    lat: telemetry.latitude,
    lng: telemetry.longitude,
    kind: 'uav' as const,
    heading: telemetry.headingDeg,
    label: mission?.uavName || mission?.uavId || 'UAV',
    status: telemetry.flightStatus,
    timestamp: telemetry.timestamp,
    popup: `UAV · ${telemetry.flightStatus}`,
  }] : waitingAtHome ? [{
    id: `uav-${mission!.id}`,
    lat: homeWaypoint.lat,
    lng: homeWaypoint.lng,
    kind: 'uav' as const,
    label: mission?.uavName || mission?.uavId || 'UAV',
    status: 'Chờ Telemetry',
    popup: 'UAV · Đang chờ vị trí Telemetry đầu tiên (điểm Home)',
  }] : []
  const renderedMapPoints = [...mapPoints, ...uavPoint]

  return (
    <div>
      <PageHeader title={mission?.name || 'Theo dõi nhiệm vụ'} description="Dữ liệu từ UAV sẽ xuất hiện khi hệ thống nhận được." />
      {id && <Link className="mb-4 inline-flex items-center rounded-lg border border-brand px-3 py-1.5 text-xs font-medium text-brand hover:bg-brand-soft" to={`/alerts?missionId=${encodeURIComponent(id)}`}>Xem cảnh báo</Link>}
      <ErrorBox message={error ? `${error}${resources.detail === 'error' && mission ? ' Đang hiển thị dữ liệu tải thành công gần nhất.' : ''}` : ''} />
      {resources.detail === 'loading' && <p className="text-sm text-muted">Đang tải thông tin nhiệm vụ…</p>}
      <ErrorBox message={resources.progressError ? `Tiến độ: ${resources.progressError}${progress ? ' Đang hiển thị dữ liệu tải thành công gần nhất.' : ''}` : ''} />
      <ErrorBox message={resources.logsError ? `Lịch sử trạng thái: ${resources.logsError}${statusLogs.length ? ' Đang hiển thị dữ liệu tải thành công gần nhất.' : ''}` : ''} />
      {mission && (
        <Card className="mb-4 grid gap-3 sm:grid-cols-3">
          <div><p className="text-xs text-muted">Trang trại</p><p className="font-medium">{mission.farmName || mission.farmId || '—'}</p></div>
          <div><p className="text-xs text-muted">UAV</p><p className="font-medium">{mission.uavName || mission.uavId || '—'}</p></div>
          <div><p className="text-xs text-muted">Gateway</p><p className="font-medium">{mission.gatewayName || mission.gatewayId || '—'}</p></div>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border bg-white p-4">
          <p className="text-sm text-gray-500">Trạng thái</p>
          <div className="mt-2">{missionBadge(mission?.status)}</div>
        </div>
        <StatCard label="Sensor Node" value={mission?.totalNodes != null ? `${mission.successNodes ?? 0}/${mission.totalNodes} thành công` : 'Chưa có dữ liệu'} />
        <StatCard
          label="Tiến độ qua các điểm bay"
          value={
            progress
              ? `${progress.reachedWaypoints}/${progress.totalWaypoints}`
              : resources.progress === 'empty' ? 'Mission chưa có lượt thực thi' : resources.progress === 'error' || resources.detail === 'error' ? 'Không tải được tiến độ' : 'Đang tải tiến độ…'
          }
        />

        <StatCard
          label="Tiến độ thu thập dữ liệu"
          value={
            progress
              ? `${progress.progressPercent}%`
              : resources.progress === 'empty' ? 'Mission chưa có lượt thực thi' : resources.progress === 'error' || resources.detail === 'error' ? 'Không tải được tiến độ' : 'Đang tải tiến độ…'
          }
        />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {renderedMapPoints.length > 0 ? (
          <MapView center={[renderedMapPoints[0].lat, renderedMapPoints[0].lng]} points={renderedMapPoints} path={waypointPoints.map(point => [point.lat, point.lng])} />
        ) : (
          <Card>
            <p className="text-sm text-gray-500">Bản đồ sẽ hiển thị khi hệ thống nhận được vị trí của UAV.</p>
          </Card>
        )}
        <Card className="space-y-3">
          {telemetryError && <p className="text-sm text-red-600">Telemetry: {telemetryError}</p>}
          <p className="font-medium">Thao tác với nhiệm vụ</p>
          <div className="flex flex-wrap items-center gap-3">
          {mission?.status === 'draft' && (
            <Button
              onClick={() => setPendingAction('plan')}
              disabled={actionLoading}
            >
              Xác nhận nhiệm vụ
            </Button>
          )}

          {mission?.status === 'planned' && (
            <Button
              onClick={() => setPendingAction('start')}
              disabled={actionLoading}
            >
              Bắt đầu nhiệm vụ
            </Button>
          )}

          {(mission?.status === 'draft' || mission?.status === 'planned' ||
            mission?.status === 'running' || mission?.status === 'inProgress') && (
            <Button
              onClick={() => setPendingAction('cancel')}
              disabled={actionLoading}
            >
              Hủy nhiệm vụ
            </Button>
          )}

          </div>
          {mission?.status !== 'draft' && mission?.status !== 'planned' &&
            mission?.status !== 'running' && mission?.status !== 'inProgress' && (
              <p className="text-sm text-gray-500">
                Không có thao tác khả dụng ở trạng thái hiện tại.
              </p>
            )}
        </Card>
      </div>
      <div className="mt-4">
        <Card className="space-y-3">
          <h3 className="font-medium">Lịch sử trạng thái nhiệm vụ</h3>

          {statusLogs.length === 0 ? (
            <p className="text-sm text-gray-500">
              {resources.logs === 'error' || resources.detail === 'error' ? 'Không tải được lịch sử trạng thái.' : resources.logs === 'loading' ? 'Đang tải lịch sử trạng thái…' : 'Chưa có lịch sử trạng thái.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="px-3 py-2">Trạng thái trước</th>
                    <th className="px-3 py-2">Trạng thái mới</th>
                    <th className="px-3 py-2">Nguồn</th>
                    <th className="px-3 py-2">Ghi chú</th>
                    <th className="px-3 py-2">Thời gian</th>
                  </tr>
                </thead>

                <tbody>
                  {statusLogs.map((log) => (
                    <tr key={log.logId} className="border-b">
                      <td className="px-3 py-2">
                        {missionLogStatus(log.oldStatus)}
                      </td>
                      <td className="px-3 py-2">
                        {missionLogStatus(log.newStatus)}
                      </td>
                      <td className="px-3 py-2">
                        {log.source || '—'}
                      </td>
                      <td className="px-3 py-2">
                        {log.note || '—'}
                      </td>
                      <td className="px-3 py-2">
                        {log.createdAt
                          ? formatDate(log.createdAt)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction === 'plan' ? 'Xác nhận lập kế hoạch' : pendingAction === 'start' ? 'Bắt đầu nhiệm vụ' : 'Hủy nhiệm vụ'}
        message={pendingAction === 'plan'
          ? 'Backend sẽ chuyển Mission từ DRAFT sang PLANNED. Bạn có muốn tiếp tục không?'
          : pendingAction === 'start'
            ? 'Mission chỉ được bắt đầu sau khi đã lập kế hoạch thành công. Tiếp tục?'
            : 'Mission sẽ bị hủy theo trạng thái Backend. Bạn có chắc chắn không?'}
        confirmText={pendingAction === 'plan' ? 'Xác nhận nhiệm vụ' : pendingAction === 'start' ? 'Bắt đầu' : 'Hủy nhiệm vụ'}
        tone={pendingAction === 'cancel' ? 'danger' : 'primary'}
        loading={actionLoading}
        onConfirm={() => void executeAction()}
        onCancel={() => { if (!actionLoading) setPendingAction(null) }}
      />
    </div>
  )
}
