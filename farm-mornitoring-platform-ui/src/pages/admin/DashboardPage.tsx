import { useEffect, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { farmApi } from '../../api/farm-device/farmApi'
import { alertApi, dashboardApi, getErrorMessage, missionApi } from '../../api'
import type { AlertItem, Farm, Mission } from '../../types'
import { Card, ErrorBox, PageHeader, Select, StatCard, Table, alertBadge, missionBadge } from '../../components/Ui'
import { formatDate } from '../../helpers'

const PIE_COLORS = ['#0f766e', '#a8a29e', '#d97706', '#dc2626']

export function DashboardPage() {
  const [farms, setFarms] = useState<Farm[]>([])
  const [farmId, setFarmId] = useState('')
  const [range, setRange] = useState('7d')
  const [data, setData] = useState<Record<string, unknown>>({})
  const [alerts, setAlerts] = useState<AlertItem[]>([])
  const [missions, setMissions] = useState<Mission[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    farmApi.list().then(setFarms).catch(() => setFarms([]))
  }, [])

  useEffect(() => {
    setError('')
    Promise.all([
      dashboardApi.admin({ farmId: farmId || undefined, range }).catch(() => ({})),
      alertApi.list().catch(() => []),
      missionApi.list().catch(() => []),
    ])
      .then(([dash, a, m]) => {
        setData(dash as Record<string, unknown>)
        setAlerts(a.slice(0, 5))
        setMissions(m.slice(0, 5))
      })
      .catch((e) => setError(getErrorMessage(e)))
  }, [farmId, range])

  const readings = (data.temperatureSeries || data.readings || []) as { time?: string; recordedAt?: string; value?: number; temperature?: number; moisture?: number; humidity?: number }[]
  const chartData = readings.map((r) => ({
    time: r.time || r.recordedAt || '',
    temperature: r.temperature ?? r.value,
    moisture: r.moisture,
    humidity: r.humidity,
  }))
  const statusDist = (data.statusDistribution || [
    { name: 'Đang kết nối', value: Number(data.onlineSensors || 0) },
    { name: 'Mất kết nối', value: Number(data.offlineSensors || 0) },
  ]) as { name: string; value: number }[]

  return (
    <div>
      <PageHeader
        title="Tổng quan trang trại"
        description="Tổng quan về trang trại, cảm biến, cảnh báo và nhiệm vụ thu thập dữ liệu bằng UAV."
        actions={
          <div className="flex gap-2">
            <Select value={farmId} onChange={(e) => setFarmId(e.target.value)}>
              <option value="">Tất cả trang trại</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
            <Select value={range} onChange={(e) => setRange(e.target.value)}>
              <option value="24h">24 giờ qua</option>
              <option value="7d">7 ngày qua</option>
              <option value="30d">30 ngày qua</option>
            </Select>
          </div>
        }
      />
      <ErrorBox message={error} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Trang trại" value={Number(data.totalFarms ?? farms.length)} />
        <StatCard label="Phân khu" value={Number(data.totalZones ?? 0)} />
        <StatCard label="Nút cảm biến" value={Number(data.totalSensors ?? 0)} />
        <StatCard label="Cảm biến đang kết nối" value={Number(data.onlineSensors ?? 0)} />
        <StatCard label="Cảm biến mất kết nối" value={Number(data.offlineSensors ?? 0)} />
        <StatCard label="Cảnh báo đang mở" value={Number(data.activeAlerts ?? alerts.filter((a) => a.status !== 'closed').length)} />
        <StatCard label="Nhiệm vụ UAV đang thực hiện" value={Number(data.activeMissions ?? missions.filter((m) => m.status === 'inProgress').length)} />
        <StatCard label="Trạng thái đồng bộ" value="Đã đồng bộ" hint="2 phút trước" />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <h3 className="mb-3 font-medium">Nhiệt độ</h3>
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={chartData}>
                <XAxis dataKey="time" hide />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="temperature" name="Nhiệt độ" stroke="#c45c26" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <h3 className="mb-3 font-medium">Trạng thái cảm biến</h3>
          <div className="h-56">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={statusDist} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70}>
                  {statusDist.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <h3 className="mb-3 font-medium">Độ ẩm đất</h3>
          <div className="h-48">
            <ResponsiveContainer>
              <LineChart data={chartData}>
                <XAxis dataKey="time" hide />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="moisture" name="Độ ẩm đất" stroke="#1d4ed8" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card>
          <h3 className="mb-3 font-medium">Độ ẩm không khí</h3>
          <div className="h-48">
            <ResponsiveContainer>
              <LineChart data={chartData}>
                <XAxis dataKey="time" hide />
                <YAxis />
                <Tooltip />
                <Line type="monotone" dataKey="humidity" name="Độ ẩm không khí" stroke="#b45309" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 font-medium">Cảnh báo gần đây</h3>
          <Table headers={['Cảnh báo', 'Mức độ', 'Thời gian']}>
            {alerts.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2">{a.title}</td>
                <td className="px-3 py-2">{alertBadge(a.severity)}</td>
                <td className="px-3 py-2">{formatDate(a.createdAt)}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card>
          <h3 className="mb-3 font-medium">Nhiệm vụ gần đây</h3>
          <Table headers={['Nhiệm vụ', 'Trạng thái', 'Trang trại']}>
            {missions.map((m) => (
              <tr key={m.id}>
                <td className="px-3 py-2">{m.name}</td>
                <td className="px-3 py-2">{missionBadge(m.status)}</td>
                <td className="px-3 py-2">{m.farmName || '—'}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </div>
  )
}
