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
  emailPreference: async (signal?: AbortSignal) =>
    (await axiosClient.get<{ enabled: boolean }>(base + '/email-preference', { signal, timeout })).data,
  setEmailPreference: async (enabled: boolean) =>
    (await axiosClient.put<{ enabled: boolean }>(base + '/email-preference', { enabled }, { timeout })).data,
  emailDeliveries: async (signal?: AbortSignal) =>
    (await axiosClient.get<{ id: string; subject: string; status: string; attempts: number; lastError: string | null }[]>(base + '/email-deliveries', { signal, timeout })).data,
  retryEmail: async (id: string) => {
    await axiosClient.post(base + `/email-deliveries/${encodeURIComponent(id)}/retry`, undefined, { timeout })
  },
  farmRecipients: async (farmId: string, signal?: AbortSignal) =>
    (await axiosClient.get<string[]>(base + `/farms/${encodeURIComponent(farmId)}/recipients`, { signal, timeout })).data,
  assignFarmRecipient: async (farmId: string, userId: string, enabled: boolean) => {
    const url = base + `/farms/${encodeURIComponent(farmId)}/recipients/${encodeURIComponent(userId)}`
    if (enabled) await axiosClient.put(url, undefined, { timeout })
    else await axiosClient.delete(url, { timeout })
  },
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
