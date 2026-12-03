import { isAxiosError } from 'axios'
import { getErrorMessage } from '../errorHandler'

export class PushError extends Error {}

export function getNotificationError(error: unknown, resource: 'inbox' | 'push' | 'create' = 'inbox') {
  if (error instanceof PushError) return error.message
  const status = isAxiosError(error) ? error.response?.status : undefined
  if (status === 404 && resource === 'inbox') return 'Thông báo không tồn tại hoặc không còn khả dụng.'
  if (status === 409 && resource === 'push') return 'Đăng ký thông báo đẩy bị xung đột. Vui lòng thử lại.'
  if (status === 503 && resource === 'push') return 'Dịch vụ thông báo đẩy hiện chưa được bật.'
  return getErrorMessage(error)
}
