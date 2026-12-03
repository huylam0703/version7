import { useEffect, useState } from 'react'
import { Line, LineChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { zoneApi } from '../../api/farm-device/zoneApi'
import { getErrorMessage, sensorApi } from '../../api'
import { withReadingLocations } from '../../api/operator/sensorApi'
import type { SensorNode, SensorReading, SensorType, Zone } from '../../types'
import { SENSOR_TYPE_LABEL } from '../../types'
import { Card, Empty, ErrorBox, Input, PageHeader, Select, StatCard } from '../../components/Ui'
import { formatDate, formatNumber, parseInstant, preferredReadingScale, readingScaleLabel, statsFromValues } from '../../helpers'

export function ComparePage() {
  const [zones, setZones] = useState<Zone[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [sensorType, setSensorType] = useState<SensorType>('soilMoisture')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [nodes, setNodes] = useState<SensorNode[]>([])
  const [readings, setReadings] = useState<SensorReading[]>([])
  const [scale, setScale] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    zoneApi.list().then((list) => {
      if (signal.aborted) return
      setZones(list)
      setSelected(list.slice(0, 2).map((zone) => zone.id))
    }).catch(() => {})
    sensorApi.list({}, signal)
      .then((list) => { if (!signal.aborted) setNodes(list) })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setReadings([])
    setError('')
    setLoading(true)
    sensorApi.readings({ sensorType, from, to }, signal)
      .then((list) => { if (!signal.aborted) setReadings(list) })
      .catch((e) => { if (!signal.aborted) setError(getErrorMessage(e)) })
      .finally(() => { if (!signal.aborted) setLoading(false) })

    return () => controller.abort()
  }, [sensorType, from, to])

  function toggle(id: string) {
    setSelected((curr) => (curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id].slice(0, 4)))
  }

  const byZone = new Map<string, SensorReading[]>()
  for (const reading of withReadingLocations(readings, nodes)) {
    const zoneId = reading.zoneId
    if (!zoneId || !selected.includes(zoneId)) continue
    const zoneReadings = byZone.get(zoneId) ?? []
    zoneReadings.push(reading)
    byZone.set(zoneId, zoneReadings)
  }

  const scales = [...new Set([...byZone.values()].flat().map(readingScaleLabel))]
  const currentScale = scales.includes(scale) ? scale : preferredReadingScale(scales, sensorType)
  const valuesByZone = new Map<string, number[]>()
  const rows = new Map<string, Record<string, string | number>>()
  for (const zoneId of selected) {
    const readings = (byZone.get(zoneId) ?? []).filter((reading) => readingScaleLabel(reading) === currentScale)
    valuesByZone.set(zoneId, readings.map((reading) => reading.value))

    const averages = new Map<string, { sum: number; count: number }>()
    for (const reading of readings) {
      const point = averages.get(reading.recordedAt) ?? { sum: 0, count: 0 }
      point.sum += reading.value
      point.count++
      averages.set(reading.recordedAt, point)
    }
    for (const [time, { sum, count }] of averages) {
      const row = rows.get(time) ?? { time }
      row[zoneId] = sum / count
      rows.set(time, row)
    }
  }
  const chartData = [...rows.values()].sort((a, b) => parseInstant(String(a.time)) - parseInstant(String(b.time)))

  return (
    <div>
      <PageHeader title="So sánh dữ liệu" description="So sánh dữ liệu của cùng một loại cảm biến giữa tối đa 4 phân khu." />
      <ErrorBox message={error} />
      <div className="mb-4 grid gap-2 md:grid-cols-3">
        <Select value={sensorType} onChange={(e) => setSensorType(e.target.value as SensorType)}>
          {Object.entries(SENSOR_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Input type="date" aria-label="Từ ngày" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" aria-label="Đến ngày" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <Card className="mb-4">
        <p className="mb-2 text-sm font-medium">Chọn phân khu</p>
        <div className="flex flex-wrap gap-2">
          {zones.map((z) => (
            <button
              key={z.id}
              onClick={() => toggle(z.id)}
              className={`rounded-full border px-3 py-1 text-sm ${selected.includes(z.id) ? 'border-brand bg-brand-soft text-brand-dark' : 'border-gray-300'}`}
            >
              {z.name}
            </button>
          ))}
        </div>
      </Card>
      {scales.length > 1 && (
        <Select className="mb-4" aria-label="Đơn vị đo" value={currentScale} onChange={(e) => setScale(e.target.value)}>
          {scales.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
        </Select>
      )}
      {loading && <Empty text="Đang tải dữ liệu so sánh…" />}
      {!loading && !error && selected.length > 0 && !chartData.length && <Empty text="Không có bản đo phù hợp." />}
      {chartData.length > 0 && (
        <Card className="mb-4">
          <div className="h-72">
            <ResponsiveContainer>
              <LineChart data={chartData}>
                <XAxis dataKey="time" hide />
                <YAxis />
                <Tooltip labelFormatter={(time) => formatDate(String(time))} />
                <Legend />
                {selected.map((id, i) => (
                  <Line key={id} type="monotone" dataKey={id} name={zones.find((z) => z.id === id)?.name || id} stroke={['#c45c26', '#1d4ed8', '#b45309', '#0f766e'][i]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {selected.map((id) => {
          const values = valuesByZone.get(id)
          const name = zones.find((z) => z.id === id)?.name || id
          if (!values?.length) return <StatCard key={id} label={name} value="—" />
          const stats = statsFromValues(values)
          return <StatCard key={id} label={name} value={`Trung bình ${formatNumber(stats.avg)} ${currentScale}`} hint={`Thấp nhất ${formatNumber(stats.min)} / Cao nhất ${formatNumber(stats.max)}`} />
        })}
      </div>
    </div>
  )
}
