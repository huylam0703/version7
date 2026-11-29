import { useEffect, useState, type FormEvent } from 'react'
import { farmApi } from '../../api/farm-device/farmApi'
import { alertApi, getErrorMessage } from '../../api'
import type { AlertThreshold, Farm, SensorType } from '../../types'
import { SENSOR_TYPE_LABEL } from '../../types'
import { Button, Card, Empty, ErrorBox, Input, Modal, PageHeader, Select, Table, alertBadge } from '../../components/Ui'

const newThreshold: Partial<AlertThreshold> = {
  sensorType: 'soilMoisture',
  severity: 'warning',
  minValue: 0,
  maxValue: 100,
}

export function ThresholdsPage() {
  const [items, setItems] = useState<AlertThreshold[]>([])
  const [farms, setFarms] = useState<Farm[]>([])
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<Partial<AlertThreshold>>(newThreshold)

  async function load() {
    try {
      setError('')
      const [t, f] = await Promise.all([alertApi.thresholds(), farmApi.list()])
      setItems(t)
      setFarms(f)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  useEffect(() => { load() }, [])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    try {
      await alertApi.saveThreshold(form)
      setOpen(false)
      await load()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  return (
    <div>
      <PageHeader
        title="Ngưỡng cảnh báo"
        description="Đặt giới hạn dưới và trên để tạo cảnh báo. Chỉ quản trị viên có quyền thiết lập."
        actions={<Button onClick={() => { setForm(newThreshold); setOpen(true) }}>Thêm ngưỡng</Button>}
      />
      <ErrorBox message={error} />
      <Card>
        {items.length === 0 ? <Empty text="Chưa có ngưỡng cảnh báo." /> : (
          <Table headers={['Trang trại', 'Loại cảm biến', 'Thấp nhất', 'Cao nhất', 'Mức độ', 'Thao tác']}>
            {items.map((t) => (
              <tr key={t.id}>
                <td className="px-3 py-2">{t.farmId ? farms.find((farm) => farm.id === t.farmId)?.name ?? t.farmId : 'Tất cả trang trại'}</td>
                <td className="px-3 py-2">{SENSOR_TYPE_LABEL[t.sensorType]}</td>
                <td className="px-3 py-2">{t.minValue ?? '—'}</td>
                <td className="px-3 py-2">{t.maxValue ?? '—'}</td>
                <td className="px-3 py-2">{alertBadge(t.severity)}</td>
                <td className="px-3 py-2"><Button onClick={() => { setForm(t); setOpen(true) }}>Chỉnh sửa</Button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Modal open={open} title={form.id ? 'Chỉnh sửa ngưỡng' : 'Ngưỡng mới'} onClose={() => setOpen(false)}>
        <form className="space-y-3" onSubmit={onSubmit}>
          <Select label="Trang trại (không bắt buộc)" disabled={Boolean(form.id)} value={form.farmId || ''} onChange={(e) => setForm({ ...form, farmId: e.target.value })}>
            <option value="">Tất cả trang trại</option>
            {farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </Select>
          <Select label="Loại cảm biến" disabled={Boolean(form.id)} value={form.sensorType} onChange={(e) => setForm({ ...form, sensorType: e.target.value as SensorType })}>
            {Object.entries(SENSOR_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Input label="Thấp nhất" type="number" step="any" value={form.minValue ?? 0} onChange={(e) => setForm({ ...form, minValue: Number(e.target.value) })} />
          <Input label="Cao nhất" type="number" step="any" value={form.maxValue ?? 0} onChange={(e) => setForm({ ...form, maxValue: Number(e.target.value) })} />
          <Select label="Mức độ" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value as AlertThreshold['severity'] })}>
            <option value="info">Thông tin</option>
            <option value="warning">Cảnh báo</option>
            <option value="critical">Nghiêm trọng</option>
          </Select>
          <Button type="submit">Lưu</Button>
        </form>
      </Modal>
    </div>
  )
}
