// API/component tests with simulated responses; these do not certify live event delivery.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import * as React from 'react'
import { transformWithOxc } from 'vite'

async function load(file, imports = {}, globals = {}) {
  const { code } = await transformWithOxc(fs.readFileSync(file, 'utf8'), file, { jsx: { runtime: 'automatic' } })
  const context = vm.createContext({ AbortController, URLSearchParams, ...globals })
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
const dto = (id, status = 'NEW', severity = 'HIGH') => ({ id, status, severity, alertType: 'OUT_OF_RANGE', nodeId: null, missionId: 'mission', readingId: null, message: id, createdAt: '2026-12-01T00:00:00Z' })
const errorHandler = await load('src/api/errorHandler.ts')
const alertPresentation = await load('src/utils/alertPresentation.ts')
const alertContent = await load('src/components/AlertContent.tsx', { '../utils/alertPresentation': alertPresentation })

test('TC01-03,14: real URLs, six backend filters, sort, dedup and exact four severities', async () => {
  let request
  const { alertApi } = await load('src/api/alert/alertApi.ts', { '../axiosClient': { default: {
    get: async (url, config) => {
      request = { url, ...config }
      return { data: { result: [dto('old', 'NEW', 'LOW'), { ...dto('new'), createdAt: '2026-12-02T00:00:00Z' }, dto('old', 'NEW', 'LOW')] } }
    },
  } } })
  const signal = new AbortController().signal
  const rows = await alertApi.list({ farmId: 'farm', nodeId: 'node', missionId: 'mission', alertType: 'OUT_OF_RANGE', status: 'acknowledged', severity: 'high' }, signal)
  assert.equal(request.url, '/v1/alerts')
  assert.equal(JSON.stringify(request.params), JSON.stringify({ farmId: 'farm', nodeId: 'node', missionId: 'mission', alertType: 'OUT_OF_RANGE', severity: 'HIGH', status: 'ACKNOWLEDGED' }))
  assert.equal(request.signal, signal)
  assert.equal(rows.map(row => row.id).join(','), 'new,old')
  assert.equal(rows[0].severity, 'high')
  assert.equal(rows[0].missionId, 'mission')
  assert.equal(rows[0].sensorNodeId, undefined)
})

test('TC04-06: GET detail and PATCH endpoints preserve backend status; unknown is not resolved', async () => {
  const calls = []
  const { alertApi } = await load('src/api/alert/alertApi.ts', { '../axiosClient': { default: {
    get: async url => { calls.push(url); return { data: { result: dto('a', 'UNEXPECTED', 'UNEXPECTED') } } },
    patch: async url => { calls.push(url); return { data: { result: dto('a', url.endsWith('resolve') ? 'RESOLVED' : 'ACKNOWLEDGED') } } },
  } } })
  const detail = await alertApi.get('a')
  assert.equal(detail.status, 'unknown'); assert.equal(detail.severity, 'unknown')
  assert.equal((await alertApi.updateStatus('a', 'acknowledged')).status, 'acknowledged')
  assert.equal((await alertApi.updateStatus('a', 'closed')).status, 'closed')
  assert.equal(calls.join(','), '/v1/alerts/a,/v1/alerts/a/acknowledge,/v1/alerts/a/resolve')
})

test('API failures propagate; malformed results are not treated as successful empty lists', async () => {
  let failure = null
  const { alertApi } = await load('src/api/alert/alertApi.ts', { '../axiosClient': { default: {
    get: async () => { if (failure) throw failure; return { data: { result: null } } },
  } } })
  await assert.rejects(alertApi.list())
  for (const status of [400, 401, 403, 404, 409, 500]) {
    failure = { isAxiosError: true, response: { status } }
    await assert.rejects(alertApi.list(), value => value === failure)
    assert.ok(errorHandler.getErrorMessage(failure))
  }
})

test('TC07,09: thresholds use direct arrays, preserve HIGH, send supported fields only, reject invalid bounds', async () => {
  const saved = []
  const threshold = { id: 'global:PH', farmId: null, sensorCode: 'PH', minValue: 4, maxValue: 8, severity: 'HIGH' }
  const { thresholdApi } = await load('src/api/alert/thresholdApi.ts', { '../axiosClient': { default: {
    get: async url => { assert.equal(url, '/v1/thresholds'); return { data: [threshold] } },
    put: async (url, body) => { saved.push({ url, body }); return { data: { ...body, id: threshold.id } } },
  } } })
  const item = (await thresholdApi.list())[0]
  await thresholdApi.save(item)
  assert.equal(saved[0].body.severity, 'HIGH')
  assert.equal(saved[0].url, '/v1/thresholds')
  assert.equal('id' in saved[0].body, false)
  for (const [minValue, maxValue] of [[10, 1], [NaN, 1], [0, Infinity]]) await assert.rejects(thresholdApi.save({ ...item, minValue, maxValue }))
  assert.equal(saved.length, 1)
})

function uiMocks() {
  return Object.fromEntries(['Button', 'Card', 'Empty', 'ErrorBox', 'Input', 'Modal', 'PageHeader', 'Select', 'StatCard', 'Table', 'alertBadge'].map(name => [name, () => null]))
}
function walk(tree, predicate, found = []) {
  if (!tree || typeof tree !== 'object') return found
  if (predicate(tree)) found.push(tree)
  for (const child of React.Children.toArray(tree.props?.children)) walk(child, predicate, found)
  return found
}

test('TC05-06: UI allows only NEW→ACK→RESOLVED, blocks duplicate PATCH, and keeps data on failure', async () => {
  const ui = uiMocks()
  const states = []; const refs = []; let index = 0; let refIndex = 0
  let resolvePatch; let calls = 0; let shouldFail = true; let refreshed = 0
  const rows = [{ id: 'new', status: 'open', title: 'new', severity: 'high', missionId: 'mission-id', message: 'Mission mission-id ended with status PARTIAL' }, { id: 'ack', status: 'acknowledged', title: 'ack', severity: 'medium' }, { id: 'done', status: 'closed', title: 'done', severity: 'low' }, { id: 'unknown', status: 'unknown', title: 'unknown', severity: 'unknown' }]
  const { AlertsPage } = await load('src/pages/admin/AlertsPage.tsx', {
    '../../components/AlertContent': alertContent, '../../utils/alertPresentation': alertPresentation,
    react: { ...React, useCallback: fn => fn, useEffect: () => {}, useState: initial => { const i = index++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value }] }, useRef: initial => { const i = refIndex++; return refs[i] ?? (refs[i] = { current: initial }) } },
    'react-router-dom': { Link: () => null, useSearchParams: () => [new URLSearchParams(), () => {}] },
    '../../AuthContext': { useAuth: () => ({ user: { role: 'OPERATOR' } }) },
    '../../api/alert/alertApi': { alertApi: { updateStatus: async () => { calls++; await new Promise(resolve => { resolvePatch = resolve }); if (shouldFail) throw { isAxiosError: true, response: { status: 500 } }; return dto('new', 'ACKNOWLEDGED') } } },
    '../../api/farm-device/farmApi': { farmApi: {} }, '../../api/farm-device/zoneApi': { zoneApi: {} }, '../../api/operator/sensorApi': { sensorApi: {} }, '../../api/alert/alertLookupsApi': { listAlertMissions: () => {} },
    '../../api/errorHandler': errorHandler, '../../components/Ui': ui, '../../helpers': { formatDate: () => '—' },
    '../../hooks/usePollingResource': { usePollingResource: key => ({ loading: false, loaded: true, error: '', data: key.startsWith('alerts:') ? rows : key === 'alert-lookups' ? { farms: [{ id: 'f', name: 'Farm 1' }], missions: [{ id: 'mission-id', name: 'Mission thu thập', farmId: 'f' }], nodes: [], errors: [] } : null, refresh: async () => { refreshed++ } }) },
  })
  const render = () => { index = 0; refIndex = 0; return AlertsPage() }
  const tree = render()
  const table = walk(tree, element => element.type === ui.Table)[0]
  assert.equal(table.props.headers[1], 'Trang trại'); assert.equal(table.props.headers[2], 'Mission')
  assert.ok(walk(tree, element => element.type === alertContent.AlertContent && element.props.missionName === 'Mission thu thập').length)
  assert.ok(walk(tree, element => element.type === 'td' && element.props.children === 'Farm 1').length)
  const buttons = walk(tree, element => element.type === ui.Button)
  const acknowledge = buttons.filter(element => element.props.children === 'Xác nhận')
  const resolve = buttons.filter(element => element.props.children === 'Xử lý')
  assert.equal(acknowledge.length, 1); assert.equal(resolve.length, 1)
  acknowledge[0].props.onClick(); acknowledge[0].props.onClick()
  assert.equal(calls, 1)
  assert.equal(walk(render(), element => element.type === ui.Button && element.props.children === 'Xác nhận')[0].props.disabled, true)
  resolvePatch(); await flush(); await flush()
  assert.ok(states[2]); assert.equal(rows[0].status, 'open'); assert.equal(calls, 1)
  shouldFail = false
  acknowledge[0].props.onClick(); resolvePatch(); await flush(); await flush()
  assert.equal(calls, 2); assert.equal(refreshed, 3)
})

