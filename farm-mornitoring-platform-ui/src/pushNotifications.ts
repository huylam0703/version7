import { notificationApi } from './api/notification/notificationApi'
import { getNotificationError, PushError } from './api/notification/notificationErrors'
import { hasNotificationSession } from './api/notification/notificationSession'

const firebaseOptions = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}
const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY
const storageKey = 'notification-push-subscription'
const firebaseScope = '/firebase-cloud-messaging-push-scope'
const pushChanged = 'notification-push-changed'
let pending = Promise.resolve()
let enabling: { userId: string; controller: AbortController } | null = null
let endingUserId: string | null = null
const disabling = new Map<string, Promise<void>>()

function browserSupported() {
  return window.isSecureContext && 'serviceWorker' in navigator &&
    'Notification' in window && 'PushManager' in window
}

const configured = Object.values(firebaseOptions).every(Boolean) && Boolean(vapidKey)

function pushUnavailableReason() {
  if (window.location.origin !== 'https://fieldline.online') return 'Chỉ bật thông báo đẩy tại https://fieldline.online. Domain triển khai cũ không còn được hỗ trợ.'
  if (!browserSupported()) return 'Thông báo đẩy cần trình duyệt hỗ trợ và kết nối bảo mật.'
  if (!configured) return 'Cấu hình Firebase cho thông báo đẩy chưa đầy đủ.'
  return ''
}

async function getPushMessaging() {
  const reason = pushUnavailableReason()
  if (reason) throw new PushError(reason)
  const sdk = await import('firebase/messaging')
  if (!(await sdk.isSupported())) {
    throw new PushError('Trình duyệt này không hỗ trợ thông báo đẩy Firebase.')
  }
  // Apply fixes to existing push registrations without requiring users to re-enable push.
  const serviceWorkerRegistration = await navigator.serviceWorker.register(
    '/firebase-messaging-sw.js?v=20261204-domain1',
    { scope: firebaseScope + '/', updateViaCache: 'none' },
  )
  if (!serviceWorkerRegistration.active) {
    await new Promise<void>((resolve, reject) => {
      const worker = serviceWorkerRegistration.installing ?? serviceWorkerRegistration.waiting
      if (!worker) { reject(new PushError('Service worker chưa sẵn sàng. Vui lòng tải lại trang.')); return }
      const finish = () => {
        if (worker.state === 'activated') { cleanup(); resolve() }
        else if (worker.state === 'redundant') { cleanup(); reject(new PushError('Không thể kích hoạt thông báo đẩy.')) }
      }
      const timer = window.setTimeout(() => {
        cleanup(); reject(new PushError('Khởi tạo thông báo đẩy quá thời gian. Vui lòng thử lại.'))
      }, 15000)
      const cleanup = () => { window.clearTimeout(timer); worker.removeEventListener('statechange', finish) }
      worker.addEventListener('statechange', finish)
      finish()
    })
  }
  const { getApps, initializeApp } = await import('firebase/app')
  const app = getApps().find((item) => item.name === 'notification-push') ??
    initializeApp(firebaseOptions, 'notification-push')
  return { messaging: sdk.getMessaging(app), getToken: sdk.getToken, deleteToken: sdk.deleteToken, serviceWorkerRegistration }
}

export async function checkPushSupport() {
  try {
    await getPushMessaging()
    return ''
  } catch (error) {
    return error instanceof PushError ? error.message : 'Không thể khởi tạo thông báo đẩy trên trình duyệt.'
  }
}

function queue<T>(action: () => Promise<T>) {
  const operation = pending.then(action)
  pending = operation.then(() => {}, () => {})
  return operation
}

function readSubscription() {
  const [userId, id, status] = localStorage.getItem(storageKey)?.split(':') ?? []
  return userId && id ? { userId, id, status } : null
}

function writeSubscription(value: string | null) {
  if (value === null) localStorage.removeItem(storageKey)
  else localStorage.setItem(storageKey, value)
  window.dispatchEvent(new Event(pushChanged))
}

function residualKey(userId: string) {
  return storageKey + ':cleanup:' + userId
}

function residualIds(userId: string) {
  return new Set(localStorage.getItem(residualKey(userId))?.split(',') ?? [])
}

function saveResidualIds(userId: string, ids: Set<string>) {
  if (ids.size) localStorage.setItem(residualKey(userId), [...ids].join(','))
  else localStorage.removeItem(residualKey(userId))
}

