// Simulated APIs and hook lifecycle; not end-to-end certification of hardware ingestion.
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
    const values = id in imports ? imports[id] : id.endsWith('/readingQuality') ? await load('src/api/sensor-data/readingQuality.ts', { '../alert/thresholdApi': { thresholdApi: { list: async () => [] } } }) : id.endsWith('/helpers') ? await load('src/helpers.ts') : await import(id)
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const key of Object.keys(values)) this.setExport(key, values[key])
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}
const flush = () => new Promise(resolve => setImmediate(resolve))
const helpers = await load('src/helpers.ts')
const errorHandler = await load('src/api/errorHandler.ts')
const missionErrors = await load('src/api/operator/missionErrors.ts', { '../errorHandler': errorHandler })
const ui = {
  Card: ({ children }) => React.createElement('article', null, children),
  Table: ({ children }) => React.createElement('table', null, React.createElement('tbody', null, children)),
  Empty: ({ text }) => React.createElement('p', null, text),
  ErrorBox: ({ message }) => React.createElement('aside', null, message),
  Select: ({ children }) => React.createElement('select', null, children),
  Input: () => React.createElement('input'),
  Button: ({ children }) => React.createElement('button', null, children),
  Badge: ({ children }) => React.createElement('span', null, children), PageHeader: () => null,
}
function walk(value, predicate) {
  if (!value || typeof value !== 'object') return []
  if (Array.isArray(value)) return value.flatMap(child => walk(child, predicate))
  return [...(predicate(value) ? [value] : []), ...walk(value.props?.children, predicate)]
}
function hooks() {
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
    useCallback: (fn, deps) => {
      const i = cursor++
      if (changed(slots[i]?.deps, deps)) slots[i] = { deps, value: fn }
      return slots[i].value
    },
    useEffect: (fn, deps) => {
      const i = cursor++
      if (changed(slots[i], deps)) { slots[i] = deps; queued.push(() => { cleanups[i]?.(); cleanups[i] = fn() }) }
    },
  }
  return {
    react, timers,
    window: { setTimeout: (fn, delay) => { timers.set(++timerId, { fn, delay }); return timerId }, clearTimeout: id => timers.delete(id) },
    render: component => { cursor = 0; const tree = component(); const effects = queued; queued = []; effects.forEach(fn => fn()); return tree },
    cleanup: () => cleanups.forEach(fn => fn?.()),
    tick: async () => { const pending = [...timers]; timers.clear(); pending.forEach(([, timer]) => timer.fn()); await flush() },
  }
}
const mission = { id: 'mission-a', farmId: 'farm', status: 'completed', sensorNodeIds: ['node-a', 'node-b'] }
const nodes = [{ id: 'node-a', code: 'device-a', name: 'Node Alpha' }, { id: 'node-b', code: 'device-b', name: 'Node Beta' }]
const row = (id, nodeId = 'node-a', sensorType = 'AIR_TEMP') => ({
  id, nodeId, sensorType, sensorValue: id === 1 ? 0 : 35, unit: null, measuredAt: '2026-12-02T00:00:00Z',
  validationStatus: id === 1 ? 'INVALID' : 'VALID', valueKind: null, adcResolutionBits: null,
  missionId: 'mission-a', executionId: 'execution-a',
})
const missingExecution = { isAxiosError: true, response: { status: 404, data: { code: 1004, message: 'Mission chưa có Execution' } } }
async function panelHarness({ getProgress, read, current = mission, results = [] }) {
  const h = hooks()
  const polling = await load('src/hooks/usePollingResource.ts', { react: h.react, '../api/errorHandler': errorHandler }, { window: h.window })
  const { MissionReadingsPanel } = await load('src/components/MissionReadingsPanel.tsx', {
    react: h.react, '../hooks/usePollingResource': polling,
    '../api/operator/missionApi': { missionApi: { progress: getProgress ?? (async () => ({ missionId: 'mission-a', executionId: 'execution-a' })) } },
    '../api/operator/missionErrors': missionErrors,
    '../api/sensor-data/readingApi': { readingApi: { forMission: read } }, './Ui': ui, '../helpers': helpers,
  })
  return { ...h, render: () => h.render(() => MissionReadingsPanel({ mission: current, nodes, results })) }
}