test('TC08-09: OPERATOR does not call thresholds; ADMIN form rejects blank/invalid bounds and preserves HIGH', async () => {
  const ui = uiMocks(); let role = 'OPERATOR'; let listCalls = 0; const saves = []
  let state = []; let cursor = 0; let refs = []; let refIndex = 0
  const { ThresholdsPage } = await load('src/pages/admin/ThresholdsPage.tsx', {
    '../../components/FarmEmailRecipients': { FarmEmailRecipients: () => null },
    react: { ...React, useCallback: fn => fn, useEffect: () => {}, useRef: initial => { const i = refIndex++; return refs[i] ?? (refs[i] = { current: initial }) }, useState: initial => { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = value }] } },
    '../../AuthContext': { useAuth: () => ({ user: { role } }) }, '../../api/farm-device/farmApi': { farmApi: { list: async () => [] } },
    '../../api/alert/thresholdApi': { thresholdApi: { list: async () => { listCalls++; return [] }, save: async body => { saves.push(body) } } },
    '../../api/errorHandler': errorHandler, '../../components/Ui': ui,
    '../../hooks/usePollingResource': { usePollingResource: (_key, loader) => { void loader(new AbortController().signal); return { data: [], loading: false, error: '', refresh: async () => {} } } },
  })
  const render = () => { cursor = 0; refIndex = 0; return ThresholdsPage() }
  render(); await flush(); assert.equal(listCalls, 0)
  role = 'ADMIN'
  for (const [minValue, maxValue] of [['', '10'], ['20', '10'], ['Infinity', '20']]) {
    state = [true, { farmId: '', sensorCode: 'PH', minValue, maxValue, severity: 'HIGH' }, '', false]; refs = []
    await walk(render(), element => element.type === 'form')[0].props.onSubmit({ preventDefault() {} })
    assert.ok(state[2]); assert.equal(saves.length, 0)
  }
  state = [true, { farmId: '', sensorCode: 'PH', minValue: '4', maxValue: '8', severity: 'HIGH' }, '', false]; refs = []
  await walk(render(), element => element.type === 'form')[0].props.onSubmit({ preventDefault() {} })
  assert.equal(saves[0].severity, 'HIGH'); assert.equal(saves[0].farmId, null)
})

