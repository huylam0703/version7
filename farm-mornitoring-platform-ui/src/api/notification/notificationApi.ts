import axiosClient from '../axiosClient'
import type {
  CreateNotificationRequest,
  NotificationAuthResponse,
  NotificationCreatedResponse,
  NotificationReadResponse,
  NotificationResponse,
  NotificationsReadResponse,
  PushSubscriptionRegistration,
  PushSubscriptionResponse,
  UnreadCountResponse,
} from '../../types/notification'

const base = '/v1/notifications'
const subscriptions = base + '/push-subscriptions'
const timeout = 10000

export const notificationApi = {
  testAuth: async () =>
    (await axiosClient.get<NotificationAuthResponse>(base + '/test-auth', { timeout })).data,
  list: async (signal?: AbortSignal) =>
    (await axiosClient.get<NotificationResponse[]>(base + '/me', { signal, timeout })).data,
  unreadCount: async (signal?: AbortSignal) =>
    (await axiosClient.get<UnreadCountResponse>(base + '/unread-count', { signal, timeout })).data.unreadCount,
  create: async (request: CreateNotificationRequest, signal?: AbortSignal) =>
    (await axiosClient.post<NotificationCreatedResponse>(base, request, { signal, timeout })).data,
  markRead: async (id: string, signal?: AbortSignal) =>
    (await axiosClient.patch<NotificationReadResponse>(base + `/${encodeURIComponent(id)}/read`, undefined, { signal, timeout })).data,
  markAllRead: async (signal?: AbortSignal) =>
    (await axiosClient.patch<NotificationsReadResponse>(base + '/read-all', undefined, { signal, timeout })).data,
  remove: async (id: string, signal?: AbortSignal) => {
    await axiosClient.delete(base + '/' + encodeURIComponent(id), { signal, timeout })
  },
  registerPush: async (token: string, signal?: AbortSignal) => {
    const request: PushSubscriptionRegistration = { token }
    return (await axiosClient.put<PushSubscriptionResponse>(subscriptions, request, { signal, timeout })).data
  },
  unregisterPush: async (id: string, signal?: AbortSignal) => {
    await axiosClient.delete(subscriptions + '/' + encodeURIComponent(id), { signal, timeout })
  },
}
