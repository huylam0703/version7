import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { farmApi } from '../../api/farm-device/farmApi'
import { zoneApi } from '../../api/farm-device/zoneApi'
import { getErrorMessage, sensorApi } from '../../api'
import { withReadingLocations } from '../../api/operator/sensorApi'
import type { Farm, SensorNode, SensorReading, SensorType, Zone } from '../../types'
import { SENSOR_TYPE_LABEL } from '../../types'
import { Button, Card, Empty, ErrorBox, Input, PageHeader, Select, StatCard, Table } from '../../components/Ui'
import { downloadCsv, formatCsvDate, formatDate, formatNumber, preferredReadingScale, readingScaleLabel, statsFromValues } from '../../helpers'

export function SensorHistoryPage() {
  const [farms, setFarms] = useState<Farm[]>([])
  const [zones, setZones] = useState<Zone[]>([])
  const [nodes, setNodes] = useState<SensorNode[]>([])
  const [readings, setReadings] = useState<SensorReading[]>([])
  const [farmId, setFarmId] = useState('')
  const [zoneId, setZoneId] = useState('')
  const [nodeId, setNodeId] = useState('')
  const [sensorType, setSensorType] = useState<SensorType>('soilMoisture')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [scale, setScale] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => { farmApi.list().then(setFarms).catch(() => setFarms([])) }, [])
  useEffect(() => {
    let active = true
    setZones([])
    zoneApi.list(farmId || undefined)
      .then((list) => { if (active) setZones(list) })
      .catch(() => {})
    return () => { active = false }
  }, [farmId])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    sensorApi.list({}, signal)
      .then((list) => { if (!signal.aborted) setNodes(list) })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const visibleNodes = nodes.filter((node) => (!farmId || node.farmId === farmId) && (!zoneId || node.zoneId === zoneId))
  const nodeCode = nodes.find((node) => node.id === nodeId)?.code

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setError('')
    setLoading(true)
    setReadings([])
    sensorApi.readings({
      includeInvalid: true,
      sensorNodeId: nodeId || undefined,
      sensorNodeCode: nodeCode,
      sensorType,
      from,
      to,
    }, signal)
      .then((list) => { if (!signal.aborted) setReadings(list) })
      .catch((e) => { if (!signal.aborted) setError(getErrorMessage(e)) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [nodeId, nodeCode, sensorType, from, to])

  const visibleReadings = withReadingLocations(readings, nodes).filter((reading) =>
    (!farmId || reading.farmId === farmId) && (!zoneId || reading.zoneId === zoneId),
  )
  const scales = [...new Set(visibleReadings.map(readingScaleLabel))]
  const currentScale = scales.includes(scale) ? scale : preferredReadingScale(scales, sensorType)
  const chartReadings = visibleReadings.filter((reading) => reading.validationStatus !== 'INVALID' && readingScaleLabel(reading) === currentScale)
  const stats = statsFromValues(chartReadings.map((r) => r.value))
  const latest = chartReadings.at(-1)
  const zonesById = new Map(zones.map((zone) => [zone.id, zone.name]))

  return (
    <div>
      <PageHeader
        title="Lịch sử dữ liệu cảm biến"
        description="Xem dữ liệu đo, thống kê và CSV theo giờ Việt Nam (UTC+7). Độ ẩm đất: %, mực nước: cm; dữ liệu ADC lịch sử giữ riêng."
        actions={<Button disabled={visibleReadings.length === 0} onClick={() => downloadCsv('sensor-history.csv', [['Time (Vietnam UTC+07:00)', 'Value', 'Unit', 'Value kind', 'ADC resolution bits', 'Validation status'], ...visibleReadings.map((r) => [formatCsvDate(r.recordedAt), String(r.value), r.unit || '', r.valueKind || '', String(r.adcResolutionBits ?? ''), r.validationStatus || ''])])}>Xuất CSV</Button>}
      />
      <ErrorBox message={error} />
      {nodeId && <Link className="mb-4 inline-block text-brand" to={`/alerts?nodeId=${encodeURIComponent(nodeId)}`}>Xem cảnh báo của Sensor Node</Link>}
      <div className="mb-4 grid gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Select value={farmId} onChange={(e) => { setFarmId(e.target.value); setZoneId(''); setNodeId('') }}>
          <option value="">Tất cả trang trại</option>
          {farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </Select>
        <Select value={zoneId} onChange={(e) => { setZoneId(e.target.value); setNodeId('') }}>
          <option value="">Tất cả phân khu</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </Select>
        <Select value={nodeId} onChange={(e) => setNodeId(e.target.value)}>
          <option value="">Tất cả nút cảm biến</option>
          {visibleNodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
        </Select>
        <Select value={sensorType} onChange={(e) => setSensorType(e.target.value as SensorType)}>
          {Object.entries(SENSOR_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Input type="date" aria-label="Từ ngày" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" aria-label="Đến ngày" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {scales.length > 1 && (
        <Select className="mb-4" aria-label="Đơn vị đo" value={currentScale} onChange={(e) => setScale(e.target.value)}>
          {scales.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
        </Select>
      )}
      {loading && <Empty text="Đang tải lịch sử cảm biến…" />}
      {!loading && !error && visibleReadings.length === 0 && <Empty text="Không có bản đo phù hợp." />}
      {visibleReadings.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <StatCard label="Thấp nhất" value={latest ? formatNumber(stats.min) : '—'} />
            <StatCard label="Cao nhất" value={latest ? formatNumber(stats.max) : '—'} />
            <StatCard label="Trung bình" value={latest ? formatNumber(stats.avg) : '—'} />
            <StatCard label="Mới nhất hợp lệ" value={latest ? formatNumber(latest.value) : '—'} hint={latest ? formatDate(latest.recordedAt) : 'Chưa có bản đo hợp lệ'} />
          </div>
          <Card className="mt-4">
            <div className="h-64">
              <ResponsiveContainer>
                <LineChart data={chartReadings}>
                  <XAxis dataKey="recordedAt" hide />
                  <YAxis />
                  <Tooltip labelFormatter={(_, payload) => formatDate(payload[0]?.payload?.recordedAt)} formatter={(value) => [String(value) + ' ' + currentScale, 'Giá trị đo']} />
                  <Line type="monotone" dataKey="value" name="Giá trị đo" stroke="#c45c26" strokeWidth={2} dot={{ r: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="mt-4">
            <p className="mb-2 text-sm text-gray-500">Bản đo không hợp lệ được giữ trong bảng, không đưa vào biểu đồ và thống kê.</p>
            <Table headers={['Thời gian', 'Giá trị', 'Chất lượng dữ liệu', 'Phân khu']}>
              {visibleReadings.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2">{formatDate(r.recordedAt)}</td>
                  <td className="px-3 py-2">{r.value} {readingScaleLabel(r)}</td>
                  <td className={`px-3 py-2 ${r.validationStatus === 'INVALID' ? 'font-semibold text-red-600' : ''}`}>{r.validationStatus === 'INVALID' ? 'Không hợp lệ (INVALID)' : r.validationStatus === 'VALID' ? 'Hợp lệ (VALID)' : 'Chưa rõ'}</td>
                  <td className="px-3 py-2">{(r.zoneId && (zonesById.get(r.zoneId) ?? r.zoneId)) || '—'}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </div>
  )
}