test('mission reading API uses gateway history URL, AND filters, page totals and cancellation; never requests latest', async () => {
  const calls = []
  const { readingApi } = await load('src/api/sensor-data/readingApi.ts', { '../axiosClient': { default: {
    get: async (url, config) => {
      calls.push({ url, ...config })
      return { data: { items: [row(config.params.page)], page: config.params.page, pageSize: 20, total: 21 } }
    },
  } } })
  const signal = new AbortController().signal
  for (const page of [1, 2]) {
    const data = await readingApi.forMission({ missionId: 'mission-a', executionId: 'execution-a', nodeId: 'node-a', sensorType: 'AIR_TEMP', page, pageSize: 20 }, signal)
    assert.equal(data.total, 21); assert.equal(data.page, page)
  }
  assert.equal(calls.length, 2)
  for (const call of calls) {
    assert.equal(call.url, '/v1/readings'); assert.equal(call.signal, signal)
    assert.equal(call.params.missionId, 'mission-a'); assert.equal(call.params.executionId, 'execution-a')
    assert.equal(call.params.nodeId, 'node-a'); assert.equal(call.params.sensorType, 'AIR_TEMP')
    assert.equal(call.params.validationStatus, undefined)
  }
})

test('API rejects a different Mission sharing the node, another execution, wrong filters and invalid page metadata', async () => {
  let response = { items: [row(1)], page: 1, pageSize: 20, total: 1 }
  const { readingApi } = await load('src/api/sensor-data/readingApi.ts', { '../axiosClient': { default: { get: async () => ({ data: response }) } } })
  const filter = { missionId: 'mission-a', executionId: 'execution-a', nodeId: 'node-a', sensorType: 'AIR_TEMP', page: 1, pageSize: 20 }
  for (const invalid of [{ missionId: 'mission-b' }, { executionId: 'execution-b' }, { nodeId: 'node-b' }, { sensorType: 'LIGHT' }, { missionId: null }]) {
    response = { ...response, items: [{ ...row(1), ...invalid }] }
    await assert.rejects(readingApi.forMission(filter))
  }
  response = { items: [row(1)], page: 2, pageSize: 20, total: 1 }
  await assert.rejects(readingApi.forMission(filter))
  await assert.rejects(readingApi.forMission({ ...filter, missionId: '' }))
})

test('panel shows two real node names, zero, quality, missing unit; node/type filters and next page preserve scope', async () => {
  const calls = []
  const h = await panelHarness({ results: [{ sensorNodeId: 'node-a', recordsCount: 9 }], read: async (params, signal) => {
    calls.push({ ...params, signal })
    return { items: [row(params.page), row(params.page + 1, 'node-b', 'LIGHT')], page: params.page, pageSize: 20, total: 21 }
  } })
  h.render(); await flush()
  let tree = h.render(); let html = renderToStaticMarkup(tree)
  assert.ok(html.includes('Node Alpha') && html.includes('Node Beta') && html.includes('INVALID') && html.includes('VALID'))
  assert.ok(html.includes('Chưa rõ đơn vị') && html.includes('>0</td>'))
  assert.ok(html.includes('khác recordsCount'))
  const next = walk(tree, el => el.type === ui.Button && el.props.children === 'Trang sau')[0]
  assert.equal(next.props.disabled, false); next.props.onClick(); h.render(); await flush()
  assert.equal(calls.at(-1).page, 2)
  walk(h.render(), el => el.type === ui.Select)[0].props.onChange({ target: { value: 'node-b' } })
  h.render(); await flush(); assert.equal(calls.at(-1).nodeId, 'node-b'); assert.equal(calls.at(-1).page, 1)
  walk(h.render(), el => el.type === ui.Input)[0].props.onChange({ target: { value: 'LIGHT' } })
  tree = h.render()
  walk(tree, el => el.type === 'form')[0].props.onSubmit({ preventDefault() {} })
  h.render(); await flush()
  assert.equal(calls.at(-1).sensorType, 'LIGHT')
  assert.ok(calls.every(call => call.missionId === 'mission-a' && call.executionId === 'execution-a'))
  h.cleanup(); assert.ok(calls.every(call => call.signal.aborted))
})

test('DRAFT/PLANNED no execution is empty, scoped to mission; network or permission errors never broaden execution scope', async () => {
  for (const status of ['draft', 'planned']) {
    const calls = []
    const h = await panelHarness({ current: { ...mission, status }, getProgress: async () => { throw missingExecution }, read: async params => {
      calls.push(params); return { items: [], page: 1, pageSize: 20, total: 0 }
    } })
    h.render(); await flush()
    const html = renderToStaticMarkup(h.render())
    assert.ok(html.includes('Mission chưa thực thi')); assert.ok(html.includes('toàn bộ Mission hiện tại'))
    assert.equal(calls[0].missionId, 'mission-a'); assert.equal(calls[0].executionId, undefined)
    h.cleanup()
  }
  for (const cause of [new Error('offline'), { isAxiosError: true, response: { status: 401 } }, { isAxiosError: true, response: { status: 403 } }]) {
    let reads = 0
    const h = await panelHarness({ getProgress: async () => { throw cause }, read: async () => { reads++ } })
    h.render(); await flush()
    assert.equal(reads, 0); assert.ok(renderToStaticMarkup(h.render()).includes('Dữ liệu cảm biến có thể chưa được cập nhật'))
    h.cleanup()
  }
})

