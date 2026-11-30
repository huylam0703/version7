import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getErrorMessage, missionApi } from '../../api'
import { telemetryApi } from '../../api/operator/telemetryApi'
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
  const missingMissionRef = useRef(false)
  const telemetryStartedAtRef = useRef<number | null>(null)

  const load = useCallback(async () => {
    if (!id) return
    try {
      setError('')
      const data = await missionApi.get(id)
      const [progressData, logsData, farm, uav, gateway] = await Promise.all([
        missionApi.progress(id).catch(() => null),
        missionApi.statusLogs(id).catch(() => []),
        data.farmId ? farmApi.get(data.farmId).catch(() => null) : Promise.resolve(null),
        data.uavId ? uavApi.get(data.uavId).catch(() => null) : Promise.resolve(null),
        data.gatewayId ? gatewayApi.get(data.gatewayId).catch(() => null) : Promise.resolve(null),
      ])

      setMission({
        ...data,
        farmName: farm?.name,
        uavName: uav?.name || uav?.code,
        gatewayName: gateway?.name || gateway?.code,
      })
      setProgress(progressData)
      setStatusLogs(logsData)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }, [id])
  const missionStatus = mission?.status

  useEffect(() => {
    missingMissionRef.current = false
    void load()
  }, [load])

  // During execution only refresh the two changing resources. Farm/UAV/Gateway
  // names and status history are loaded once, not on every polling tick.
  useEffect(() => {
    if (!id || !(missionStatus === 'running' || missionStatus === 'inProgress')) return
    let disposed = false
    let timer: number | undefined
    let delayMs = 8000
    let inFlight = false
    const refresh = async () => {
      if (disposed || inFlight || missingMissionRef.current) return
      inFlight = true
      try {
        const [data, progressData] = await Promise.all([
          missionApi.get(id),
          missionApi.progress(id).catch(() => null),
        ])
        if (disposed) return
        setMission(current => current ? {
          ...data,
          farmName: current.farmName,
          uavName: current.uavName,
          gatewayName: current.gatewayName,
        } : data)
        setProgress(progressData)
        setError('')
        delayMs = 8000
      } catch (cause) {
        if (!disposed) {
          const status = (cause as { response?: { status?: number } })?.response?.status
          setError(getErrorMessage(cause))
          if (status === 404) missingMissionRef.current = true
          else if (status === 429) delayMs = Math.min(delayMs * 2, 60000)
        }
      } finally {
        inFlight = false
        if (!disposed && !missingMissionRef.current) timer = window.setTimeout(() => { void refresh() }, delayMs)
      }
    }
    timer = window.setTimeout(() => { void refresh() }, delayMs)
    return () => { disposed = true; if (timer) window.clearTimeout(timer) }
  }, [id, missionStatus])

  useEffect(() => {
    if (!id || !missionStatus || ['draft', 'planned'].includes(missionStatus)) return
    let disposed = false
    let timer: number | undefined
    let delayMs = 3000
    let inFlight = false
    const active = missionStatus === 'running' || missionStatus === 'inProgress'
    telemetryStartedAtRef.current = Date.now()
    const refresh = async () => {
      if (disposed || inFlight) return
      inFlight = true
      try {
        const snapshot = await telemetryApi.get(id)
        if (disposed) return
        setTelemetry(current => current && new Date(current.timestamp).getTime() > new Date(snapshot.timestamp).getTime() ? current : snapshot)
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
      if (timer) window.clearTimeout(timer)
    }
  }, [id, missionStatus])

  async function executeAction() {
    if (!id) return

    try {
      setActionLoading(true)
      setError('')

      if (pendingAction === 'plan') await missionApi.plan(id)
      if (pendingAction === 'start') await missionApi.start(id)
      if (pendingAction === 'cancel') await missionApi.cancel(id)
      await load()
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setActionLoading(false)
      setPendingAction(null)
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
      <ErrorBox message={error} />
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
              : 'Chưa có dữ liệu tiến độ'
          }
        />

        <StatCard
          label="Tiến độ thu thập dữ liệu"
          value={
            progress
              ? `${progress.progressPercent}%`
              : 'Chưa có dữ liệu tiến độ'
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
              Chưa có lịch sử trạng thái.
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
                          ? new Date(log.createdAt).toLocaleString('vi-VN')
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
