import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../AuthContext'
import { farmApi } from '../../api/farm-device/farmApi'
import { thresholdApi } from '../../api/alert/thresholdApi'
import { getErrorMessage } from '../../api/errorHandler'
import { usePollingResource } from '../../hooks/usePollingResource'
import { FarmEmailRecipients } from '../../components/FarmEmailRecipients'
import type { Threshold } from '../../types/alert'
import { Button, Card, Empty, ErrorBox, Input, Modal, PageHeader, Select, Table, alertBadge } from '../../components/Ui'

const sensorLabels: Record<Threshold['sensorCode'], string> = {
  AIR_TEMP: 'Nhiệt độ không khí (°C)', AIR_HUMIDITY: 'Độ ẩm không khí (%)', SOIL_MOISTURE: 'Độ ẩm đất (%)', LIGHT: 'Ánh sáng (lux)', PH: 'pH', WATER_LEVEL: 'Mực nước (cm)',
  SOIL_MOISTURE_ADC: 'Độ ẩm đất — ADC thô (ADC_COUNT)', WATER_LEVEL_ADC: 'Mực nước — ADC thô (ADC_COUNT)',
}
const severityLabels = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao', CRITICAL: 'Nghiêm trọng' } as const
type Form = { id?: string; farmId: string; sensorCode: Threshold['sensorCode']; minValue: string; maxValue: string; severity: Threshold['severity'] }
const initialForm: Form = { farmId: '', sensorCode: 'SOIL_MOISTURE', minValue: '', maxValue: '', severity: 'MEDIUM' }

export function ThresholdsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const loader = useCallback((signal: AbortSignal) => isAdmin ? thresholdApi.list(signal) : Promise.resolve([]), [isAdmin])
  const thresholds = usePollingResource(`thresholds:${isAdmin}`, loader, 0)
  const farmLoader = useCallback((signal: AbortSignal) => isAdmin ? farmApi.list(signal) : Promise.resolve([]), [isAdmin])
  const farms = usePollingResource(`threshold-farms:${isAdmin}`, farmLoader, 0)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<Form>(initialForm)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!isAdmin || lock.current) return
    const minValue = Number(form.minValue)
    const maxValue = Number(form.maxValue)
    if (!form.minValue.trim() || !form.maxValue.trim() || !Number.isFinite(minValue) || !Number.isFinite(maxValue) || minValue > maxValue) {
      setError('Vui lòng nhập hai ngưỡng là số hữu hạn, với ngưỡng thấp nhất không lớn hơn ngưỡng cao nhất.')
      return
    }
    lock.current = true; setSaving(true); setError('')
    try {
      await thresholdApi.save({ farmId: form.farmId || null, sensorCode: form.sensorCode, minValue, maxValue, severity: form.severity })
      if (alive.current) { setOpen(false); await thresholds.refresh() }
    } catch (cause) {
      if (alive.current) setError(getErrorMessage(cause))
    } finally {
      lock.current = false
      if (alive.current) setSaving(false)
    }
  }
  function edit(item?: Threshold) {
    setError('')
    setForm(item ? { id: item.id, farmId: item.farmId || '', sensorCode: item.sensorCode, minValue: String(item.minValue), maxValue: String(item.maxValue), severity: item.severity } : { ...initialForm })
    setOpen(true)
  }
  if (!isAdmin) return <ErrorBox message="Chỉ ADMIN được truy cập cấu hình ngưỡng cảnh báo." />
  return <div>
    <PageHeader title="Ngưỡng cảnh báo" description="Cấu hình ngưỡng toàn cục hoặc theo trang trại. Chỉ ADMIN được thay đổi." actions={<Button onClick={() => edit()}>Thêm ngưỡng</Button>} />
    <ErrorBox message={thresholds.error} /><ErrorBox message={farms.error} /><ErrorBox message={error} />
    <FarmEmailRecipients />
    <p className="my-3 text-sm text-gray-500">Ngưỡng nhiệt độ: °C; độ ẩm: %; ánh sáng: lux; mực nước vật lý: cm. Nếu bản đo hiển thị ADC, chọn loại “ADC thô” và nhập ngưỡng theo số ADC (12 bit: 0–4095), không dùng ngưỡng %/cm.</p>
    <Card>
      {thresholds.loading ? <p>Đang tải ngưỡng cảnh báo…</p> : !thresholds.error && !thresholds.data?.length ? <Empty text="Chưa có ngưỡng cảnh báo." /> : null}
      {!!thresholds.data?.length && <Table headers={['Trang trại', 'Loại cảm biến', 'Thấp nhất', 'Cao nhất', 'Mức độ', 'Thao tác']}>
        {thresholds.data.map(item => <tr key={item.id}>
          <td className="px-3 py-2">{item.farmId ? farms.data?.find(farm => farm.id === item.farmId)?.name || item.farmId : 'Tất cả trang trại'}</td>
          <td className="px-3 py-2">{sensorLabels[item.sensorCode] || item.sensorCode}</td><td className="px-3 py-2">{item.minValue}</td><td className="px-3 py-2">{item.maxValue}</td>
          <td className="px-3 py-2">{alertBadge(item.severity === 'LOW' ? 'low' : item.severity === 'MEDIUM' ? 'medium' : item.severity === 'HIGH' ? 'high' : item.severity === 'CRITICAL' ? 'critical' : 'unknown')}</td>
          <td className="px-3 py-2"><Button onClick={() => edit(item)}>Chỉnh sửa</Button></td>
        </tr>)}
      </Table>}
      <Button variant="outline" onClick={() => { void thresholds.refresh(); void farms.refresh() }}>Tải lại</Button>
    </Card>
    <Modal open={open} title={form.id ? 'Chỉnh sửa ngưỡng' : 'Ngưỡng mới'} onClose={() => { if (!saving) setOpen(false) }}>
      <form onSubmit={onSubmit} className="space-y-3">
        <ErrorBox message={error} />
        <fieldset disabled={saving} className="space-y-3">
          <Select label="Trang trại" disabled={!!form.id} value={form.farmId} onChange={e => setForm({ ...form, farmId: e.target.value })}><option value="">Tất cả trang trại</option>{farms.data?.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}{form.farmId && !farms.data?.some(f => f.id === form.farmId) && <option value={form.farmId}>{form.farmId}</option>}</Select>
          <Select label="Loại cảm biến" disabled={!!form.id} value={form.sensorCode} onChange={e => setForm({ ...form, sensorCode: e.target.value as Threshold['sensorCode'] })}>{Object.entries(sensorLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</Select>
          <Input label="Thấp nhất" type="number" step="any" required value={form.minValue} onChange={e => setForm({ ...form, minValue: e.target.value })} />
          <Input label="Cao nhất" type="number" step="any" required value={form.maxValue} onChange={e => setForm({ ...form, maxValue: e.target.value })} />
          <Select label="Mức độ" value={form.severity} onChange={e => setForm({ ...form, severity: e.target.value as Threshold['severity'] })}>{Object.entries(severityLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</Select>
          <Button type="submit">{saving ? 'Đang lưu…' : 'Lưu'}</Button>
        </fieldset>
      </form>
    </Modal>
  </div>
}