function rememberForCleanup(userId: string, id: string) {
  saveResidualIds(userId, residualIds(userId).add(id))
}

export function getPushState(userId: string) {
  const subscription = readSubscription()
  if (subscription?.userId !== userId || subscription.status === 'inactive') return 'off'
  if (subscription.status === 'unverified' ||
    typeof Notification === 'undefined' || Notification.permission !== 'granted') return 'unverified'
  return 'enabled'
}

export function pushEnabled(userId: string) {
  return getPushState(userId) === 'enabled'
}

export function subscribeToPushState(listener: () => void) {
  window.addEventListener(pushChanged, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(pushChanged, listener)
    window.removeEventListener('storage', listener)
  }
}

async function revokeBrowserSubscription() {
  try {
    const { messaging, deleteToken } = await getPushMessaging()
    if (await deleteToken(messaging)) return
  } catch {
    // Firebase may be unavailable even though the browser still has a subscription.
  }
  if (!navigator.serviceWorker) throw new PushError('Không thể kiểm tra đăng ký đẩy của trình duyệt.')
  const registration = await navigator.serviceWorker.getRegistration(firebaseScope + '/')
  if (!registration || new URL(registration.scope).pathname.replace(/\/$/, '') !== firebaseScope) return
  const subscription = await registration.pushManager.getSubscription()
  if (subscription && !(await subscription.unsubscribe())) {
    throw new PushError('Không thể hủy đăng ký đẩy của trình duyệt. Vui lòng thử lại.')
  }
}

async function revokeOtherAccount(userId: string) {
  const previous = readSubscription()
  if (!previous || previous.userId === userId) return
  await revokeBrowserSubscription()
  if (previous.status !== 'inactive') rememberForCleanup(previous.userId, previous.id)
  writeSubscription(null)
}

export function enablePush(userId: string, requestPermission = true) {
  const reason = pushUnavailableReason()
  if (reason) return Promise.reject(new PushError(reason))
  if (enabling || endingUserId === userId || !hasNotificationSession(userId)) {
    return Promise.reject(new PushError('Chưa thể đăng ký thông báo đẩy cho phiên hiện tại.'))
  }

  const controller = new AbortController()
  enabling = { userId, controller }
  // Request permission directly from the user action, before asynchronous SDK work.
  const permission = requestPermission
    ? Notification.requestPermission().catch(() => 'denied')
    : Promise.resolve(Notification.permission)
  let interruptPermission = () => {}
  const interrupted = new Promise<null>((resolve) => { interruptPermission = () => resolve(null) })
  controller.signal.addEventListener('abort', interruptPermission, { once: true })
  return queue(async () => {
    const checkSession = () => {
      if (controller.signal.aborted || !hasNotificationSession(userId)) {
        throw new PushError('Phiên đăng nhập đã thay đổi. Vui lòng đăng nhập lại.')
      }
    }
    let requestedToken = false
    let previous: ReturnType<typeof readSubscription> = null
    try {
      checkSession()
      const { messaging, getToken, serviceWorkerRegistration } = await getPushMessaging()
      const permissionResult = await Promise.race([permission, interrupted])
      checkSession()
      if (permissionResult !== 'granted') {
        throw new PushError('Trình duyệt chưa cấp quyền hiển thị thông báo.')
      }
      if (requestPermission) await revokeOtherAccount(userId)
      checkSession()
      previous = readSubscription()
      if (!requestPermission && (previous?.userId !== userId || previous.status === 'inactive')) return
      requestedToken = true
      const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration }).catch(() => {
        throw new PushError('Không thể lấy mã đăng ký thông báo đẩy từ trình duyệt.')
      })
      checkSession()
      if (!token || token.length > 4096) {
        throw new PushError('Trình duyệt không trả mã đăng ký thông báo đẩy hợp lệ.')
      }

      const { id } = await notificationApi.registerPush(token, controller.signal)
      if (!id) throw new PushError('Máy chủ chưa trả về mã đăng ký thông báo đẩy.')
      if (controller.signal.aborted || !hasNotificationSession(userId)) {
        rememberForCleanup(userId, id)
        checkSession()
      }
      writeSubscription(userId + ':' + id)
      if (previous && previous.status !== 'inactive' && previous.id !== id) {
        rememberForCleanup(userId, previous.id)
        try {
          checkSession()
          await notificationApi.unregisterPush(previous.id, controller.signal)
          const remaining = residualIds(userId)
          remaining.delete(previous.id)
          saveResidualIds(userId, remaining)
        } catch {
          // Keep the old id so disable or logout can retry cleanup for this account.
        }
      }
    } catch (error) {
      if (requestPermission && requestedToken) await revokeBrowserSubscription().catch(() => {})
      if (!requestPermission && previous && !controller.signal.aborted && hasNotificationSession(userId) &&
        readSubscription()?.id === previous.id) {
        writeSubscription(userId + ':' + previous.id + ':unverified')
      }
      if (error instanceof PushError || controller.signal.aborted) throw error
      if (!requestedToken) throw new PushError('Không thể khởi tạo thông báo đẩy trên trình duyệt.')
      throw error
    } finally {
      controller.signal.removeEventListener('abort', interruptPermission)
      if (enabling?.controller === controller) enabling = null
    }
  })
}

