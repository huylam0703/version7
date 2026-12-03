import { isAxiosError } from 'axios'
import { getErrorMessage } from '../errorHandler'

// The shared Java exception handler exposes numeric codes, not domain codes.
function backendError(error: unknown) {
  if (!isAxiosError(error)) return undefined
  const body: unknown = error.response?.data
  if (!body || typeof body !== 'object') return undefined
  const { code, message } = body as { code?: unknown; message?: unknown }
  return { status: error.response?.status, code, message }
}

export function isMissingMissionProgress(error: unknown) {
  const body = backendError(error)
  return body?.status === 404 && body.code === 1004 && body.message === 'Mission chưa có Execution'
}

const referenceMessages: Record<string, string> = {
  'Không tìm thấy nông trại.': 'Trang trại đã chọn không còn tồn tại.',
  'Nông trại đã ngưng hoạt động.': 'Trang trại đã ngừng hoạt động.',
  'Không tìm thấy UAV.': 'UAV đã chọn không còn tồn tại.',
  'UAV không thuộc nông trại đã chọn.': 'UAV không còn thuộc trang trại đã chọn.',
  'UAV không ở trạng thái READY.': 'UAV đã chọn không còn sẵn sàng (đang bận, bảo trì hoặc ngừng sử dụng).',
  'Không tìm thấy gateway.': 'Gateway đã chọn không còn tồn tại.',
  'Gateway không ở trạng thái READY.': 'Gateway đã chọn không còn sẵn sàng.',
  'Gateway chưa được gắn vào UAV đã chọn.': 'Gateway không còn gắn với UAV đã chọn.',
  'Mission references không hợp lệ': 'Thông tin thiết bị đã thay đổi.',
}

export function missionReferenceProblems(error: unknown): string[] {
  const body = backendError(error)
  if (body?.status !== 400 || body.code !== 1001 || typeof body.message !== 'string') return []
  return body.message.split('; ').flatMap(message => {
    if (referenceMessages[message]) return [referenceMessages[message]]
    const node = message.match(/^(?:Không tìm thấy node |Node )([\da-f-]{36})(?: không thuộc nông trại đã chọn\.| không ở trạng thái ACTIVE\.)?$/i)
    return node ? [`Sensor Node ${node[1]} không còn tồn tại, hoạt động hoặc thuộc trang trại đã chọn.`] : []
  })
}

export function missionCreateError(error: unknown) {
  const problems = missionReferenceProblems(error)
  if (problems.length) return `${problems.join(' ')} Vui lòng kiểm tra và chọn lại thiết bị không hợp lệ.`
  if (isAxiosError(error) && !error.response) {
    return `${getErrorMessage(error)} Chưa xác định nhiệm vụ đã được tạo hay chưa. Hãy kiểm tra danh sách nhiệm vụ trước khi tạo lại.`
  }
  return getErrorMessage(error)
}
