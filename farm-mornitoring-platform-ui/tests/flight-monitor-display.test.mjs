import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithOxc } from 'vite'

test('terminal missions do not show telemetry loading; detail responses preserve names and no IDs or removed panels leak', async () => {
  const file = 'src/pages/operator/FlightMonitoringPage.tsx'
  const { code } = await transformWithOxc(fs.readFileSync(file, 'utf8'), file, { jsx: { runtime: 'automatic' } })
  const context = vm.createContext({})
  const base = { id: 'mission', name: 'Nhiệm vụ kiểm tra', farmId: 'farm-uuid', uavId: 'uav-uuid', farmName: 'Trang trại 1', uavName: 'UAV số 1' }
  let slots, cursor
  const ui = { Card: ({ children }) => React.createElement('article', null, children),
    Empty: ({ text }) => React.createElement('p', null, text), ErrorBox: () => null, PageHeader: () => null,
    Select: ({ children }) => React.createElement('select', null, children),
    StatCard: ({ label, value }) => React.createElement('p', null, `${label}: ${value}`), missionBadge: status => status }
  const mocks = {
    react: { ...React, useEffect: () => {}, useMemo: fn => fn(), useState: () => [slots[cursor++], () => {}] },
    '../../helpers': { parseInstant: Date.parse }, '../../api': { missionApi: {}, getErrorMessage: () => '' },
    '../../api/operator/telemetryApi': { telemetryApi: {} }, '../../api/farm-device/farmApi': { farmApi: {} },
    '../../api/farm-device/uavApi': { uavApi: {} }, '../../api/farm-device/sensorNodeApi': { sensorNodeApi: {} },
    '../../api/farm-device/zoneApi': { zoneApi: {} }, '../../components/Ui': ui,
    '../../components/MapView': { MapView: () => React.createElement('section', null, 'Bản đồ') },
    '../../utils/farmZoneGeometry': { readBoundary: () => undefined, leafletRings: () => [] },
  }
  const module = new vm.SourceTextModule(code, { context })
  await module.link(async id => {
    const values = mocks[id] ?? await import(id)
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const key of Object.keys(values)) this.setExport(key, values[key])
    }, { context })
  })
  await module.evaluate()
  function render(status) {
    slots = [[{ ...base, status }], 'mission', { mission: { ...base, uavName: undefined, farmName: undefined, status: 'running' } },
      {}, {}, {}, {}, {}, {}, '', '', false]
    cursor = 0
    return renderToStaticMarkup(React.createElement(module.namespace.FlightMonitoringPage))
  }
  for (const status of ['completed', 'partial', 'failed', 'cancelled']) {
    const html = render(status)
    for (const name of ['UAV số 1', 'Trang trại 1', 'Bản đồ']) assert.ok(html.includes(name))
    for (const hidden of ['Đang tải Telemetry', 'Flight Status', 'Latitude / Longitude', 'Độ cao / Tốc độ', 'Hướng / Pin', 'Cập nhật gần nhất', 'farm-uuid', 'uav-uuid']) assert.ok(!html.includes(hidden), hidden)
  }
  assert.ok(render('running').includes('Đang tải Telemetry'))
})
