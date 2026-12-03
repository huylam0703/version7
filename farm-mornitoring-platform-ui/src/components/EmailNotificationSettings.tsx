import { useEffect, useState } from 'react'
import { notificationApi } from '../api/notification/notificationApi'
import { getErrorMessage } from '../api'
import { Button, Card, ErrorBox } from './Ui'
import { NotificationAlertTitle } from './AlertContent'

export function EmailNotificationSettings() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [deliveries, setDeliveries] = useState<Awaited<ReturnType<typeof notificationApi.emailDeliveries>>>([])
  useEffect(() => {
    const controller = new AbortController()
    notificationApi.emailPreference(controller.signal).then(p => setEnabled(p.enabled)).catch(e => {
      if (!controller.signal.aborted) setError(getErrorMessage(e))
    })
    notificationApi.emailDeliveries(controller.signal).then(setDeliveries).catch(e => {
      if (!controller.signal.aborted) setError(getErrorMessage(e))
    })
    return () => controller.abort()
  }, [])
  async function toggle() {
    if (enabled === null || pending) return
    setPending(true)
    setError('')
    try { setEnabled((await notificationApi.setEmailPreference(!enabled)).enabled) }
    catch (e) { setError(getErrorMessage(e)) }
    finally { setPending(false) }
  }
  async function refresh(retryId?: string) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      if (retryId) await notificationApi.retryEmail(retryId)
      setDeliveries(await notificationApi.emailDeliveries())
    } catch (e) { setError(getErrorMessage(e)) }
    finally { setPending(false) }
  }
  return <Card className="mb-4">
    <h2 className="font-semibold">Email cảnh báo vượt ngưỡng</h2>
    <p className="my-2 text-sm text-gray-500">Gửi đến email tài khoản cho các trang trại bạn được phân công. ADMIN nhận cảnh báo toàn hệ thống.</p>
    <Button variant="outline" disabled={enabled === null || pending} onClick={() => void toggle()}>
      {pending ? 'Đang lưu…' : enabled === null ? 'Đang tải…' : enabled ? 'Tắt email cảnh báo' : 'Bật email cảnh báo'}
    </Button>
    <ErrorBox message={error} />
    <details className="mt-3 text-sm"><summary>Lịch sử gửi email gần nhất</summary>
      <Button variant="outline" disabled={pending} onClick={() => void refresh()}>Tải lại trạng thái gửi</Button>
      <p className="my-2 text-gray-500">Máy chủ email chấp nhận thư chưa bảo đảm thư nằm trong Inbox; hãy kiểm tra Spam.</p>
      {deliveries.length === 0 && <p>Chưa có email cảnh báo.</p>}
      {deliveries.map(d => <div key={d.id} className="border-b py-2">
        <div className="flex flex-wrap items-center gap-2"><NotificationAlertTitle title={d.subject} /></div>
        <p>{d.status === 'SMTP_ACCEPTED' ? 'Máy chủ email đã chấp nhận' : d.status === 'FAILED' ? 'Gửi thất bại' : 'Chờ gửi'} · {d.attempts} lần thử{d.lastError ? ` · ${d.lastError}` : ''}</p>
        {d.status === 'FAILED' && <Button variant="outline" disabled={pending || !enabled} onClick={() => void refresh(d.id)}>Gửi lại email này</Button>}
      </div>)}
    </details>
  </Card>
}
