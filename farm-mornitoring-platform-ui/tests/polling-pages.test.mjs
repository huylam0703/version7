// Simulated frontend tests: fake timers, API responses and React hook lifecycle.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithOxc } from 'vite'

async function load(file, imports = {}, globals = {}) {
  const { code } = await transformWithOxc(fs.readFileSync(file, 'utf8'), file, { jsx: { runtime: 'automatic' } })
  const context = vm.createContext({ AbortController, ...globals })
  const module = new vm.SourceTextModule(code, { context })
  await module.link(async id => {
    const values = id in imports ? imports[id] : id.endsWith('/helpers') ? await load('src/helpers.ts') : await import(id)
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const key of Object.keys(values)) this.setExport(key, values[key])
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}
const flush = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const types = await load('src/types.ts')
const helpers = await load('src/helpers.ts')
const errorHandler = await load('src/api/errorHandler.ts')
const grouping = await load('src/utils/latestSensorReadings.ts')
const readingComponent = await load('src/components/SensorNodeReadings.tsx', { '../types': types, '../helpers': helpers })
const ui = {
  Card: ({ children }) => React.createElement('article', null, children),
  Table: ({ children }) => React.createElement('table', null, React.createElement('tbody', null, children)),
  Empty: ({ text }) => React.createElement('p', null, text),
  ErrorBox: ({ message }) => React.createElement('aside', null, message),
  PageHeader: () => null, Button: ({ children }) => React.createElement('button', null, children),
  Select: ({ children }) => React.createElement('select', null, children),
  sensorStatusBadge: status => status, missionBadge: status => status,
}
function walk(value, predicate) {
  if (!value || typeof value !== 'object') return []
  if (Array.isArray(value)) return value.flatMap(child => walk(child, predicate))
  return [...(predicate(value) ? [value] : []), ...walk(value.props?.children, predicate)]
}
async function harness() {
  const slots = []; const cleanups = []; const timers = new Map()
  let cursor = 0; let queued = []; let timerId = 0
  const changed = (old, next) => !old || next.some((value, i) => value !== old[i])
  const react = {
    ...React,
    useState: initial => {
      const i = cursor++
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value }]
    },
    useRef: initial => { const i = cursor++; return slots[i] ?? (slots[i] = { current: initial }) },
    useMemo: (fn, deps) => {
      const i = cursor++
      if (changed(slots[i]?.deps, deps)) slots[i] = { deps, value: fn() }
      return slots[i].value
    },
    useEffect: (fn, deps) => {
      const i = cursor++
      if (changed(slots[i], deps)) {
        slots[i] = deps
        queued.push(() => { cleanups[i]?.(); cleanups[i] = fn() })
      }
    },
  }
  react.useCallback = (fn, deps) => react.useMemo(() => fn, deps)
  const window = {
    setTimeout: (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId },
    clearTimeout: id => timers.delete(id),
  }
  const polling = await load('src/hooks/usePollingResource.ts', { react, '../api/errorHandler': errorHandler }, { window })
  return {
    react, polling, timers,
    render: component => {
      cursor = 0
      const tree = component()
      const effects = queued; queued = []; effects.forEach(fn => fn())
      return tree
    },
    tick: async () => {
      const pending = [...timers]; timers.clear()
      for (const [, timer] of pending) { assert.equal(timer.delay, 5000); timer.fn() }
      await flush()
    },
    cleanup: () => { cleanups.forEach(fn => fn?.()) },
  }
}

