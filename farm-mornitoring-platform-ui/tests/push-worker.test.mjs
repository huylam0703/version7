import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync('public/firebase-messaging-sw.js', 'utf8')
function worker(windows) {
  const listeners = {}, shown = [], messages = []
  let activated = false, claimed = false
  const self = {
    addEventListener: (type, handler) => { listeners[type] = handler },
    skipWaiting: async () => { activated = true },
    clients: { claim: async () => { claimed = true }, matchAll: async () => windows.map(visibilityState => ({
      visibilityState, postMessage: message => messages.push(message),
    })) },
    registration: { showNotification: async (title, options) => shown.push({ title, options }) },
  }
  vm.runInNewContext(source, { self, URL })
  return { shown, messages, listeners, get activated() { return activated }, get claimed() { return claimed } }
}

test('push displays an OS notification with visible, hidden or no website windows', async () => {
  for (const windows of [['visible'], ['hidden'], [], ['visible', 'hidden']]) {
    const w = worker(windows)
    let done
    w.listeners.push({ data: { json: () => ({ data: { notificationId: '1593b06a-b4d1-43cc-b90b-d64647958922' } }) }, waitUntil: promise => { done = promise } })
    await done
    assert.equal(w.shown.length, 1)
    assert.equal(w.messages.length, windows.length)
    assert.equal(w.shown[0].options.tag, '1593b06a-b4d1-43cc-b90b-d64647958922')
  }
})

test('worker rejects malformed messages and activates a fixed version immediately', async () => {
  const w = worker([])
  w.listeners.push({ data: { json: () => ({ data: { notificationId: 'bad' } }) } })
  assert.equal(w.shown.length, 0)
  let done
  w.listeners.install({ waitUntil: promise => { done = promise } }); await done
  w.listeners.activate({ waitUntil: promise => { done = promise } }); await done
  assert.equal(w.activated, true)
  assert.equal(w.claimed, true)
})

test('a detached page cannot prevent creation of a system notification', async () => {
  const handlers = {}, shown = []
  vm.runInNewContext(source, { self: {
    addEventListener: (event, handler) => { handlers[event] = handler },
    clients: { matchAll: async () => [{ postMessage() { throw new Error('Detached window') } }] },
    registration: { showNotification: async () => shown.push(true) },
  } })
  let done
  handlers.push({ data: { json: () => ({ data: { notificationId: '1593b06a-b4d1-43cc-b90b-d64647958922' } }) }, waitUntil: promise => { done = promise } })
  await done
  assert.equal(shown.length, 1)
})
