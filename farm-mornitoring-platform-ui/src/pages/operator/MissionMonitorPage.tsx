import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { getErrorMessage, missionApi } from '../../api'
import type { Mission } from '../../types'

import type {
  MissionProgressDto,
  MissionStatusLogDto,
} from '../../types/mission'
import {
  Button,
  Card,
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

  async function load() {
    if (!id) return
    try {
      setError('')
      const [data, progressData, logsData] = await Promise.all([
        missionApi.get(id),
        missionApi.progress(id).catch(() => null),
        missionApi.statusLogs(id).catch(() => []),
      ])

      setMission(data)
      setProgress(progressData)
      setStatusLogs(logsData)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  useEffect(() => { load() }, [id])

  async function startMission() {
    if (!id) return

    try {
      setActionLoading(true)
      setError('')

      await missionApi.start(id)
      await load()
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setActionLoading(false)
    }
  }

  async function cancelMission() {
    if (!id) return

    try {
      setActionLoading(true)
      setError('')

      await missionApi.cancel(id)
      await load()
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setActionLoading(false)
    }
  }

  const hasTelemetry = mission && (mission.latitude || mission.batteryPercent != null || mission.waypointProgress != null)

  return (
    <div>
      <PageHeader title={mission?.name || 'Theo dõi nhiệm vụ'} description="Dữ liệu từ UAV sẽ xuất hiện khi hệ thống nhận được." />
      <ErrorBox message={error} />
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border bg-white p-4">
          <p className="text-sm text-gray-500">Trạng thái</p>
          <div className="mt-2">{missionBadge(mission?.status)}</div>
        </div>
        <StatCard label="Pin" value={mission?.batteryPercent != null ? `${mission.batteryPercent}%` : 'Chưa có dữ liệu'} />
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
        {mission?.latitude != null && mission?.longitude != null ? (
          <MapView center={[mission.latitude, mission.longitude]} points={[{ id: mission.id, lat: mission.latitude, lng: mission.longitude, popup: mission.name }]} />
        ) : (
          <Card>
            <p className="text-sm text-gray-500">Bản đồ sẽ hiển thị khi hệ thống nhận được vị trí của UAV.</p>
          </Card>
        )}
        <Card className="space-y-3">
          <p className="font-medium">Thao tác với nhiệm vụ</p>

          {mission?.status === 'planned' && (
            <Button
              onClick={startMission}
              disabled={actionLoading}
            >
              {actionLoading ? 'Đang xử lý...' : 'Bắt đầu nhiệm vụ'}
            </Button>
          )}

          {(mission?.status === 'planned' ||
            mission?.status === 'inProgress') && (
            <Button
              onClick={cancelMission}
              disabled={actionLoading}
            >
              {actionLoading ? 'Đang xử lý...' : 'Hủy nhiệm vụ'}
            </Button>
          )}

          {mission?.status !== 'planned' &&
            mission?.status !== 'inProgress' && (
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
    </div>
  )
}
