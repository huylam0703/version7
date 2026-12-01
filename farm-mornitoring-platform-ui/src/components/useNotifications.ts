import { useCallback, useEffect, useRef, useState } from 'react'
import { notificationApi } from '../api/notification/notificationApi'
import { getNotificationError } from '../api/notification/notificationErrors'
import { hasNotificationSession } from '../api/notification/notificationSession'
import type { UserRole } from '../types/auth'
import type { CreateNotificationRequest } from '../types/notification'

type Resource<T> = { value: T | null; loading: boolean; error: string }

function useNotificationResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<Resource<T>>({ value: null, loading: false, error: '' })
  const request = useRef<AbortController | null>(null)

  const cancel = useCallback(() => {
    request.current?.abort()
    request.current = null
  }, [])

  useEffect(() => cancel, [cancel])

  const refresh = useCallback(async () => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setState((previous) => ({ ...previous, loading: true }))
    try {
      const value = await load(controller.signal)
      if (!controller.signal.aborted) setState({ value, loading: false, error: '' })
    } catch (error) {
      if (!controller.signal.aborted) {
        setState((previous) => ({ ...previous, loading: false, error: getNotificationError(error) }))
      }
    } finally {
      if (request.current === controller) request.current = null
    }
  }, [load])

  return { state, setState, refresh, cancel }
}

export function useNotifications(userId: string, role: UserRole, wantsList: boolean) {
  const loadInbox = useCallback(async (signal: AbortSignal) => {
    const items = await notificationApi.list(signal)
    return items.filter((item) => item.userId.toLowerCase() === userId.toLowerCase())
  }, [userId])
  const { state: inbox, refresh: refreshInbox, cancel: cancelInbox, setState: setInbox } =
    useNotificationResource(loadInbox)
  const { state: unread, refresh: refreshUnread, cancel: cancelUnread, setState: setUnread } =
    useNotificationResource(notificationApi.unreadCount)
  const listRequested = useRef(wantsList)
  const session = useRef<AbortController | null>(null)
  const mutation = useRef(false)
  const creating = useRef(false)
  const [sessionActive, setSessionActive] = useState(true)
  const [pending, setPending] = useState(false)
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')

  const canRequest = useCallback(() =>
    Boolean(session.current && !session.current.signal.aborted && hasNotificationSession(userId, role)),
  [role, userId])

  const refresh = useCallback(() => {
    if (!canRequest() || mutation.current) return
    void refreshUnread()
    if (listRequested.current) void refreshInbox()
  }, [canRequest, refreshInbox, refreshUnread])

  useEffect(() => {
    const controller = new AbortController()
    session.current = controller
    const cancel = () => {
      controller.abort()
      cancelInbox()
      cancelUnread()
      mutation.current = false
      creating.current = false
    }
    const expire = () => {
      cancel()
      window.clearInterval(interval)
      setSessionActive(false)
      setInbox({ value: null, loading: false, error: 'Phiên đăng nhập đã kết thúc.' })
      setUnread({ value: null, loading: false, error: '' })
      setPending(false)
      setActionError('')
      setSuccess('')
    }
    const checkAccount = (event: StorageEvent) => {
      if ((event.key === 'user' || event.key === 'token' || event.key === null) && !canRequest()) expire()
    }
    const fromWorker = (event: MessageEvent) => {
      if (event.data?.type === 'notifications-changed') {
        window.dispatchEvent(new Event('notifications-changed'))
      }
    }

    refresh()
    const interval = window.setInterval(refresh, 10000)
    window.addEventListener('notifications-changed', refresh)
    window.addEventListener('session-expired', expire)
    window.addEventListener('notifications-session-ended', expire)
    window.addEventListener('storage', checkAccount)
    navigator.serviceWorker?.addEventListener('message', fromWorker)
    return () => {
      cancel()
      window.clearInterval(interval)
      window.removeEventListener('notifications-changed', refresh)
      window.removeEventListener('session-expired', expire)
      window.removeEventListener('notifications-session-ended', expire)
      window.removeEventListener('storage', checkAccount)
      navigator.serviceWorker?.removeEventListener('message', fromWorker)
    }
  }, [canRequest, cancelInbox, cancelUnread, refresh, setInbox, setUnread])

  useEffect(() => {
    listRequested.current = wantsList
    if (wantsList && canRequest() && !mutation.current) void refreshInbox()
  }, [canRequest, refreshInbox, wantsList])

  async function change(action: 'read' | 'read-all' | 'delete', id?: string) {
    const signal = session.current?.signal
    if (!signal || !canRequest() || mutation.current || (action !== 'read-all' && !id)) return false
    mutation.current = true
    cancelInbox()
    cancelUnread()
    setInbox((previous) => ({ ...previous, loading: false }))
    setUnread((previous) => ({ ...previous, loading: false }))
    setPending(true)
    setActionError('')
    setSuccess('')
    try {
      let message = 'Đã xóa thông báo.'
      if (action === 'read-all') {
        const result = await notificationApi.markAllRead(signal)
        message = `Đã đánh dấu đã đọc ${result.updatedCount} thông báo.`
      } else if (id && action === 'read') {
        await notificationApi.markRead(id, signal)
        message = 'Đã đánh dấu thông báo là đã đọc.'
      } else if (id) {
        await notificationApi.remove(id, signal)
      }
      if (signal.aborted || !canRequest()) return false
      setInbox((previous) => ({
        ...previous,
        value: previous.value?.flatMap((item) => {
          if (action === 'delete' && item.id === id) return []
          if (action === 'read-all' || item.id === id) return [{ ...item, isRead: true }]
          return [item]
        }) ?? null,
      }))
      setSuccess(message)
      setUnread({ value: null, loading: false, error: '' })
      mutation.current = false
      window.dispatchEvent(new Event('notifications-changed'))
      return true
    } catch (error) {
      if (!signal.aborted && canRequest()) {
        setActionError(getNotificationError(error))
        mutation.current = false
        refresh()
      }
      return false
    } finally {
      if (!signal.aborted) {
        mutation.current = false
        setPending(false)
      }
    }
  }

  async function create(request: CreateNotificationRequest) {
    const signal = session.current?.signal
    if (!signal || role !== 'ADMIN' || !canRequest() || creating.current) return false
    creating.current = true
    try {
      await notificationApi.create(request, signal)
      if (signal.aborted || !canRequest()) return false
      setSuccess('Đã tạo thông báo.')
      if (request.userId.toLowerCase() === userId.toLowerCase()) {
        cancelInbox()
        cancelUnread()
        window.dispatchEvent(new Event('notifications-changed'))
      }
      return true
    } finally {
      if (!signal.aborted) creating.current = false
    }
  }

  return { inbox, unread, sessionActive, pending, actionError, success, refresh, change, create }
}

export type NotificationsState = ReturnType<typeof useNotifications>
