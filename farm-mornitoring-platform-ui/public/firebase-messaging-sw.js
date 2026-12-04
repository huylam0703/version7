self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let id
  try {
    id = event.data?.json()?.data?.notificationId
  } catch {
    return
  }
  if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id)) return

  event.waitUntil((async () => {
    await self.registration.showNotification('Farm Monitoring', {
      body: 'You have a new notification.',
      tag: id,
      data: { url: self.NOTIFICATIONS_URL },
      renotify: false,
    })
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    await Promise.allSettled(windows.map(async (client) => {
      client.postMessage({ type: 'notifications-changed' })
    }))
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    // Always open the public domain, even when this worker came from an old tunnel.
    const url = self.NOTIFICATIONS_URL
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find((client) => client.url === url)
    if (existing) await existing.focus()
    else await self.clients.openWindow(url)
  })())
})
self.NOTIFICATIONS_URL = 'https://fieldline.online/notifications'

