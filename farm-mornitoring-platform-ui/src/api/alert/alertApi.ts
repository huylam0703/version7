import axiosClient from '../axiosClient'
import { parseInstant } from '../../helpers'
import type { AlertDto, AlertSummary, AlertListParams } from '../../types/alert'
import type { AlertItem, AlertSeverity } from '../../types'

type ApiResponse<T> = { result: T }

const severityCode = {
  critical: 'CRITICAL', high: 'HIGH', medium: 'MEDIUM', low: 'LOW',
}
const statusCode = {
  open: 'NEW', acknowledged: 'ACKNOWLEDGED', closed: 'RESOLVED',
}
const alertTypeLabels: Record<string, string> = {
  OUT_OF_RANGE: 'Giá trị đo ngoài ngưỡng',
  MISSION_FAILED: 'Nhiệm vụ thất bại',
  COLLECTION_FAILED: 'Thu thập dữ liệu thất bại',
  DATA_TIMEOUT: 'Quá thời gian nhận dữ liệu',
  LOW_BATTERY: 'Pin yếu',
}
const displaySeverity: Record<AlertDto['severity'], AlertSeverity> = {
  LOW: 'low', MEDIUM: 'medium', HIGH: 'high', CRITICAL: 'critical',
}

const toAlert = (item: AlertDto): AlertItem => ({
  id: item.id,
  title: alertTypeLabels[item.alertType] ?? item.alertType,
  message: item.message,
  severity: displaySeverity[item.severity] ?? 'unknown',
  status: item.status === 'NEW' ? 'open' : item.status === 'ACKNOWLEDGED' ? 'acknowledged' : item.status === 'RESOLVED' ? 'closed' : 'unknown',
  sensorNodeId: item.nodeId ?? undefined,
  missionId: item.missionId ?? undefined,
  readingId: item.readingId ?? undefined,
  alertType: item.alertType,
  createdAt: item.createdAt ?? '',
})

export const alertApi = {
  summary: async (farmId?: string, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<ApiResponse<AlertSummary>>('/v1/alerts/summary', {
      params: { farmId }, signal,
    })
    if (!data.result) throw new Error('Không có thống kê cảnh báo')
    return data.result
  },
  recent: async (farmId?: string, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<ApiResponse<AlertDto[]>>('/v1/alerts', {
      params: { farmId }, signal,
    })
    if (!Array.isArray(data.result)) throw new Error('Danh sách cảnh báo không hợp lệ')
    return data.result.slice(0, 5).map(toAlert)
  },
  list: async (params: AlertListParams = {}, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<ApiResponse<AlertDto[]>>('/v1/alerts', {
      params: {
        farmId: params.farmId,
        nodeId: params.nodeId,
        missionId: params.missionId,
        alertType: params.alertType,
        severity: params.severity ? severityCode[params.severity] : undefined,
        status: params.status ? statusCode[params.status] : undefined,
      }, signal,
    })
    if (!Array.isArray(data.result)) throw new Error('Danh sách cảnh báo không hợp lệ')
    return [...new Map(data.result.map(item => [item.id, item])).values()]
      .sort((a, b) => parseInstant(b.createdAt) - parseInstant(a.createdAt))
      .map(toAlert)
  },
  get: async (id: string, signal?: AbortSignal) => {
    const { data } = await axiosClient.get<ApiResponse<AlertDto>>(`/v1/alerts/${id}`, { signal })
    if (!data.result) throw new Error('Không có chi tiết cảnh báo')
    return toAlert(data.result)
  },
  updateStatus: async (id: string, next: 'acknowledged' | 'closed') => {
    const action = next === 'acknowledged' ? 'acknowledge' : 'resolve'
    const { data } = await axiosClient.patch<ApiResponse<AlertDto>>(`/v1/alerts/${id}/${action}`)
    if (!data.result) throw new Error('Không cập nhật được cảnh báo')
    return toAlert(data.result)
  },
}
