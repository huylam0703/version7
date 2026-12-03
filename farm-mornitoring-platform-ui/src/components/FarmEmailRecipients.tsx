import { useEffect, useState } from 'react'
import { farmApi } from '../api/farm-device/farmApi'
import { userApi } from '../api/admin/userApi'
import { notificationApi } from '../api/notification/notificationApi'
import { getErrorMessage } from '../api'
import type { Farm } from '../types'
import type { User } from '../types/auth'
import { Button, Card, ErrorBox, Select } from './Ui'

export function FarmEmailRecipients() {
  const [farms, setFarms] = useState<Farm[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [farmId, setFarmId] = useState('')
  const [assigned, setAssigned] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    farmApi.list(controller.signal).then(setFarms).catch(e => {
      if (!controller.signal.aborted) setError(getErrorMessage(e))
    })
    async function loadUsers() {
      const all: User[] = []
      for (let page = 1; ; page++) {
        const result = await userApi.list({ page, pageSize: 100, status: 'ACTIVE' }, controller.signal)
        all.push(...result.items)
        if (all.length >= result.total || result.items.length === 0) break
      }
      if (!controller.signal.aborted) setUsers(all.filter(u => u.role === 'OPERATOR'))
    }
    loadUsers().catch(e => { if (!controller.signal.aborted) setError(getErrorMessage(e)) })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    setAssigned([])
    if (!farmId) return
    const controller = new AbortController()
    setLoading(true)
    notificationApi.farmRecipients(farmId, controller.signal).then(setAssigned).catch(e => {
      if (!controller.signal.aborted) setError(getErrorMessage(e))
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [farmId])
  async function toggle(userId: string) {
    if (busy || loading || !farmId) return
    const enabled = !assigned.some(id => id.toLowerCase() === userId.toLowerCase())
    setBusy(true)
    setError('')
    try {
      await notificationApi.assignFarmRecipient(farmId, userId, enabled)
      setAssigned(await notificationApi.farmRecipients(farmId))
    } catch (e) { setError(getErrorMessage(e)) }
    finally { setBusy(false) }
  }
  return <Card className="mt-4">
    <h2 className="mb-2 font-semibold">Người nhận cảnh báo theo trang trại</h2>
    <p className="mb-3 text-sm text-gray-500">ADMIN nhận cảnh báo toàn hệ thống. Chỉ phân công nhân viên có trách nhiệm theo dõi trang trại; email lấy từ tài khoản đang hoạt động.</p>
    <Select aria-label="Trang trại nhận email" value={farmId} disabled={busy} onChange={e => setFarmId(e.target.value)}>
      <option value="">Chọn trang trại</option>
      {farms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </Select>
    <ErrorBox message={error} />
    {loading && <p>Đang tải phân công…</p>}
    {farmId && users.map(u => <div key={u.userId} className="flex items-center justify-between gap-2 border-b py-2 text-sm">
      <span>{u.fullName} · {u.email}</span>
      <Button variant="outline" disabled={busy || loading} onClick={() => void toggle(u.userId)}>
        {assigned.some(id => id.toLowerCase() === u.userId.toLowerCase()) ? 'Gỡ người nhận' : 'Thêm người nhận'}
      </Button>
    </div>)}
  </Card>
}
