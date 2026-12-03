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
    const values = imports[id] ?? (id.endsWith('/helpers') ? await load('src/helpers.ts') : await import(id))
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const key of Object.keys(values)) this.setExport(key, values[key])
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}
const presentation = await load('src/utils/alertPresentation.ts')
const { AlertContent, NotificationAlertTitle } = await load('src/components/AlertContent.tsx', { '../utils/alertPresentation': presentation })
const missionId = 'c8c6ade5-a012-45d3-a76a-2239fa3f3054'
const readingId = '00000000-0000-0000-0000-000000018720'
const message = `Sensor LIGHT value 1674.17 lux is below minimum threshold [5000.00, 30000.00] at 2026-12-03T14:29:33.833Z | Mission: ${missionId} | Reading: ${readingId}`

test('shared sensor content highlights sensor/value and shows mission name without thresholds, timestamps or IDs', () => {
  const html = renderToStaticMarkup(React.createElement(AlertContent, { message, missionName: 'Thu thập phân khu 1' }))
  assert.match(html, /<strong[^>]*>LIGHT<\/strong>/)
  assert.match(html, /<strong[^>]*>1674.17 lux<\/strong>/)
  assert.ok(html.includes('đã vượt ngưỡng cho phép'))
  assert.ok(html.includes('Thu thập phân khu 1'))
  for (const hidden of [missionId, readingId, '5000', '30000', '2026-12', 'threshold', 'Mission:']) assert.ok(!html.includes(hidden), hidden)
})

test('above-limit and legacy messages work without mission metadata; failures never reveal mission UUID', () => {
  for (const [code, value, unit] of [['AIR_TEMP', '26.70', '°C'], ['AIR_HUMIDITY', '68.70', '%'], ['WATER_LEVEL_ADC', '1021.00', 'ADC_COUNT']]) {
    const html = renderToStaticMarkup(React.createElement(AlertContent, { message: `Sensor ${code} value ${value} ${unit} is above maximum threshold [20, 21] at 2026-12-03T00:00:00Z` }))
    assert.ok(html.includes(code) && html.includes(value))
    assert.ok(!html.includes('2026-12') && !html.includes('Nhiệm vụ:'))
  }
  const pending = renderToStaticMarkup(React.createElement(AlertContent, { message }))
  assert.ok(pending.includes('Đang tải tên nhiệm vụ'))
  assert.ok(!pending.includes(missionId))
  const failed = renderToStaticMarkup(React.createElement(AlertContent, { message, missionName: 'Chưa tải được tên nhiệm vụ' }))
  assert.ok(failed.includes('Chưa tải được tên nhiệm vụ') && !failed.includes(missionId))
})

test('notification headings translate types, remove Alert, and render a colored severity frame', () => {
  for (const severity of ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']) {
    const html = renderToStaticMarkup(React.createElement(NotificationAlertTitle, { title: `Alert ${severity}: OUT_OF_RANGE` }))
    assert.ok(html.includes(severity) && html.includes('Vượt ngưỡng cảnh báo') && html.includes('border-'))
    assert.ok(!html.includes('Alert ') && !html.includes('OUT_OF_RANGE'))
  }
  const custom = renderToStaticMarkup(React.createElement(NotificationAlertTitle, { title: 'Lịch bảo trì' }))
  assert.ok(custom.includes('Lịch bảo trì'))
})

test('mission lookup deduplicates IDs and resolves a human-readable name', async () => {
  let effect, state
  const calls = []
  const { useAlertMissionNames } = await load('src/hooks/useAlertMissionNames.ts', {
    react: { ...React, useEffect: fn => { effect = fn }, useState: initial => {
      state ??= initial
      return [state, update => { state = typeof update === 'function' ? update(state) : update }]
    } },
    '../utils/alertPresentation': presentation,
    '../api/operator/missionApi': { missionApi: { get: async id => { calls.push(id); return { name: 'Nhiệm vụ đo thử' } } } },
  })
  useAlertMissionNames([{ message }, { message }, { missionId }], 'user-a')
  effect()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, [missionId])
  assert.equal(state.names[missionId], 'Nhiệm vụ đo thử')
  useAlertMissionNames([{ message }], 'user-a')
  effect()
  assert.equal(calls.length, 1)
})
