
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { homePathByRole, useAuth } from '../AuthContext'
import { SuccessToast } from '../components/SuccessToast'
import { Button, ErrorBox, Input } from '../components/Ui'
import { getErrorMessage } from '../api/errorHandler'

export function LoginPage() {
  const { login, token, user, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState('')

  const passwordResetSuccess = location.state?.passwordResetSuccess === true
  const [showSuccess, setShowSuccess] = useState(passwordResetSuccess)
  const closeToast = useCallback(() => setShowSuccess(false), [])

  useEffect(() => {
    if (passwordResetSuccess) {
      navigate('/login', { replace: true, state: null })
    }
  }, [navigate, passwordResetSuccess])

  if (token && user) {
    return (
      <Navigate
        to={homePathByRole(user.role)}
        replace
      />
    )
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')

    if (!email.trim() || !password.trim()) {
      setError('Vui lòng nhập email và mật khẩu.')
      return
    }

    try {
      const loggedInUser = await login(
        email.trim(),
        password,
        remember
      )

      navigate(homePathByRole(loggedInUser.role), {
        replace: true,
      })
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-2">
      {showSuccess && (
        <SuccessToast
          message="Mật khẩu mới đã được gửi đến email của bạn."
          onClose={closeToast}
        />
      )}
      <section className="hidden flex-col justify-between bg-stone-950 p-10 text-stone-100 lg:flex">
        <div>
          <p className="text-sm font-semibold tracking-[0.18em] text-brand uppercase">
            Fieldline
          </p>
          <h1 className="mt-8 max-w-md text-4xl font-semibold leading-tight text-white">
            Giám sát trang trại bằng cách thu thập dữ liệu cảm biến hỗ trợ UAV.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-stone-400">
            Theo dõi các trang trại, phân khu, nút cảm biến, nhiệm vụ thu thập dữ liệu và cảnh báo.
            Bảng điều khiển này dùng để giám sát các nhiệm vụ, không dùng để điều khiển bay cho thiết bị bay.
          </p>
        </div>

        <p className="max-w-md text-sm text-stone-500">
          Đăng nhập để xem các trang trại, cảm biến, cảnh báo và nhiệm vụ thu thập dữ liệu.
        </p>
      </section>

      <section className="flex items-center justify-center p-4">
        <form
          onSubmit={onSubmit}
          className="w-full max-w-md space-y-4 rounded-3xl border border-line bg-surface p-8 shadow-sm"
        >
          <div>
            <p className="text-sm font-semibold text-brand">Fieldline</p>
            <h2 className="mt-2 text-2xl font-semibold text-ink">
              Đăng nhập
            </h2>
            <p className="text-sm text-muted">
              Đăng nhập bằng tài khoản đã đăng ký của bạn để truy cập vào không gian làm việc.
            </p>
          </div>

          <ErrorBox message={error} />

          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <div className="relative">
            <Input
              label="Mật khẩu"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />

            <button
              type="button"
              className="absolute top-8 right-3 text-stone-500"
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm text-stone-600">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              Ghi nhớ đăng nhập
            </label>

            <Link
              to="/forgot-password"
              className="text-sm font-medium text-brand hover:underline"
            >
              Quên mật khẩu?
            </Link>
          </div>

          <Button type="submit" disabled={loading}>
            {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </Button>
        </form>
      </section>
    </div>
  )
}
