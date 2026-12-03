import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { transformWithOxc } from 'vite'

async function load(file, imports = {}) {
  const { code } = await transformWithOxc(fs.readFileSync(file, 'utf8'), file, { jsx: { runtime: 'automatic' } })
  const context = vm.createContext({ AbortController })
  const module = new vm.SourceTextModule(code, { context })
  await module.link(async id => {
    const values = imports[id] ?? (id.endsWith('/helpers') ? await load('src/helpers.ts') : await import(id))
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const key of Object.keys(values)) this.setExport(key, values[key])
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}
const helpers = await load('src/helpers.ts')

test('UTC Instants, explicit offsets and legacy UTC timestamps show the same Vietnam time in any browser timezone', () => {
  const previous = process.env.TZ
  try {
    for (const timezone of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
      process.env.TZ = timezone
      for (const value of ['2026-12-03T14:29:33Z', '2026-12-03T21:29:33+07:00', '2026-12-03T14:29:33', '2026-12-03T14:29:33.123456789Z']) {
        assert.match(helpers.formatDate(value), /21:29/)
        assert.equal(helpers.toVietnamDateTimeInput(value), '2026-12-03T21:29')
      }
      assert.equal(helpers.toUtcISOString('2026-12-03T21:29'), '2026-12-03T14:29:00.000Z')
      assert.equal(helpers.toUtcISOString('2026-12-03T14:29:00Z'), '2026-12-03T14:29:00.000Z')
      assert.equal(helpers.toUtcISOString('2026-12-04T00:15'), '2026-12-03T17:15:00.000Z')
    }
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous }
  assert.equal(helpers.formatDate('invalid'), '—')
  assert.equal(helpers.toVietnamDateTimeInput('invalid'), '')
  assert.ok(Number.isNaN(helpers.parseVietnamDateTime('invalid')))
})

test('date filters use full Vietnam calendar days and CSV carries an explicit Vietnam offset', () => {
  assert.equal(helpers.vietnamDateBoundary('2026-12-03'), '2026-12-02T17:00:00.000Z')
  assert.equal(helpers.vietnamDateBoundary('2026-12-03', true), '2026-12-03T17:00:00.000Z')
  assert.equal(helpers.vietnamDateBoundary('2026-12-31', true), '2026-12-31T17:00:00.000Z')
  assert.equal(helpers.formatCsvDate('2026-12-03T14:29:33.123Z'), '2026-12-03T21:29:33.123+07:00')
  assert.throws(() => helpers.vietnamDateBoundary('2026-02-31'))
})

test('calibrated soil/water units normalize to percent/cm while historical raw ADC stays visibly raw', () => {
  assert.equal(helpers.readingScaleLabel({ unit: 'percent', valueKind: 'CONVERTED' }), '%')
  assert.equal(helpers.readingScaleLabel({ unit: 'centimeters', valueKind: 'CONVERTED' }), 'cm')
  assert.equal(helpers.preferredReadingScale(['ADC (12 bit)', '%'], 'soilMoisture'), '%')
  assert.equal(helpers.preferredReadingScale(['ADC (12 bit)', 'cm'], 'waterLevel'), 'cm')
  assert.equal(helpers.readingScaleLabel({ unit: 'ADC_COUNT', valueKind: 'ADC_RAW', adcResolutionBits: 12 }), 'ADC (12 bit)')
  assert.equal(helpers.readingScaleLabel({ unit: undefined }), 'Chưa rõ đơn vị')
})

test('dashboard includes calibrated readings and weights same-unit buckets without mixing in ADC', async () => {
  const calls = []
  const { dashboardApi } = await load('src/api/dashboardApi.ts', {
    './farm-device/farmApi': { farmApi: {} }, './operator/missionApi': { missionApi: {} }, './alert/alertApi': { alertApi: {} },
    './operator/sensorApi': { sensorCodes: { airTemperature: 'AIR_TEMP', soilMoisture: 'SOIL_MOISTURE', airHumidity: 'AIR_HUMIDITY' } },
    './sensor-data/readingApi': { readingApi: { timeSeries: async params => {
      calls.push(params)
      if (params.sensorType !== 'SOIL_MOISTURE') return []
      const base = { sensorType: 'SOIL_MOISTURE', bucketStart: '2026-12-03T14:00:00Z', adcResolutionBits: null }
      return [{ ...base, unit: 'percent', valueKind: 'CONVERTED', avg: 40, count: 3 },
        { ...base, unit: '%', valueKind: 'PHYSICAL', avg: 80, count: 1 },
        { ...base, unit: 'ADC_COUNT', valueKind: 'ADC_RAW', avg: 2000, count: 100 }]
    } } },
  })
  const results = await dashboardApi.charts(undefined, '24h')
  assert.equal(results[1].data.unit, '%')
  assert.equal(results[1].data.points.length, 1)
  assert.equal(results[1].data.points[0].value, 50)
  assert.ok(calls.every(call => call.valueKind === undefined))
})

test('mission create/update send UTC without depending on the computer timezone or converting twice', async () => {
  const requests = []
  const response = { data: { result: { missionId: 'mission', name: 'Test', status: 'PLANNED' } } }
  const { missionApi } = await load('src/api/operator/missionApi.ts', {
    '../axiosClient': { default: { post: async (_url, body) => { requests.push(body); return response }, put: async (_url, body) => { requests.push(body); return response } } },
    '../farm-device/farmApi': { farmApi: {} }, '../farm-device/gatewayApi': { gatewayApi: {} }, '../farm-device/uavApi': { uavApi: {} },
  })
  await missionApi.create({ name: 'Test', scheduledAt: '2026-12-04T00:15' })
  await missionApi.update('mission', { name: 'Test', scheduledAt: '2026-12-03T17:15:00Z' })
  assert.ok(requests.every(request => request.plannedAt === '2026-12-03T17:15:00.000Z'))
})
