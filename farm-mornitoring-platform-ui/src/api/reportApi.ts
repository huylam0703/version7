import { farmApi } from './farm-device/farmApi'
import { missionApi } from './operator/missionApi'
import { alertApi } from './alert/alertApi'
import { readingApi } from './sensor-data/readingApi'
import { getErrorMessage } from './errorHandler'
import type { ReportSummary } from '../types'

export const reportApi = {
  summary: async (signal?: AbortSignal) => {
    const [farms, missions, alerts, readings] = await Promise.allSettled([
      farmApi.summary(undefined, signal), missionApi.summary(undefined, signal),
      alertApi.summary(undefined, signal), readingApi.list({ page: 1, pageSize: 1 }, signal),
    ])
    const data: ReportSummary = {
      farmCount: farms.status === 'fulfilled' ? farms.value.farms.total : undefined,
      zoneCount: farms.status === 'fulfilled' ? farms.value.zones.total : undefined,
      missionCount: missions.status === 'fulfilled' ? missions.value.total : undefined,
      alertCount: alerts.status === 'fulfilled' ? alerts.value.total : undefined,
      readingCount: readings.status === 'fulfilled' ? readings.value.total : undefined,
    }
    const errors = [farms, missions, alerts, readings].flatMap((result, index) =>
      result.status === 'rejected' ? [`${['Trang trại/phân khu', 'Nhiệm vụ', 'Cảnh báo', 'Dữ liệu đo'][index]}: ${getErrorMessage(result.reason)}`] : [])
    return { data, errors }
  },
}