test('sensor monitor polls values/status, retains filters and successful resources on errors, recovers and cleans up', async () => {
  const h = await harness()
  let farmCalls = 0; let zoneCalls = 0; let value = 20; let fail = false; let stale
  const signals = []; const nodeFilters = []; const readingFilters = []
  const node = { id: 'n', code: 'device', name: 'Node', status: 'online', sensorType: 'airTemperature', farmId: 'farm', zoneId: 'zone' }
  const { SensorMonitorPage } = await load('src/pages/admin/SensorMonitorPage.tsx', {
    react: h.react,
    '../../hooks/usePollingResource': h.polling,
    '../../api/farm-device/farmApi': { farmApi: { list: async () => { farmCalls++; return [] } } },
    '../../api/farm-device/zoneApi': { zoneApi: { list: async () => { zoneCalls++; return [] } } },
    '../../api': { sensorApi: {
      list: async (filters, signal) => { signals.push(signal); nodeFilters.push(filters); return [{ ...node }] },
      latest: async (filters, signal) => {
        signals.push(signal); readingFilters.push(filters)
        if (stale) return stale.promise
        if (fail) throw new Error('offline')
        return ['airTemperature', 'airHumidity', 'lightIntensity'].map((sensorType, i) => ({ id: String(i), sensorNodeId: 'n', sensorType, value: value + i, unit: '%', recordedAt: '2026-12-02T00:00:00Z' }))
      },
    } },
    '../../types': types, '../../helpers': helpers, '../../components/Ui': ui,
    '../../components/MapView': { MapView: () => null },
    '../../components/SensorNodeReadings': readingComponent,
    '../../utils/latestSensorReadings': grouping,
  })
  const render = () => h.render(SensorMonitorPage)
  const html = () => renderToStaticMarkup(render())
  render(); await flush()
  assert.ok(html().includes('20.0')); assert.equal(h.timers.size, 2)
  value = 30; node.status = 'maintenance'; await h.tick()
  assert.ok(html().includes('30.0') && html().includes('maintenance'))
  assert.equal(farmCalls, 1); assert.equal(zoneCalls, 1)
  fail = true; await h.tick()
  assert.ok(html().includes('30.0') && html().includes('Dữ liệu có thể chưa được cập nhật'))
  assert.ok(!html().includes('Đang tải dữ liệu cảm biến'))
  fail = false; value = 40; await h.tick()
  assert.ok(html().includes('40.0')); assert.ok(!html().includes('Dữ liệu có thể chưa được cập nhật'))
  const selects = walk(render(), el => el.type === ui.Select)
  selects[0].props.onChange({ target: { value: 'farm' } })
  render(); await flush()
  walk(render(), el => el.type === ui.Select)[1].props.onChange({ target: { value: 'zone' } })
  render(); await flush()
  // Hold a previous reading request while switching type; its late response must be ignored.
  stale = deferred(); await h.tick(); const oldSignal = signals.at(-1)
  const old = stale; stale = undefined
  walk(render(), el => el.type === ui.Select)[2].props.onChange({ target: { value: 'airHumidity' } })
  render(); await flush()
  assert.equal(oldSignal.aborted, true)
  old.resolve([{ id: 'old', sensorNodeId: 'n', sensorType: 'airHumidity', value: 999 }]); await flush()
  assert.ok(!html().includes('999'))
  assert.equal(nodeFilters.at(-1).farmId, 'farm'); assert.equal(nodeFilters.at(-1).zoneId, 'zone')
  assert.equal(readingFilters.at(-1).sensorType, 'airHumidity')
  await h.tick()
  const current = walk(render(), el => el.type === ui.Select)
  assert.deepEqual(current.map(el => el.props.value), ['farm', 'zone', 'airHumidity'])
  h.cleanup(); assert.equal(h.timers.size, 0)
  assert.ok(signals.every(signal => signal.aborted))
})

test('mission list polls confirmed status, caches names, keeps data on errors, serializes requests and stops after unmount', async () => {
  const h = await harness()
  const calls = []; let status = 'planned'; let fail = false; let pending
  const { MissionsPage } = await load('src/pages/operator/MissionsPage.tsx', {
    react: h.react, '../../hooks/usePollingResource': h.polling,
    'react-router-dom': { Link: ({ children }) => React.createElement('a', null, children) },
    '../../api': { missionApi: { list: async (signal, includeNames) => {
      calls.push({ signal, includeNames })
      if (pending) return pending.promise
      if (fail) throw new Error('offline')
      return [{ id: 'm', name: 'Mission', status, farmId: 'f', ...(includeNames ? { farmName: 'Farm Name' } : {}) }]
    } } },
    '../../components/Ui': ui, '../../helpers': helpers,
  })
  const render = () => h.render(MissionsPage)
  const html = () => renderToStaticMarkup(render())
  render(); await flush(); assert.ok(html().includes('planned'))
  status = 'running'; await h.tick()
  assert.ok(html().includes('running')); assert.ok(html().includes('Farm Name'))
  assert.deepEqual(calls.map(call => call.includeNames), [true, false])
  fail = true; await h.tick()
  assert.ok(html().includes('running')); assert.ok(html().includes('Danh sách có thể chưa được cập nhật'))
  assert.ok(!html().includes('Đang tải nhiệm vụ'))
  fail = false; status = 'completed'; await h.tick()
  assert.ok(html().includes('completed')); assert.ok(!html().includes('Danh sách có thể chưa được cập nhật'))
  pending = deferred(); await h.tick(); const count = calls.length
  await h.tick(); assert.equal(calls.length, count); assert.equal(h.timers.size, 0)
  h.cleanup(); assert.equal(calls.at(-1).signal.aborted, true)
  pending.resolve([{ id: 'm', name: 'STALE', status: 'failed' }]); await flush()
  assert.equal(h.timers.size, 0); assert.ok(!html().includes('STALE'))
})

test('mission API forwards abort to every page, can skip metadata and maps all actual backend statuses', async () => {
  const requests = []; let metadata = 0
  const statuses = ['DRAFT', 'PLANNED', 'RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED']
  const { missionApi } = await load('src/api/operator/missionApi.ts', {
    '../axiosClient': { default: { get: async (url, config) => {
      requests.push({ url, ...config })
      return { data: { result: { totalPages: 2, content: config.params.page === 0
        ? statuses.slice(0, 4).map(status => ({ missionId: status, status }))
        : statuses.slice(4).map(status => ({ missionId: status, status })) } } }
    } } },
    '../farm-device/farmApi': { farmApi: { list: async () => { metadata++; return [] } } },
    '../farm-device/uavApi': { uavApi: { list: async () => { metadata++; return [] } } },
    '../farm-device/gatewayApi': { gatewayApi: { list: async () => { metadata++; return [] } } },
  })
  const signal = new AbortController().signal
  const rows = await missionApi.list(signal, false)
  assert.equal(rows.map(row => row.status).join(','), statuses.map(status => status.toLowerCase()).join(','))
  assert.equal(metadata, 0); assert.equal(requests.length, 2)
  assert.ok(requests.every(request => request.url === '/v1/missions' && request.signal === signal))
})
