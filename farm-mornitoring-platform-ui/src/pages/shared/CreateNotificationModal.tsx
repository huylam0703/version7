import { useEffect, useRef, useState, type FormEvent } from 'react'
import { userApi } from '../../api/admin/userApi'
import { getNotificationError } from '../../api/notification/notificationErrors'
import { Button, ErrorBox, Input, Modal, Select, Textarea } from '../../components/Ui'
import type { PagedResult } from '../../types/api'
import type { User } from '../../types/auth'
import type { CreateNotificationRequest } from '../../types/notification'

const pageSize = 20
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const emptyUuid = '00000000-0000-0000-0000-000000000000'

export function CreateNotificationModal({ create, onClose }: {
  create: (request: CreateNotificationRequest) => Promise<boolean>
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState({ searchString: '', page: 1 })
  const [recipients, setRecipients] = useState<PagedResult<User> | null>(null)
  const [recipientsError, setRecipientsError] = useState('')
  const [recipient, setRecipient] = useState<User | null>(null)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [type, setType] = useState('SYSTEM')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)
  const active = useRef(false)
  const recipientRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    recipientRequest.current = controller
    void userApi.list({ ...query, pageSize }, controller.signal).then((result) => {
      if (!controller.signal.aborted) setRecipients(result)
    }).catch((requestError: unknown) => {
      if (!controller.signal.aborted) setRecipientsError(getNotificationError(requestError, 'create'))
    })
    return () => controller.abort()
  }, [query])

  function load(searchString: string, page: number) {
    recipientRequest.current?.abort()
    setRecipients(null)
    setRecipientsError('')
    setQuery({ searchString, page })
  }

  function close() {
    if (!submitting.current) onClose()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (submitting.current) return
    const userId = recipient?.userId.trim() ?? ''
    const request = { userId, title: title.trim(), message: message.trim(), type: type.trim() || 'SYSTEM' }
    if (!uuid.test(userId) || userId === emptyUuid) {
      setError('Vui lòng chọn người nhận hợp lệ.')
      return
    }
    if (!request.title || request.title.length > 255 || !request.message || request.type.length > 50) {
      setError('Tiêu đề và nội dung là bắt buộc. Tiêu đề tối đa 255 ký tự, loại thông báo tối đa 50 ký tự.')
      return
    }

    submitting.current = true
    setPending(true)
    setError('')
    try {
      const created = await create(request)
      if (!active.current) return
      if (created) onClose()
      else setError('Không thể tạo thông báo trong phiên hiện tại.')
    } catch (requestError) {
      if (active.current) setError(getNotificationError(requestError, 'create'))
    } finally {
      submitting.current = false
      if (active.current) setPending(false)
    }
  }

  const users = recipients?.items ?? []
  // Keep an explicitly selected recipient when searching or moving to another page.
  const options = recipient && !users.some((user) => user.userId === recipient.userId)
    ? [recipient, ...users]
    : users

  return (
    <Modal open title="Tạo thông báo" onClose={close}>
      <form className="mb-3 space-y-2" onSubmit={(event) => {
        event.preventDefault()
        load(search.trim(), 1)
      }}>
        <Input label="Tìm người nhận" value={search} onChange={(event) => setSearch(event.target.value)} disabled={pending} />
        <Button type="submit" variant="outline" disabled={pending}>Tìm kiếm</Button>
      </form>

      <ErrorBox message={recipientsError} />
      {recipientsError && (
        <Button variant="outline" disabled={pending} onClick={() => load(query.searchString, query.page)}>Thử lại</Button>
      )}
      {!recipients && !recipientsError && <p role="status" className="mb-2 text-sm text-muted">Đang tải người nhận…</p>}
      {recipients && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted">
          <span>{recipients.total === 0 ? 'Không tìm thấy người nhận.' : `Trang ${recipients.page} · ${recipients.total} người dùng`}</span>
          <Button variant="outline" disabled={pending || recipients.page <= 1}
            onClick={() => load(query.searchString, recipients.page - 1)}>Trang trước</Button>
          <Button variant="outline" disabled={pending || recipients.page * recipients.pageSize >= recipients.total}
            onClick={() => load(query.searchString, recipients.page + 1)}>Trang sau</Button>
        </div>
      )}

      <form className="space-y-3" onSubmit={(event) => void submit(event)}>
        <ErrorBox message={error} />
        <Select label="Người nhận" required disabled={pending || !options.length} value={recipient?.userId ?? ''}
          onChange={(event) => setRecipient(options.find((user) => user.userId === event.target.value) ?? null)}>
          <option value="">Chọn người nhận</option>
          {options.map((user) => <option key={user.userId} value={user.userId}>{user.fullName} ({user.email})</option>)}
        </Select>
        <Input label="Tiêu đề" required maxLength={255} disabled={pending} value={title}
          onChange={(event) => setTitle(event.target.value)} />
        <Textarea label="Nội dung" required rows={4} disabled={pending} value={message}
          onChange={(event) => setMessage(event.target.value)} />
        <Input label="Loại thông báo" maxLength={50} disabled={pending} value={type}
          onChange={(event) => setType(event.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={pending} onClick={close}>Hủy</Button>
          <Button type="submit" disabled={pending || !recipient}>{pending ? 'Đang tạo…' : 'Tạo thông báo'}</Button>
        </div>
      </form>
    </Modal>
  )
}
