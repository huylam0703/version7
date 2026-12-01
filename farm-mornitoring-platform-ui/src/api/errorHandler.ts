import axios from 'axios'

const messagesByStatus: Record<number, string> = {
  400: 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại dữ liệu.',
  401: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  403: 'Tài khoản hiện không được phép thực hiện thao tác này.',
  404: 'Không tìm thấy thông tin yêu cầu hoặc dữ liệu chưa sẵn sàng. Vui lòng thử lại.',
  409: 'Yêu cầu đang bị xung đột với dữ liệu hiện tại. Vui lòng tải lại và thử lại.',
  422: 'Thông tin chưa đáp ứng yêu cầu. Vui lòng kiểm tra lại dữ liệu.',
  429: 'Hệ thống đang nhận nhiều yêu cầu. Vui lòng đợi một chút rồi thử lại.',
  500: 'Hệ thống tạm thời gặp sự cố. Vui lòng thử lại sau.',
  502: 'Kết nối tới dịch vụ đang gián đoạn. Vui lòng thử lại sau.',
  503: 'Dịch vụ hiện chưa sẵn sàng. Vui lòng thử lại sau.',
  504: 'Dịch vụ phản hồi chậm. Vui lòng thử lại sau.',
}

/** Return user-safe copy; never surface Backend response bodies or exception text. */
export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
        ? 'Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.'
        : 'Không kết nối được tới hệ thống. Vui lòng kiểm tra kết nối và thử lại.'
    }

    const status = error.response.status
    const url = error.config?.url ?? ''

    // Phân biệt đăng nhập sai với phiên đăng nhập hết hạn
    if (status === 401 && url.includes('/v1/auth/login')) {
      return 'Email hoặc mật khẩu không chính xác.'
    }

    return messagesByStatus[status] ??
      'Chưa thể hoàn tất yêu cầu. Vui lòng thử lại sau.'
  }

  // Error instances may wrap raw Backend messages, so deliberately do not use
  // error.message here. Frontend validation messages are set directly by forms.
  return 'Đã xảy ra sự cố khi xử lý yêu cầu. Vui lòng thử lại.'
}
