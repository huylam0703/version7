import { useEffect, useState } from 'react'
import { alertApi, getErrorMessage } from '../../api'
import type { AlertItem, AlertSeverity, AlertStatus } from '../../types'
import { Button, Card, Empty, ErrorBox, PageHeader, Select, Table, alertBadge } from '../../components/Ui'
import { formatDate } from '../../helpers'

const alertStatusLabels: Record<AlertStatus, string> = {
  open: 'Đang mở',
  acknowledged: 'Đã xác nhận',
  closed: 'Đã đóng',
}

export function AlertsPage() {
  const [items, setItems] = useState<AlertItem[]>([])
  const [severity, setSeverity] = useState<'' | AlertSeverity>('')
  const [status, setStatus] = useState<'' | AlertStatus>('')
  const [error, setError] = useState('')

  async function load() {
    try {
      setError('')
      setItems(await alertApi.list({ severity: severity || undefined, status: status || undefined }))
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  useEffect(() => { load() }, [severity, status])

  async function setAlertStatus(id: string, next: 'acknowledged' | 'closed') {
    try {
      await alertApi.updateStatus(id, next)
      await load()
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  return (
    <div>
      <PageHeader title="Quản lý cảnh báo" description="Xem, xác nhận và đóng cảnh báo của trang trại." />
      <ErrorBox message={error} />
      <div className="mb-4 flex max-w-lg gap-2">
        <Select value={severity} onChange={(e) => setSeverity(e.target.value as AlertSeverity | '')}>
          <option value="">Tất cả mức độ</option>
          <option value="critical">Nghiêm trọng</option>
          <option value="warning">Cảnh báo</option>
          <option value="info">Thông tin</option>
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value as AlertStatus | '')}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(alertStatusLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
      </div>
      <Card>
        {items.length === 0 ? <Empty text="Không có cảnh báo." /> : (
          <Table headers={['Cảnh báo', 'Trang trại / Phân khu', 'Mức độ', 'Trạng thái', 'Thời gian', 'Thao tác']}>
            {items.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2">
                  <p className="font-medium">{a.title}</p>
                  <p className="text-xs text-gray-500">{a.message}</p>
                </td>
                <td className="px-3 py-2">{a.farmName || '—'} / {a.zoneName || '—'}</td>
                <td className="px-3 py-2">{alertBadge(a.severity)}</td>
                <td className="px-3 py-2">{alertStatusLabels[a.status] ?? a.status}</td>
                <td className="px-3 py-2">{a.createdAt ? formatDate(a.createdAt) : '—'}</td>
                <td className="px-3 py-2 space-x-2">
                  {a.status === 'open' ? <Button variant="outline" onClick={() => setAlertStatus(a.id, 'acknowledged')}>Xác nhận</Button> : null}
                  {a.status !== 'closed' ? <Button variant="ghost" onClick={() => setAlertStatus(a.id, 'closed')}>Đóng</Button> : null}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  )
}
