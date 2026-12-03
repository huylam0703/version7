export interface NotificationResponse {
  id: string
  userId: string
  title: string
  message: string
  type: string
  isRead: boolean
  createdAt: string
  readAt: string | null
  sourceEventId: string | null
}

export interface NotificationAuthResponse {
  message: string
  userId: string
}

export interface UnreadCountResponse {
  unreadCount: number
}

export interface CreateNotificationRequest {
  userId: string
  title: string
  message: string
  type?: string
}

export interface NotificationCreatedResponse {
  message: string
  notificationId: string
}

export interface NotificationReadResponse {
  message: string
}

export interface NotificationsReadResponse extends NotificationReadResponse {
  updatedCount: number
}

export interface PushSubscriptionRegistration {
  token: string
}

export interface PushSubscriptionResponse {
  id: string
}