export function disablePush(userId: string, signal?: AbortSignal) {
  const inFlight = disabling.get(userId)
  if (inFlight) return inFlight

  const operation = queue(async () => {
    const previous = readSubscription()
    const owned = previous?.userId === userId ? previous : null
    const remaining = residualIds(userId)
    if (owned && owned.status !== 'inactive') remaining.add(owned.id)
    const ids = [...remaining]
    const removeServer = async (id: string) => {
      if (signal?.aborted || !hasNotificationSession(userId)) {
        throw new PushError('Phiên đã hết hạn. Chưa thể xóa đăng ký đẩy trên máy chủ.')
      }
      await notificationApi.unregisterPush(id, signal)
    }
    const [server, browser] = await Promise.all([
      Promise.allSettled(ids.map(removeServer)),
      Promise.allSettled(owned ? [revokeBrowserSubscription()] : []),
    ])

    const serverFailure = server.find((result) => result.status === 'rejected')
    ids.forEach((id, index) => {
      if (server[index].status === 'fulfilled') remaining.delete(id)
    })
    const activeRemoved = !owned || !remaining.has(owned.id)
    const browserRemoved = !owned || browser[0]?.status === 'fulfilled'

    saveResidualIds(userId, remaining)
    if (owned && readSubscription()?.id === owned.id) {
      if (browserRemoved) {
        writeSubscription(null)
      } else if (activeRemoved) {
        writeSubscription(userId + ':' + owned.id + ':inactive')
      }
    }

    if (serverFailure && browserRemoved) {
      throw new PushError('Đã tắt thông báo đẩy trên trình duyệt. Đăng ký trên máy chủ chưa được xác nhận đã xóa.')
    }
    if (serverFailure?.status === 'rejected') {
      throw new PushError(getNotificationError(serverFailure.reason, 'push') + ' Trình duyệt cũng chưa hủy được đăng ký đẩy.')
    }
    if (!browserRemoved) {
      throw new PushError('Máy chủ đã ngừng gửi thông báo đẩy. Trình duyệt chưa xác nhận hủy đăng ký cục bộ.')
    }
  })
  disabling.set(userId, operation)
  const finish = () => { disabling.delete(userId) }
  void operation.then(finish, finish)
  return operation
}

async function waitForPushCleanup(action: (signal: AbortSignal) => Promise<void>) {
  const controller = new AbortController()
  let timeout = 0
  try {
    await Promise.race([
      action(controller.signal).catch(() => {}),
      new Promise<void>((resolve) => {
        timeout = window.setTimeout(() => {
          controller.abort()
          resolve()
        }, 4000)
      }),
    ])
  } finally {
    window.clearTimeout(timeout)
  }
}

export function endPushSession(userId: string) {
  endingUserId = userId
  if (enabling?.userId === userId) enabling.controller.abort()
  return waitForPushCleanup((signal) => disablePush(userId, signal))
}

export function preparePushAccount(userId: string) {
  if (endingUserId === userId) endingUserId = null
  if (enabling && enabling.userId !== userId) enabling.controller.abort()
  const previous = readSubscription()
  if (!enabling && (!previous || previous.userId === userId)) return Promise.resolve()
  return waitForPushCleanup(() => queue(() => revokeOtherAccount(userId)))
}
