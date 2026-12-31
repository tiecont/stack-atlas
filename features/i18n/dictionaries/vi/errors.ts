import type { errorsEn } from '../en/errors';

export const errorsVi: Record<keyof typeof errorsEn, string> = {
  'errors.genericTitle': 'Đã xảy ra lỗi',
  'errors.genericDetail': 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.',
  'errors.networkOffline': 'Không thể kết nối tới Stack Atlas API. Kiểm tra mạng và thử lại.',
  'errors.unauthorizedTitle': 'Yêu cầu đăng nhập',
  'errors.unauthorizedDetail': 'Phiên đăng nhập đã hết hạn hoặc bạn cần đăng nhập để tiếp tục.',
  'errors.forbiddenTitle': 'Không có quyền truy cập',
  'errors.forbiddenDetail': 'Tài khoản hiện tại không có quyền thực hiện thao tác này.',
  'errors.notFoundTitle': 'Không tìm thấy tài nguyên',
  'errors.notFoundDetail': 'Không tìm thấy mục được yêu cầu.',
  'errors.conflictTitle': 'Phát hiện xung đột dữ liệu',
  'errors.conflictDetail': 'Tài nguyên này đã bị thay đổi trước khi cập nhật của bạn được áp dụng.',
  'errors.rateLimitedTitle': 'Quá nhiều yêu cầu',
  'errors.rateLimitedDetail': 'Vui lòng chờ một lát trước khi thử lại.',
  'errors.tooManySubmissionsTitle': 'Quá nhiều lượt nộp bài',
  'errors.paymentRequiredTitle': 'Đã hết hạn mức Compute Credits',
  'errors.paymentRequiredDetail':
    'Workspace đã dùng hết Compute Credits hiện tại. Vui lòng liên hệ quản trị viên tổ chức.',
  'errors.accountLocked':
    'Tài khoản tạm thời bị khóa do đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.',
  'errors.invalidCredentials': 'Email hoặc mật khẩu không chính xác.',
  'errors.invalidMfaCode': 'Thông tin đăng nhập hoặc mã xác minh TOTP không hợp lệ.',
  'errors.emailAlreadyExists': 'Đã tồn tại tài khoản sử dụng địa chỉ email này.',
  'errors.validationFailed': 'Vui lòng kiểm tra các trường được đánh dấu và thử lại.',
  'errors.stdinTooLarge': 'Dữ liệu stdin tùy chỉnh không được vượt quá 16 KiB.',
  'errors.avatarHostBlocked':
    'URL ảnh đại diện phải dùng HTTPS trên avatars.githubusercontent.com hoặc gravatar.com/avatar.',
  'errors.serviceUnavailableTitle': 'Dịch vụ tạm thời gián đoạn',
  'errors.serviceUnavailableDetail':
    'Hệ thống phụ thuộc đang khôi phục. Vui lòng thử lại sau vài giây.',
  'errors.retryAction': 'Thử lại',
  'errors.goHome': 'Quay về Stack Atlas',
};
