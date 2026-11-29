import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react'
import { authApi } from '../api/authApi'
import { getErrorMessage } from '../api/errorHandler'
import { Button, ErrorBox, Input } from '../components/Ui'

const RESEND_DELAY_MS = 60_000

export function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [step, setStep] = useState<'email' | 'otp'>('email')
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [resendAt, setResendAt] = useState(0)
  const [now, setNow] = useState(0)

  const verifyOtp = step === 'otp'
  const remaining = Math.max(0, Math.ceil((resendAt - now) / 1000))

  useEffect(() => {
    if (!resendAt) return

    const timer = window.setInterval(() => {
      const currentTime = Date.now()
      setNow(currentTime)
      if (currentTime >= resendAt) window.clearInterval(timer)
    }, 1000)

    return () => window.clearInterval(timer)
  }, [resendAt])

  async function sendOtp() {
    if (loading || remaining > 0) return

    setLoading(true)
    setError('')

    try {
      const address = email.trim()
      await authApi.forgotPassword(address)

      const sentAt = Date.now()
      setEmail(address)
      setOtp('')
      setStep('otp')
      setNow(sentAt)
      setResendAt(sentAt + RESEND_DELAY_MS)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (loading) return

    if (!verifyOtp) {
      await sendOtp()
      return
    }

    if (!/^\d{6}$/.test(otp)) {
      setError('Vui lòng nhập mã xác minh gồm 6 chữ số.')
      return
    }

    setLoading(true)
    setError('')

    try {
      await authApi.resetPassword(email, otp)
      navigate('/login', {
        replace: true,
        state: { passwordResetSuccess: true },
      })
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md space-y-5 rounded-3xl border border-line bg-surface p-8 shadow-sm"
      >
        <p className="text-sm font-semibold text-brand">Fieldline</p>

        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-50 text-green-700">
          {verifyOtp ? <ShieldCheck size={24} /> : <Mail size={24} />}
        </div>

        <div>
          <h1 className="text-2xl font-semibold text-ink">
            {verifyOtp ? 'Xác minh danh tính của bạn' : 'Quên mật khẩu'}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {verifyOtp
              ? 'Nếu tài khoản của bạn tồn tại, một mã xác minh đã được gửi đến email của bạn.'
              : 'Nhập địa chỉ email đã đăng ký của bạn.'}
          </p>
        </div>

        <ErrorBox message={error} />

        {verifyOtp ? (
          <>
            <p className="break-all text-sm text-ink">{email}</p>
            <Input
              label="Mã xác minh"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
            <p className="text-xs text-muted">Mã xác minh sẽ hết hạn sau 5 phút.</p>
          </>
        ) : (
          <Input
            label="Địa chỉ email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={loading}
            required
          />
        )}

        <Button type="submit" disabled={loading}>
          {loading ? 'Vui lòng chờ...' : verifyOtp ? 'Đặt lại mật khẩu' : 'Gửi mã xác minh'}
        </Button>

        {verifyOtp && (
          <button
            type="button"
            disabled={loading || remaining > 0}
            onClick={sendOtp}
            className="w-full text-sm font-medium text-brand hover:underline disabled:text-muted disabled:no-underline"
          >
            {remaining > 0
              ? `Gửi lại mã sau ${remaining} giây`
              : 'Gửi lại mã xác minh'}
          </button>
        )}

        <Link
          to="/login"
          className="flex items-center justify-center gap-2 text-sm font-medium text-brand hover:underline"
        >
          <ArrowLeft size={16} />
          Trở lại trang đăng nhập
        </Link>
      </form>
    </div>
  )
}
