import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const script = readFileSync(new URL('../public/firebase-messaging-sw.js', import.meta.url), 'utf8')
const origin = 'https://farm.test'
const notificationId = '01234567-89ab-4def-8123-456789abcdef'

function serviceWorker(windows = []) {
  const handlers = new Map()
  const shown = []
  const opened = []
  const self = {
    addEventListener: (name, handler) => handlers.set(name, handler),
    location: { origin },
    clients: {
      matchAll: async () => windows,
      openWindow: async (url) => opened.push(url),
    },
    registration: {
      showNotification: async (title, options) => shown.push({ title, ...options }),
    },
  }
  runInNewContext(script, { self, URL })

  async function fire(name, fields) {
    let task
    handlers.get(name)({ ...fields, waitUntil: (promise) => { task = promise } })
    await task
  }

  return { fire, shown, opened }
}

const validPush = { data: { json: () => ({ data: { notificationId, message: 'private content' } }) } }

test('refreshes a visible page and also displays a system notification', async () => {
  const messages = []
  const worker = serviceWorker([{
    visibilityState: 'visible',
    postMessage: (message) => messages.push(message.type),
  }])
  await worker.fire('push', validPush)
  assert.deepEqual(messages, ['notifications-changed'])
  assert.equal(worker.shown.length, 1)
})

test('displays a generic notification with a stable tag when the page is hidden or closed', async () => {
  for (const windows of [[], [{ visibilityState: 'hidden', postMessage() {} }]]) {
    const worker = serviceWorker(windows)
    await worker.fire('push', validPush)
    await worker.fire('push', validPush)
    assert.deepEqual(worker.shown.map(({ tag, body, renotify }) => ({ tag, body, renotify })),
      Array(2).fill({ tag: notificationId, body: 'You have a new notification.', renotify: false }))
  }
})

test('ignores missing, malformed and unrelated push payloads', async () => {
  const worker = serviceWorker()
  for (const payload of [
    {},
    { data: { json: () => JSON.parse('{') } },
    { data: { json: () => ({ data: { notificationId: 'invalid' } }) } },
    { data: { json: () => ({ notification: { title: 'Unrelated' } }) } },
  ]) {
    await worker.fire('push', payload)
  }
  assert.equal(worker.shown.length, 0)
})

test('opens the inbox or focuses its existing tab on click', async () => {
  const url = 'https://fieldline.online/notifications'
  let closed = 0
  let focused = 0
  const click = { notification: { close: () => { closed++ } } }
  const worker = serviceWorker()
  await worker.fire('notificationclick', click)
  assert.deepEqual(worker.opened, [url])

  const existing = serviceWorker([{ url, focus: async () => { focused++ } }])
  await existing.fire('notificationclick', click)
  assert.equal(focused, 1)
  assert.equal(closed, 2)
  assert.deepEqual(existing.opened, [])
})

test('a notification from an old origin cannot open or focus the old domain', async () => {
  let focusedOldDomain = false
  const worker = serviceWorker([{ url: origin + '/notifications', focus: async () => { focusedOldDomain = true } }])
  await worker.fire('push', validPush)
  assert.equal(worker.shown[0].data.url, 'https://fieldline.online/notifications')
  await worker.fire('notificationclick', { notification: { close() {} } })
  assert.equal(focusedOldDomain, false)
  assert.deepEqual(worker.opened, ['https://fieldline.online/notifications'])
})
