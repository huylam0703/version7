import axiosClient from './api/axiosClient'
import type { NotificationItem } from './types'

export { getErrorMessage } from './api/errorHandler'
export { sensorApi } from './api/operator/sensorApi'
export { missionApi } from './api/operator/missionApi'
export { alertApi } from './api/alert/alertApi'
export { dashboardApi } from './api/dashboardApi'
export { reportApi } from './api/reportApi'

export const notificationApi = {
  list: async () => (await axiosClient.get<NotificationItem[]>('/v1/notifications/me')).data,
  markRead: async (id: string) => {
    await axiosClient.patch(`/v1/notifications/${id}/read`)
  },
  unreadCount: async () =>
    (await axiosClient.get<{ unreadCount: number }>('/v1/notifications/unread-count')).data.unreadCount,
  markAllRead: () => axiosClient.patch('/v1/notifications/read-all'),
  remove: (id: string) => axiosClient.delete(`/v1/notifications/${id}`),
}
