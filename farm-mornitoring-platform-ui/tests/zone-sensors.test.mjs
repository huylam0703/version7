import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithOxc } from 'vite'

async function load(file) {
  const { code } = await transformWithOxc(fs.readFileSync(file, 'utf8'), file, { jsx: { runtime: 'automatic' } })
  const context = vm.createContext({})
  const module = new vm.SourceTextModule(code, { context })
  await module.link(async id => {
    const values = await import(id)
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const key of Object.keys(values)) this.setExport(key, values[key])
    }, { context })
  })
  await module.evaluate()
  return module.namespace
}
const { groupZoneSensors } = await load('src/utils/zoneSensors.ts')
const { ZoneSensors } = await load('src/components/ZoneSensors.tsx')
const zones = [{ id: 'z-a', farmId: 'farm-a', name: 'zone1' }, { id: 'z-b', farmId: 'farm-b', name: 'zone1' }]
const node = { nodeId: 'n-a', zoneId: 'Z-A', farmId: 'FARM-A', name: 'node1', deviceUid: 'device1', status: 'ACTIVE', lat: null, lng: null,
  channels: [{ typeCode: 'AIR_TEMP', active: true }, { typeCode: 'AIR_HUMIDITY', active: true }, { typeCode: 'LIGHT', active: false }] }

test('same-named zones stay separate, duplicate nodes are counted once and mismatched farm assignments do not leak', () => {
  const result = groupZoneSensors(zones, [node, node,
    { ...node, nodeId: 'wrong-farm', farmId: 'farm-b' },
    { ...node, nodeId: 'unknown-zone', zoneId: 'unknown' },
    { ...node, nodeId: 'n-b', zoneId: 'z-b', farmId: 'farm-b' }])
  assert.equal(result.get('z-a').length, 1)
  assert.equal(result.get('z-b').length, 1)
  assert.equal(result.get('z-a')[0].nodeId, 'n-a')
  assert.equal(result.get('z-b')[0].nodeId, 'n-b')
})

test('zone details preserve assigned nodes without coordinates and distinguish fetch errors from truly empty zones', () => {
  const render = props => renderToStaticMarkup(React.createElement(ZoneSensors, props))
  const html = render({ nodes: [node] })
  for (const text of ['1 nút · 2 kênh đang bật', 'node1', 'device1', 'Nhiệt độ', 'Độ ẩm không khí', 'Chưa có tọa độ']) assert.ok(html.includes(text))
  assert.ok(!html.includes('Ánh sáng'))
  assert.ok(render({ nodes: [] }).includes('Chưa có cảm biến'))
  assert.ok(render({ nodes: [], loading: true }).includes('Đang tải cảm biến'))
  const failed = render({ nodes: [], error: 'network' })
  assert.ok(failed.includes('Không tải được cảm biến'))
  assert.ok(!failed.includes('Chưa có cảm biến'))
})
