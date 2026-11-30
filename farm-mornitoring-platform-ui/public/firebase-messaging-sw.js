self.addEventListener('push', (event) => {
  let id
  try {
    id = event.data?.json()?.data?.notificationId
  } catch {
    return
  }
  if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id)) return

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) client.postMessage({ type: 'notifications-changed' })
    if (windows.some((client) => client.visibilityState === 'visible')) return

    await self.registration.showNotification('Farm Monitoring', {
      body: 'You have a new notification.',
      tag: id,
      renotify: false,
    })
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const url = new URL('/notifications', self.location.origin).href
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const existing = windows.find((client) => client.url === url)
    if (existing) await existing.focus()
    else await self.clients.openWindow(url)
  })())
})
