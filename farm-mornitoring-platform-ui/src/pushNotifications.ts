import axiosClient from './api/axiosClient'

const firebaseOptions = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}
const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY
const storageKey = 'notification-push-subscription'
const endpoint = '/v1/notifications/push-subscriptions'
let pending = Promise.resolve()

export const pushAvailable = window.isSecureContext && 'serviceWorker' in navigator &&
  'Notification' in window && Object.values(firebaseOptions).every(Boolean) && Boolean(vapidKey)

async function getPushMessaging() {
  const sdk = await import('firebase/messaging')
  if (!pushAvailable || !(await sdk.isSupported())) {
    throw new Error('Push notifications are unavailable in this browser.')
  }
  const { getApps, initializeApp } = await import('firebase/app')
  const app = getApps().find((item) => item.name === 'notification-push') ??
    initializeApp(firebaseOptions, 'notification-push')
  return { messaging: sdk.getMessaging(app), getToken: sdk.getToken, deleteToken: sdk.deleteToken }
}

export function pushEnabled(userId: string) {
  return localStorage.getItem(storageKey)?.startsWith(userId + ':') === true
}

export function enablePush(userId: string, requestPermission = true) {
  // Request permission in the click handler before awaiting network or worker startup.
  const permission = requestPermission ? Notification.requestPermission() : Promise.resolve(Notification.permission)
  const operation = pending.then(async () => {
    if (await permission !== 'granted') throw new Error('Browser notification permission is required.')
    const { messaging, getToken } = await getPushMessaging()
    const token = await getToken(messaging, { vapidKey })
    if (!token) throw new Error('The browser did not return a push token.')

    const previous = localStorage.getItem(storageKey)
    const { data } = await axiosClient.put<{ id: string }>(endpoint, { token }, { timeout: 10000 })
    localStorage.setItem(storageKey, userId + ':' + data.id)
    if (previous?.startsWith(userId + ':') && previous !== userId + ':' + data.id) {
      await axiosClient.delete(endpoint + '/' + previous.split(':')[1], { timeout: 10000 })
    }
  })
  pending = operation.catch(() => {})
  return operation
}

export function disablePush(userId: string) {
  const operation = pending.then(async () => {
    if (!pushEnabled(userId)) return
    const id = localStorage.getItem(storageKey)?.split(':')[1]
    const [server, firebase] = await Promise.allSettled([
      axiosClient.delete(endpoint + '/' + id, { timeout: 10000 }),
      getPushMessaging().then(({ messaging, deleteToken }) => deleteToken(messaging)),
    ])
    if (server.status === 'rejected' && !(firebase.status === 'fulfilled' && firebase.value)) {
      const registration = await navigator.serviceWorker?.getRegistration('/firebase-cloud-messaging-push-scope')
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription && !(await subscription.unsubscribe())) {
        throw new Error('Could not disable push notifications. Try again.')
      }
    }
    if (pushEnabled(userId)) localStorage.removeItem(storageKey)
  })
  pending = operation.catch(() => {})
  return operation
}
