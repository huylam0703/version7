import { useEffect } from 'react'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { Lock, LockOpen, TriangleAlert } from 'lucide-react'
import type { AlertSeverity, MissionStatus, SensorStatus } from '../types'
import { NODE_STATUS_LABELS, type SensorNodeDto } from '../types/sensor'
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p> : null}
      </div>
      {actions}
    </div>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_0_rgba(28,25,23,0.03)] ${className}`}>
      {children}
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string
  value: string | number
  hint?: string
}) {
  return (
    <Card className="relative overflow-hidden">
      <span className="absolute inset-y-3 left-0 w-1 rounded-r bg-brand" />
      <p className="pl-2 text-sm text-muted">{label}</p>
      <p className="mt-1 pl-2 text-2xl font-semibold tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-1 pl-2 text-xs text-stone-400">{hint}</p> : null}
    </Card>
  )
}

export function Button({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  disabled,
}: {
  children: ReactNode
  onClick?: () => void
  type?: 'button' | 'submit'
  variant?: 'primary' | 'ghost' | 'danger' | 'outline'
  disabled?: boolean
}) {
  const styles = {
    primary: 'bg-brand text-white hover:bg-brand-dark',
    ghost: 'bg-stone-100 text-stone-800 hover:bg-stone-200',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    outline: 'border border-line bg-surface text-stone-800 hover:bg-stone-50',
  }[variant]
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-xl px-3.5 py-2 text-sm font-medium disabled:opacity-50 ${styles}`}
    >
      {children}
    </button>
  )
}

const fieldClass =
  'w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15'

export function Input({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <label className="block text-sm">
      {label ? <span className="mb-1 block font-medium text-stone-700">{label}</span> : null}
      <input {...props} className={fieldClass} />
    </label>
  )
}

export function Select({
  label,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      {label ? <span className="mb-1 block font-medium text-stone-700">{label}</span> : null}
      <select {...props} className={fieldClass}>
        {children}
      </select>
    </label>
  )
}

export function Textarea({
  label,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <label className="block text-sm">
      {label ? <span className="mb-1 block font-medium text-stone-700">{label}</span> : null}
      <textarea {...props} className={fieldClass} />
    </label>
  )
}

export function ErrorBox({ message }: { message?: string | null }) {
  if (!message) return null
  return <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{message}</div>
}

export function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-sm text-muted">{text}</p>
}

export function Badge({
  children,
  color,
}: {
  children: ReactNode
  color: 'green' | 'gray' | 'red' | 'orange' | 'yellow' | 'blue'
}) {
  const map = {
    green: 'bg-teal-50 text-teal-800',
    gray: 'bg-stone-100 text-stone-600',
    red: 'bg-red-50 text-red-700',
    orange: 'bg-orange-50 text-orange-800',
    yellow: 'bg-amber-50 text-amber-800',
    blue: 'bg-sky-50 text-sky-800',
  }
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${map[color]}`}>{children}</span>
}

export function sensorStatusBadge(status?: SensorStatus) {
  if (status === 'online') return <Badge color="green">Đang kết nối</Badge>
  if (status === 'maintenance') return <Badge color="yellow">Đang bảo trì</Badge>
  if (status === 'lost') return <Badge color="red">Mất liên lạc</Badge>
  return <Badge color="gray">Mất kết nối</Badge>
}

export function nodeStatusBadge(status: SensorNodeDto['status']) {
  switch (status) {
    case 'ACTIVE':
      return <Badge color="green">{NODE_STATUS_LABELS[status]}</Badge>
    case 'INACTIVE':
      return <Badge color="gray">{NODE_STATUS_LABELS[status]}</Badge>
    case 'MAINTENANCE':
      return <Badge color="yellow">{NODE_STATUS_LABELS[status]}</Badge>
    case 'LOST':
      return <Badge color="red">{NODE_STATUS_LABELS[status]}</Badge>
  }
}

export function alertBadge(severity?: AlertSeverity) {
  if (severity === 'critical') return <Badge color="red">Nghiêm trọng</Badge>
  if (severity === 'high') return <Badge color="orange">Cao</Badge>
  if (severity === 'medium') return <Badge color="yellow">Trung bình</Badge>
  if (severity === 'low') return <Badge color="gray">Thấp</Badge>
  if (severity === 'warning') return <Badge color="orange">Cảnh báo</Badge>
  if (severity === 'info') return <Badge color="yellow">Thông tin</Badge>
  return <Badge color="gray">Không xác định</Badge>
}

export function missionBadge(status?: MissionStatus) {
  if (status === 'running' || status === 'inProgress')
    return <Badge color="blue">Đang thực hiện</Badge>

  if (status === 'paused')
    return <Badge color="yellow">Tạm dừng</Badge>

  if (status === 'completed')
    return <Badge color="green">Đã hoàn thành</Badge>

  if (status === 'partial')
    return <Badge color="yellow">Hoàn thành một phần</Badge>

  if (status === 'failed')
    return <Badge color="red">Thất bại</Badge>

  if (status === 'cancelled')
    return <Badge color="gray">Đã hủy</Badge>

  if (status === 'draft')
    return <Badge color="gray">Bản nháp</Badge>

  return <Badge color="gray">Đã lên lịch</Badge>
}

export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-line text-xs uppercase tracking-wide text-stone-500">
          <tr>
            {headers.map((header) => (
              <th key={header} className="px-3 py-2.5 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line text-stone-800 [&_tr:hover]:bg-stone-50/80">{children}</tbody>
      </table>
    </div>
  )
}

export function Modal({
  open,
  title,
  onClose,
  children,
  wide = false,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-stone-950/45 p-4">
      <div className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-xl ${wide ? 'max-w-4xl' : 'max-w-lg'}`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-stone-500 hover:bg-stone-100 hover:text-ink">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
export function ConfirmDialog({
  open,
  title,
  message,
  confirmText = 'Xác nhận',
  cancelText = 'Hủy',
  tone = 'danger',
  icon,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message: ReactNode
  confirmText?: string
  cancelText?: string
  tone?: 'danger' | 'primary'
  icon?: 'lock' | 'unlock' | 'warning'
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, loading, onCancel])

  if (!open) return null

  const Icon = icon === 'unlock' ? LockOpen : icon === 'lock' ? Lock : TriangleAlert
  const iconStyle = tone === 'danger' ? 'bg-red-50 text-red-600' : 'bg-brand-soft text-brand'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4"
      onClick={() => {
        if (!loading) onCancel()
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 text-center shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full ${iconStyle}`}>
          <Icon size={22} />
        </div>
        <h2 id="confirm-title" className="text-lg font-semibold text-ink">
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">{message}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Button variant="outline" onClick={onCancel} disabled={loading}>
            {cancelText}
          </Button>
          <Button variant={tone} onClick={onConfirm} disabled={loading}>
            {loading ? 'Đang xử lý...' : confirmText}
          </Button>
        </div>
      </div>
    </div>
  )
}
