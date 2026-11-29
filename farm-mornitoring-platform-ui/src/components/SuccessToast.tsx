import { useEffect } from 'react'
import { CheckCircle2, X } from 'lucide-react'

type SuccessToastProps = {
  message: string
  onClose: () => void
}

export function SuccessToast({ message, onClose }: SuccessToastProps) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 5000)
    return () => window.clearTimeout(timer)
  }, [onClose])

  return (
    <div
      role="status"
      className="fixed top-4 right-4 z-50 flex max-w-[calc(100%-2rem)] items-start gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-green-800 shadow-lg sm:max-w-sm"
    >
      <CheckCircle2 size={22} className="mt-1 shrink-0" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-semibold">Đặt lại mật khẩu thành công</p>
        <p className="mt-1 text-sm">{message}</p>
      </div>
      <button type="button" aria-label="Đóng thông báo" onClick={onClose}>
        <X size={18} />
      </button>
    </div>
  )
}
