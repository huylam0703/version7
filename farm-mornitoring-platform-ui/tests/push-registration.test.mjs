import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { transformWithOxc } from 'vite'

async function harness(previous, installing = false, origin = 'https://fieldline.online') {
  const entries = new Map(previous ? [['notification-push-subscription', previous]] : [])
  const calls = { token: 0, registered: 0 }
  let changed
  const worker = { state: 'installing', addEventListener: (_name, handler) => { changed = handler }, removeEventListener() {} }
  const registration = { active: installing ? null : {}, installing: worker }
  const Notification = { permission: 'granted', requestPermission: async () => 'granted' }
  const context = vm.createContext({
    AbortController, Event, Notification,
    localStorage: { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) },
    navigator: { serviceWorker: { register: async () => registration } },
    window: { location: { origin }, isSecureContext: true, Notification, PushManager: {}, setTimeout, clearTimeout, dispatchEvent() {} },
  })
  const stubs = {
    './api/notification/notificationApi': { notificationApi: { registerPush: async () => { calls.registered++; return { id: 'fresh-id' } }, unregisterPush: async () => {} } },
    './api/notification/notificationErrors': { PushError: class extends Error {}, getNotificationError: error => error.message },
    './api/notification/notificationSession': { hasNotificationSession: () => true },
    'firebase/app': { getApps: () => [], initializeApp: () => ({}) },
    'firebase/messaging': { isSupported: async () => true, getMessaging: () => ({}), deleteToken: async () => true,
      getToken: async (_messaging, options) => { assert.ok(options.serviceWorkerRegistration.active); calls.token++; return 'fresh-token' } },
  }
  async function stub(id) {
    const values = stubs[id]
    if (!values) throw new Error(`Missing module ${id}`)
    const module = new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value)
    }, { context })
    await module.link(() => {}); await module.evaluate(); return module
  }
  const file = 'src/pushNotifications.ts'
  const { code } = await transformWithOxc(fs.readFileSync(file, 'utf8'), file)
  const module = new vm.SourceTextModule(code, { context, importModuleDynamically: stub,
    initializeImportMeta: meta => { meta.env = { VITE_FIREBASE_API_KEY: 'test', VITE_FIREBASE_PROJECT_ID: 'test', VITE_FIREBASE_MESSAGING_SENDER_ID: 'test', VITE_FIREBASE_APP_ID: 'test', VITE_FIREBASE_VAPID_KEY: 'test' } },
  })
  await module.link(stub); await module.evaluate()
  return { api: module.namespace, calls, entries, activate() { registration.active = {}; worker.state = 'activated'; changed?.() } }
}

test('first enable waits for service worker activation before requesting an FCM token', async () => {
  const h = await harness(null, true)
  const enabling = h.api.enablePush('user-1')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.calls.token, 0)
  h.activate()
  await enabling
  assert.equal(h.calls.registered, 1)
  assert.equal(h.entries.get('notification-push-subscription'), 'user-1:fresh-id')
})

test('existing and previously unverified subscriptions refresh their token and server registration', async () => {
  for (const previous of ['user-1:old-id', 'user-1:old-id:unverified']) {
    const h = await harness(previous)
    await h.api.enablePush('user-1', false)
    assert.equal(h.calls.token, 1)
    assert.equal(h.calls.registered, 1)
    assert.equal(h.api.getPushState('user-1'), 'enabled')
  }
})

test('old tunnel and localhost origins cannot register Firebase push tokens', async () => {
  for (const origin of ['https://old.trycloudflare.com', 'http://localhost:5173']) {
    const h = await harness(null, false, origin)
    await assert.rejects(h.api.enablePush('user-1'), /fieldline\.online/)
    assert.equal(h.calls.token, 0)
    assert.equal(h.calls.registered, 0)
  }
})