test('TC12-13: polling is serialized, retains data on error, recovers, aborts stale requests and clears timers', async () => {
  const states = []; const refs = []; const dependencies = []; const cleanups = []; let queue = []; let cursor = 0
  let key = 'first'; let fail = false; let result = ['a']; let deferred; let capturedSignal
  const timers = new Map(); let timerId = 0
  const window = { setTimeout: (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId }, clearTimeout: id => timers.delete(id) }
  const react = {
    useState: initial => { const i = cursor++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value }] },
    useRef: initial => { const i = cursor++; return refs[i] ?? (refs[i] = { current: initial }) }, useCallback: fn => fn,
    useEffect: (fn, next) => { const i = cursor++; if (!dependencies[i] || next.some((value, index) => value !== dependencies[i][index])) { dependencies[i] = next; queue.push(() => { cleanups[i]?.(); cleanups[i] = fn() }) } },
  }
  const loader = async signal => { capturedSignal = signal; if (deferred) return deferred; if (fail) throw { isAxiosError: true }; return result }
  const { usePollingResource } = await load('src/hooks/usePollingResource.ts', { react, '../api/errorHandler': errorHandler }, { window })
  function TestHarness() { return usePollingResource(key, loader) }
  function render() { cursor = 0; const value = TestHarness(); const pending = queue; queue = []; pending.forEach(fn => fn()); return value }
  const tick = async () => { const [id, timer] = [...timers][0]; timers.delete(id); timer.fn(); await flush() }
  assert.equal(render().loading, true); await flush(); assert.equal(render().data, result)
  fail = true; await tick(); assert.equal(render().data, result); assert.ok(render().error)
  fail = false; result = ['a', 'b']; await tick(); assert.equal(render().error, ''); assert.equal(render().data.length, 2)
  let release; deferred = new Promise(resolve => { release = resolve }); await tick(); assert.equal(timers.size, 0)
  const oldSignal = capturedSignal
  key = 'second'; deferred = undefined; result = ['new']; assert.equal(render().data, null); await flush()
  assert.equal(oldSignal.aborted, true)
  release(['stale']); await flush(); assert.equal(render().data[0], 'new')
  cleanups.forEach(fn => fn?.()); assert.equal(timers.size, 0); assert.equal(capturedSignal.aborted, true)
})

test('reports use existing API totals and leave failed metrics unknown instead of using mock/zero', async () => {
  const { reportApi } = await load('src/api/reportApi.ts', {
    './farm-device/farmApi': { farmApi: { summary: async () => ({ farms: { total: 2 }, zones: { total: 3 } }) } },
    './operator/missionApi': { missionApi: { summary: async () => ({ total: 7 }) } },
    './alert/alertApi': { alertApi: { summary: async () => ({ total: 5 }) } },
    './sensor-data/readingApi': { readingApi: { list: async () => { throw { isAxiosError: true } } } }, './errorHandler': errorHandler,
  })
  const { data, errors } = await reportApi.summary()
  assert.equal(data.farmCount, 2); assert.equal(data.zoneCount, 3); assert.equal(data.missionCount, 7); assert.equal(data.alertCount, 5)
  assert.equal(data.readingCount, undefined); assert.equal(errors.length, 1)
  assert.equal(fs.existsSync('src/mockStore.ts'), false)
  assert.equal(fs.readFileSync('src/api.ts', 'utf8').includes('mockApi'), false)
})
