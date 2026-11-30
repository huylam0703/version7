import { useEffect, useRef, useState } from 'react'
import { getErrorMessage, notificationApi } from '../../api'
import type { NotificationItem } from '../../types'
import { Button, Card, Empty, ErrorBox, PageHeader } from '../../components/Ui'
import { formatDate } from '../../helpers'
import { useAuth } from '../../AuthContext'
import { disablePush, enablePush, pushAvailable, pushEnabled } from '../../pushNotifications'

export function NotificationsPage() {
  const { user } = useAuth()
  const userId = user?.userId
  const pushActive = Boolean(userId && pushEnabled(userId))
  const [pushPending, setPushPending] = useState(false)
  const [items, setItems] = useState<NotificationItem[]>([])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const latestLoad = useRef(0)

  async function load(showError = true) {
    const request = ++latestLoad.current
    try {
      const notifications = await notificationApi.list()
      if (request === latestLoad.current) {
        setItems(notifications)
        if (showError) setError('')
      }
    } catch (e) {
      if (request === latestLoad.current && showError) setError(getErrorMessage(e))
    }
  }

  useEffect(() => {
    void load()
    const interval = window.setInterval(() => void load(false), 10000)
    const refresh = () => void load(false)
    window.addEventListener('notifications-changed', refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('notifications-changed', refresh)
      latestLoad.current++
    }
  }, [])

  async function togglePush() {
    if (!userId) return
    setPushPending(true)
    setError('')
    try {
      if (pushEnabled(userId)) await disablePush(userId)
      else await enablePush(userId)
    } catch (error) {
      setError(getErrorMessage(error))
    } finally {
      setPushPending(false)
    }
  }

  async function change(action: () => Promise<unknown>) {
    setPending(true)
    setError('')
    try {
      await action()
      window.dispatchEvent(new Event('notifications-changed'))
      await load()
    } catch (e) {
      setError(getErrorMessage(e))
    } finally {
      setPending(false)
    }
  }

  return (
    <div>
      <PageHeader title="Thông báo"
        actions={<div className="flex flex-wrap items-center justify-end gap-2">
          {pushAvailable && userId && <Button variant="outline" disabled={pushPending}
            onClick={() => void togglePush()}>{pushActive ? 'Tắt thông báo đẩy' : 'Bật thông báo đẩy'}</Button>}
          <Button disabled={pending || !items.some((item) => !item.isRead)}
            onClick={() => change(notificationApi.markAllRead)}>Đánh dấu tất cả là đã đọc</Button>
        </div>} />
      <ErrorBox message={error} />
      <div className="space-y-2">
        {items.length === 0 ? <Card><Empty text="Chưa có thông báo." /></Card> : items.map((n) => (
          <Card key={n.id} className={n.isRead ? 'opacity-70' : ''}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium">{n.title}</p>
                <p className="text-sm text-gray-500">{n.message}</p>
                <p className="mt-1 text-xs text-gray-400">{formatDate(n.createdAt)}</p>
              </div>
              <div className="flex gap-2">
                {!n.isRead && <Button variant="outline" disabled={pending}
                  onClick={() => change(() => notificationApi.markRead(n.id))}>Đánh dấu đã đọc</Button>}
                <Button variant="ghost" disabled={pending} onClick={() => {
                  if (window.confirm('Xóa thông báo này?')) void change(() => notificationApi.remove(n.id))
                }}>Xóa</Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
