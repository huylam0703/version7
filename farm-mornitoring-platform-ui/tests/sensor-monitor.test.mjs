// Simulated API/component tests. No live backend or database is used.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithOxc } from 'vite'

async function load(file, imports = {}) {
  const { code } = await transformWithOxc(fs.readFileSync(file, 'utf8'), file, { jsx: { runtime: 'automatic' } })
  const context = vm.createContext({ AbortController })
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
const types = await load('src/types.ts')
const helpers = await load('src/helpers.ts')
const { groupLatestSensorReadings: group } = await load('src/utils/latestSensorReadings.ts')
const { SensorNodeReadings } = await load('src/components/SensorNodeReadings.tsx', {
  '../types': types, '../helpers': helpers,
})
const nodes = [
  { id: 'a', code: 'device-a', name: 'A', farmId: 'f1', zoneId: 'z1', sensorType: 'airTemperature', status: 'online' },
  { id: 'b', code: 'device-b', name: 'B', farmId: 'f2', zoneId: 'z2', sensorType: 'soilMoisture', status: 'online' },
  { id: 'empty', code: 'device-empty', name: 'Empty', sensorType: 'soilMoisture', status: 'offline' },
]
const row = (id, sensorNodeId, sensorType, value, unit) => ({
  id: String(id), sensorNodeId, sensorType, value, unit, recordedAt: '2026-12-02T01:00:00Z',
})
const readings = [
  row(1, 'a', 'airTemperature', 27, '°C'),
  row(2, 'a', 'airHumidity', 65, '%'),
  row(3, 'a', 'lightIntensity', 0, 'lux'),
  row(4, 'b', 'soilMoisture', 40, '%'),
  row(5, 'b', 'waterLevel', 12, 'cm'),
]
const markup = rows => renderToStaticMarkup(React.createElement(SensorNodeReadings, { readings: rows }))

test('newest invalid measurement remains visible instead of falling back to an old valid value', () => {
  const invalid = { ...readings[0], id: '99', value: 99, validationStatus: 'INVALID', recordedAt: '2026-12-03T01:00:00Z' }
  const result = group(nodes, [{ ...readings[0], validationStatus: 'VALID' }, invalid]).get('a')
  assert.equal(result[0].value, 99)
  assert.ok(markup(result).includes('Không hợp lệ (INVALID)'))
  assert.ok(!markup([{ ...readings[0], validationStatus: 'VALID' }]).includes('Không hợp lệ'))
})

test('all sensors: three readings on A, two on B, zero preserved and same renderer for card/popup', () => {
  const grouped = group(nodes, readings)
  assert.equal(grouped.get('a').length, 3)
  assert.equal(grouped.get('b').length, 2)
  const html = markup(grouped.get('a'))
  for (const label of ['Nhiệt độ không khí', 'Độ ẩm không khí', 'Cường độ ánh sáng']) assert.ok(html.includes(label))
  for (const value of ['27.0', '65.0', '0.0', 'lux', helpers.formatDate(readings[0].recordedAt)]) assert.ok(html.includes(value))
  const b = markup(grouped.get('b'))
  assert.ok(b.includes('Độ ẩm đất') && b.includes('Mực nước') && b.includes('12.0'))
})

test('every type filters independently; toggling all/type/all preserves data; farm/zone/node scopes stay isolated', () => {
  for (const reading of readings) {
    const grouped = group(nodes, readings, reading.sensorType)
    assert.equal([...grouped.values()].flat().length, 1)
    assert.equal(grouped.get(reading.sensorNodeId)[0].sensorType, reading.sensorType)
  }
  const original = JSON.stringify(readings)
  group(nodes, readings, 'airHumidity')
  assert.equal([...group(nodes, readings).values()].flat().length, 5)
  assert.equal(JSON.stringify(readings), original)
  for (const scoped of [nodes.filter(n => n.farmId === 'f1'), nodes.filter(n => n.zoneId === 'z1'), nodes.filter(n => n.id === 'a')]) {
    assert.equal(group(scoped, readings).size, 1)
    assert.equal(group(scoped, readings).get('a').length, 3)
  }
})

test('duplicate types and UUID/device UID aliases choose newest time then largest id, regardless of input order', () => {
  const duplicate = { ...readings[0], id: '10', sensorNodeId: 'device-a', value: 28 }
  const older = { ...duplicate, id: '100', value: 99, recordedAt: '2026-12-01T01:00:00Z' }
  for (const rows of [[...readings, duplicate, older, duplicate], [duplicate, older, ...readings]]) {
    const result = group(nodes, rows).get('a')
    assert.equal(result.length, 3)
    assert.equal(result.find(r => r.sensorType === 'airTemperature').value, 28)
  }
  assert.equal(group(nodes, [readings[0]]).get('a').length, 1)
})

test('empty nodes and missing metadata never invent readings, values, units or dates', () => {
  assert.equal(group(nodes, readings).has('empty'), false)
  const empty = markup([])
  assert.ok(empty.includes('Chưa có bản đo phù hợp.'))
  assert.ok(!empty.includes('0.0') && !empty.includes('Độ ẩm đất'))
  const missing = markup([{ ...readings[0], unit: undefined, recordedAt: undefined }])
  assert.ok(missing.includes('Chưa rõ đơn vị') && missing.includes('—'))
})

test('latest API normalization handles paginated responses, filters, null values/rows and optional metadata', async () => {
  const requests = []
  const dtos = readings.map(r => ({ id: Number(r.id), nodeId: r.sensorNodeId,
    sensorType: { airTemperature: 'AIR_TEMP', airHumidity: 'AIR_HUMIDITY', lightIntensity: 'LIGHT', soilMoisture: 'SOIL_MOISTURE', waterLevel: 'WATER_LEVEL' }[r.sensorType],
    sensorValue: r.value, unit: r.unit, measuredAt: r.recordedAt, validationStatus: r.id === '1' ? 'INVALID' : 'VALID',
  }))
  dtos.push(null, { ...dtos[0], id: 6, sensorValue: null }, { ...dtos[0], id: 7, nodeId: null })
  const pagination = await load('src/api/pagination.ts', { './axiosClient': { default: {
    get: async (url, config) => {
      requests.push({ url, ...config })
      return { data: { items: config.params.page === 1 ? dtos.slice(0, 4) : dtos.slice(4), page: config.params.page, pageSize: 4, total: 8 } }
    },
  } } })
  const { sensorApi } = await load('src/api/operator/sensorApi.ts', {
    '../axiosClient': { default: {} }, '../pagination': pagination, '../farm-device/sensorNodeApi': { sensorNodeApi: {} },
  })
  const signal = new AbortController().signal
  const result = await sensorApi.latest({ farmId: 'f1', zoneId: 'z1', sensorNodeId: 'a', sensorType: 'airTemperature', includeInvalid: true }, signal)
  assert.equal(result.length, 5)
  assert.equal(result.find(r => r.id === '1').validationStatus, 'INVALID')
  assert.equal(result.find(r => r.sensorType === 'lightIntensity').value, 0)
  assert.equal(result[0].valueKind, undefined)
  assert.equal(requests.length, 2)
  for (const request of requests) {
    assert.equal(request.url, '/v1/readings/latest')
    assert.equal(request.params.validationStatus, undefined)
    assert.equal(request.signal, signal)
    assert.equal(request.params.farmId, 'f1'); assert.equal(request.params.zoneId, 'z1')
    assert.equal(request.params.nodeId, 'a'); assert.equal(request.params.sensorType, 'AIR_TEMP')
  }
  // Even an overbroad backend response cannot leak other sensor types into the selected view.
  assert.equal([...group(nodes, result, 'airTemperature').values()].flat().length, 1)
  requests.length = 0
  await sensorApi.readings({}, signal)
  assert.ok(requests.every(request => request.params.validationStatus === 'VALID'))
})

test('monitor page renders every reading in both cards and map popups and narrows selected types', async () => {
  const states = [[], [], '', '', '']
  let cursor = 0
  const effects = []
  const ui = {
    Card: ({ children }) => React.createElement('article', null, children),
    Empty: ({ text }) => React.createElement('p', null, text),
    ErrorBox: () => null, PageHeader: () => null,
    Select: ({ children }) => React.createElement('select', null, children),
    sensorStatusBadge: status => status,
  }
  const locatedNodes = nodes.map((n, i) => ({ ...n, latitude: 10 + i, longitude: 106 }))
  const { SensorMonitorPage } = await load('src/pages/admin/SensorMonitorPage.tsx', {
    react: { ...React, useCallback: fn => fn, useEffect: fn => { effects.push(fn) }, useState: () => {
      const index = cursor++
      return [states[index], value => { states[index] = value }]
    } },
    '../../api/farm-device/farmApi': { farmApi: { list: async () => [] } },
    '../../api/farm-device/zoneApi': { zoneApi: { list: async () => [] } },
    '../../api': { getErrorMessage: () => 'error', sensorApi: {
      list: async () => locatedNodes, latest: async () => readings,
    } },
    '../../types': types, '../../helpers': helpers, '../../components/Ui': ui,
    '../../components/MapView': { MapView: ({ points }) => React.createElement('section', null,
      ...points.map(p => React.createElement('div', { key: p.id }, p.popup))) },
    '../../components/SensorNodeReadings': { SensorNodeReadings },
    '../../utils/latestSensorReadings': { groupLatestSensorReadings: group },
    '../../hooks/usePollingResource': { usePollingResource: (key, loader, delay) => {
      assert.equal(delay, 5000)
      return { data: key.startsWith('[') ? locatedNodes : readings, error: '', loading: false }
    } },
  })
  // Exclude filter options when counting displayed readings in card/popup bodies.
  const render = () => {
    cursor = 0
    return renderToStaticMarkup(SensorMonitorPage()).replace(/<select>[\s\S]*?<\/select>/g, '')
  }
  const all = render()
  for (const label of ['Nhiệt độ không khí', 'Độ ẩm không khí', 'Cường độ ánh sáng', 'Độ ẩm đất', 'Mực nước']) {
    assert.equal(all.split(label).length - 1, 2, `${label} appears once in card and once in popup`)
  }
  assert.equal(all.split('Chưa có bản đo phù hợp.').length - 1, 2)
  states[4] = 'lightIntensity'
  const selected = render()
  assert.equal(selected.split('Cường độ ánh sáng').length - 1, 2)
  assert.ok(!selected.includes('Nhiệt độ không khí (°C)</p>'))
  assert.equal(selected.split('0.0').length - 1, 2)
  states[4] = ''
  assert.equal(render(), all)
})
