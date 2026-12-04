import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useOutletContext } from 'react-router-dom'
import { useAuth } from '../../AuthContext'
import { getNotificationError } from '../../api/notification/notificationErrors'
import { Badge, Button, Card, Empty, ErrorBox, PageHeader } from '../../components/Ui'
import type { NotificationsState } from '../../components/useNotifications'
import { formatDate } from '../../helpers'
import {
  checkPushSupport, disablePush, enablePush, getPushState, subscribeToPushState,
} from '../../pushNotifications'
import { CreateNotificationModal } from './CreateNotificationModal'
import { EmailNotificationSettings } from '../../components/EmailNotificationSettings'
import { AlertContent, NotificationAlertTitle } from '../../components/AlertContent'
import { useAlertMissionNames } from '../../hooks/useAlertMissionNames'
import { alertMissionId } from '../../utils/alertPresentation'

function NotificationType({ type }: { type: string }) {
  switch (type.trim().toUpperCase()) {
    case 'ALERT': return <Badge color="orange">Cảnh báo</Badge>
    case 'MISSION': return <Badge color="blue">Nhiệm vụ</Badge>
    case 'SYSTEM': return <Badge color="gray">Hệ thống</Badge>
    default: return <Badge color="gray">{type || 'Khác'}</Badge>
  }
}

function NotificationHeader({ userId, children }: { userId: string; children: ReactNode }) {
  const pushState = useSyncExternalStore(subscribeToPushState, () => getPushState(userId))
  const enabled = pushState === 'enabled'
  const needsVerification = pushState === 'unverified'
  const [unavailable, setUnavailable] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const active = useRef(false)
  const changing = useRef(false)

  useEffect(() => {
    active.current = true
    void checkPushSupport().then((message) => {
      if (active.current) setUnavailable(message)
    })
    return () => { active.current = false }
  }, [])

  async function changePush(turnOff: boolean) {
    if (changing.current) return
    changing.current = true
    setPending(true)
    setError('')
    setSuccess('')
    try {
      if (turnOff) await disablePush(userId)
      else await enablePush(userId)
      if (active.current) setSuccess(turnOff ? 'Đã tắt thông báo đẩy.' : 'Đã bật thông báo đẩy.')
    } catch (requestError) {
      if (active.current) setError(getNotificationError(requestError, 'push'))
    } finally {
      changing.current = false
      if (active.current) setPending(false)
    }
  }

  return (
    <>
      <PageHeader title="Thông báo" actions={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" disabled={pending || (!enabled && unavailable !== '')}
            onClick={() => void changePush(enabled)}>
            {pending ? 'Đang xử lý…' : enabled ? 'Tắt thông báo đẩy' : 'Bật thông báo đẩy'}
          </Button>
          {needsVerification && (
            <Button variant="outline" disabled={pending} onClick={() => void changePush(true)}>Tắt thông báo đẩy</Button>
          )}

          {children}
        </div>
      } />
      {unavailable && <p className="mb-3 text-sm text-muted">{unavailable}</p>}
      {needsVerification && !error && (
        <ErrorBox message="Chưa xác nhận được đăng ký thông báo đẩy. Bạn có thể bật lại." />
      )}
      <ErrorBox message={error} />
      {success && <p role="status" className="mb-3 text-sm text-green-700">{success}</p>}
    </>
  )
}

export function NotificationsPage() {
  const { user } = useAuth()
  const { inbox, unread, sessionActive, pending, actionError, success, refresh, change, create } =
    useOutletContext<NotificationsState>()
  const [createOpen, setCreateOpen] = useState(false)
  const missionNames = useAlertMissionNames(inbox.value ?? [], user?.userId ?? '')
  const isAdmin = user?.role === 'ADMIN'
  const hasUnread = unread.value !== null ? unread.value > 0 : inbox.value?.some((item) => !item.isRead)

  if (!sessionActive || !user) {
    return <div><PageHeader title="Thông báo" /><ErrorBox message="Phiên đăng nhập đã kết thúc." /></div>
  }

  return (
    <div>
      <EmailNotificationSettings key={user.userId} />
      <NotificationHeader userId={user.userId}>
        {isAdmin && <Button onClick={() => setCreateOpen(true)}>Tạo thông báo</Button>}
        <Button disabled={pending || !hasUnread} onClick={() => void change('read-all')}>
          Đánh dấu tất cả là đã đọc
        </Button>
      </NotificationHeader>
      <ErrorBox message={actionError} />
      <ErrorBox message={inbox.error && (inbox.value === null ? inbox.error : 'Danh sách chưa được cập nhật. ' + inbox.error)} />
      <ErrorBox message={unread.error && 'Chưa cập nhật được số thông báo chưa đọc. ' + unread.error} />
      {(inbox.error || unread.error) && (
        <div className="mb-3">
          <Button variant="outline" onClick={refresh} disabled={inbox.loading || unread.loading || pending}>Thử lại</Button>
        </div>
      )}
      {success && <p role="status" className="mb-3 text-sm text-green-700">{success}</p>}
      {!inbox.error && (inbox.value === null || inbox.loading) && (
        <p role="status" className="mb-3 text-sm text-muted">
          {inbox.value === null ? 'Đang tải thông báo…' : 'Đang cập nhật thông báo…'}
        </p>
      )}
      <div className="space-y-2">
        {inbox.value?.length === 0 && !inbox.loading && !inbox.error && <Card><Empty text="Chưa có thông báo." /></Card>}
        {inbox.value?.map((item) => (
          <Card key={item.id} className={item.isRead ? 'opacity-70' : ''}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 break-words">
                <div className="flex flex-wrap items-center gap-2">
                  <NotificationAlertTitle title={item.title} />
                  <NotificationType type={item.type} />
                  {!item.isRead && <Badge color="green">Chưa đọc</Badge>}
                </div>
                <p className="whitespace-pre-wrap text-sm text-gray-500"><AlertContent message={item.message}
                  missionName={missionNames[(alertMissionId(item.message) ?? '').toLowerCase()]} /></p>
                <p className="mt-1 text-xs text-gray-400">{formatDate(item.createdAt)}</p>
              </div>
              <div className="flex gap-2">
                {!item.isRead && <Button variant="outline" disabled={pending}
                  onClick={() => void change('read', item.id)}>Đánh dấu đã đọc</Button>}
                <Button variant="ghost" disabled={pending} onClick={() => {
                  if (window.confirm('Xóa thông báo này?')) void change('delete', item.id)
                }}>Xóa</Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
      {isAdmin && createOpen && <CreateNotificationModal create={create} onClose={() => setCreateOpen(false)} />}
    </div>
  )
}
