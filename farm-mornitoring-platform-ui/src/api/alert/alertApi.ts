import axiosClient from '../axiosClient'
import type { AlertDto, AlertSummary } from '../../types/alert'
import type { AlertItem, AlertSeverity, AlertStatus } from '../../types'

type ApiResponse<T> = { result: T }
type AlertListParams = { farmId?: string; severity?: AlertSeverity; status?: AlertStatus }

const severityCode: Record<AlertSeverity, AlertDto['severity'] | undefined> = {
  critical: 'CRITICAL', high: 'HIGH', medium: 'MEDIUM', low: 'LOW', warning: 'MEDIUM', info: 'LOW',
}
const statusCode: Record<AlertStatus, AlertDto['status']> = {
  open: 'NEW', acknowledged: 'ACKNOWLEDGED', closed: 'RESOLVED',
}
const alertTypeLabels: Record<string, string> = {
  OUT_OF_RANGE: 'Giá trị đo ngoài ngưỡng',
  MISSION_FAILED: 'Nhiệm vụ thất bại',
  COLLECTION_FAILED: 'Thu thập dữ liệu thất bại',
}
const displaySeverity: Record<AlertDto['severity'], AlertSeverity> = {
  LOW: 'low', MEDIUM: 'medium', HIGH: 'high', CRITICAL: 'critical',
}

const toAlert = (item: AlertDto): AlertItem => ({
  id: item.id,
  title: alertTypeLabels[item.alertType] ?? item.alertType,
  message: item.message,
  severity: displaySeverity[item.severity],
  status: item.status === 'NEW' ? 'open' : item.status === 'ACKNOWLEDGED' ? 'acknowledged' : 'closed',
  sensorNodeId: item.nodeId ?? undefined,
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
        severity: params.severity && params.severity !== 'warning' ? severityCode[params.severity] : undefined,
        status: params.status ? statusCode[params.status] : undefined,
      }, signal,
    })
    if (!Array.isArray(data.result)) throw new Error('Danh sách cảnh báo không hợp lệ')
    return data.result.map(toAlert).filter((item) => {
      if (!params.severity) return true
      if (params.severity === 'warning') return item.severity === 'medium' || item.severity === 'high'
      if (params.severity === 'info') return item.severity === 'low'
      return item.severity === params.severity
    })
  },
  updateStatus: async (id: string, next: 'acknowledged' | 'closed') => {
    const action = next === 'acknowledged' ? 'acknowledge' : 'resolve'
    const { data } = await axiosClient.patch<ApiResponse<AlertDto>>(`/v1/alerts/${id}/${action}`)
    if (!data.result) throw new Error('Không cập nhật được cảnh báo')
    return toAlert(data.result)
  },
}