test('COMPLETED/PARTIAL/FAILED/CANCELLED still read stored measurements; terminal delayed sync can be manually reloaded', async () => {
  for (const status of ['completed', 'partial', 'failed', 'cancelled']) {
    let synced = false
    const h = await panelHarness({ current: { ...mission, status }, read: async () => ({ items: synced ? [row(1)] : [], page: 1, pageSize: 20, total: synced ? 1 : 0 }) })
    h.render(); await flush()
    assert.ok(renderToStaticMarkup(h.render()).includes('Chưa có bản đo phù hợp'))
    synced = true
    await walk(h.render(), el => el.type === ui.Button && el.props.children === 'Tải lại dữ liệu')[0].props.onClick()
    await flush()
    assert.ok(renderToStaticMarkup(h.render()).includes('>0</td>')); assert.equal(h.timers.size, 0)
    h.cleanup()
  }
})

test('RUNNING polling retains last page on failure, recovers, aborts stale mission requests and cleans timers', async () => {
  let fail = false; let value = 35; let delayed; let release
  const current = { ...mission, status: 'running' }; const signals = []
  const h = await panelHarness({ current, getProgress: async id => ({ missionId: id, executionId: `exec-${id}` }), read: async (params, signal) => {
    signals.push(signal)
    if (delayed) return delayed
    if (fail) throw new Error('offline')
    return { items: [{ ...row(1), missionId: params.missionId, executionId: params.executionId, sensorValue: value }], page: params.page, pageSize: 20, total: 1 }
  } })
  h.render(); await flush(); assert.equal(h.timers.size, 1)
  assert.equal([...h.timers.values()][0].delay, 5000)
  fail = true; await h.tick()
  let html = renderToStaticMarkup(h.render())
  assert.ok(html.includes('>35</td>') && html.includes('Đang giữ trang dữ liệu'))
  fail = false; value = 40; await h.tick()
  html = renderToStaticMarkup(h.render()); assert.ok(html.includes('>40</td>') && !html.includes('Đang giữ trang dữ liệu'))
  delayed = new Promise(resolve => { release = resolve }); await h.tick()
  const oldSignal = signals.at(-1); const count = signals.length
  await h.tick(); assert.equal(signals.length, count)
  current.id = 'mission-b'; delayed = undefined
  h.render(); await flush()
  assert.equal(oldSignal.aborted, true)
  release({ items: [{ ...row(9), sensorValue: 999 }], page: 1, pageSize: 20, total: 1 }); await flush()
  assert.ok(!renderToStaticMarkup(h.render()).includes('999'))
  h.cleanup(); assert.equal(h.timers.size, 0); assert.ok(signals.every(signal => signal.aborted))
})

test('existing mission results remain visible when the added readings panel fails', async () => {
  const h = hooks()
  const { MissionResultsPage } = await load('src/pages/operator/MissionResultsPage.tsx', {
    react: h.react,
    'react-router-dom': { useParams: () => ({ id: 'mission-a' }), Link: ({ children }) => React.createElement('a', null, children) },
    '../../api': { getErrorMessage: () => 'error', sensorApi: {}, missionApi: {
      get: async () => mission,
      results: async () => [{ id: 'node-a', sensorNodeId: 'node-a', result: 'SUCCESS', recordsCount: 3 }],
    } },
    '../../hooks/usePollingResource': { usePollingResource: () => ({ data: nodes, error: '' }) },
    '../../components/MissionReadingsPanel': { MissionReadingsPanel: () => React.createElement('aside', null, 'Lỗi API cảm biến') },
    '../../components/Ui': ui, '../../helpers': helpers,
  }, { window: h.window })
  h.render(MissionResultsPage); await flush()
  const html = renderToStaticMarkup(h.render(MissionResultsPage))
  assert.ok(html.includes('Node Alpha') && html.includes('Thành công') && html.includes('3 bản ghi'))
  assert.ok(html.includes('Lỗi API cảm biến'))
  h.cleanup()
})
