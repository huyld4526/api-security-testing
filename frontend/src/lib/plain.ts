import { zapLabel } from '../../../shared/zap.ts';
import type { CheckStatus, Finding, Result } from './api';
import type { LanguageContextValue } from './i18n';

type Category = Finding['category'];
type T = LanguageContextValue['t'];

// What each category means to the person who owns the app. The technical name stays in the details.
export function plain({ category, method }: { category: Category; method: string }, t: T): { topic: string; bad: string; good: string; why: string; fix: string } {
  const reads = method === 'GET';
  switch (category) {
    case 'API1_BOLA': return {
      topic: t('Personal data', 'Dữ liệu cá nhân'),
      bad: reads ? t('A user can see another user’s data', 'Người dùng xem được dữ liệu của người khác') : t('A user can change another user’s data', 'Người dùng sửa được dữ liệu của người khác'),
      good: t('Each user only reaches their own data', 'Mỗi người dùng chỉ thấy dữ liệu của mình'),
      why: t('Anyone with an account could read or change what belongs to other customers.', 'Bất kỳ ai có tài khoản đều có thể xem hoặc sửa thông tin của khách hàng khác.'),
      fix: t('On the server, check that the signed-in user owns the item before returning or changing it.', 'Ở máy chủ, kiểm tra người đang đăng nhập có đúng là chủ của dữ liệu trước khi trả về hoặc cho sửa.'),
    };
    case 'API3_BOPLA': return {
      topic: t('Sensitive fields', 'Thông tin nhạy cảm'),
      bad: reads ? t('The app reveals sensitive information', 'Ứng dụng để lộ thông tin nhạy cảm') : t('Users can change fields they should not', 'Người dùng sửa được thông tin không được phép sửa'),
      good: t('Sensitive fields stay protected', 'Thông tin nhạy cảm được giữ kín'),
      why: reads ? t('Passwords or internal details could end up in the wrong hands.', 'Mật khẩu hoặc thông tin nội bộ có thể rơi vào tay người khác.') : t('A user could, for example, give themselves administrator rights.', 'Ví dụ, một người dùng có thể tự nâng mình lên thành quản trị viên.'),
      fix: reads ? t('Return only the fields each role needs. Never include passwords in a response.', 'Chỉ trả về những trường mà từng vai trò cần. Không bao giờ trả mật khẩu trong phản hồi.') : t('Accept only a fixed list of fields a user may change; ignore or refuse the rest.', 'Chỉ nhận một danh sách trường cố định mà người dùng được sửa; bỏ qua hoặc từ chối phần còn lại.'),
    };
    case 'API5_BFLA': return {
      topic: t('Admin functions', 'Chức năng quản trị'),
      bad: t('Ordinary users can use admin functions', 'Người dùng thường dùng được chức năng quản trị'),
      good: t('Admin functions are for admins only', 'Chức năng quản trị chỉ dành cho quản trị viên'),
      why: t('A normal account could view or manage the whole system.', 'Một tài khoản bình thường có thể xem hoặc điều khiển cả hệ thống.'),
      fix: t('Check the role on the server for every admin operation, not only in the app.', 'Kiểm tra vai trò ở máy chủ cho từng chức năng quản trị, không chỉ ẩn nút trong app.'),
    };
    case 'AUTHN': return {
      topic: t('Sign-in', 'Đăng nhập'),
      bad: t('Sign-in can be bypassed or is checked too loosely', 'Lớp đăng nhập kiểm tra chưa chặt, có thể bị vượt qua'),
      good: t('Only signed-in people get in', 'Chỉ người đăng nhập đúng mới vào được'),
      why: t('Someone without a valid session could act as a customer.', 'Người không có phiên đăng nhập hợp lệ vẫn có thể thao tác như khách hàng.'),
      fix: t('Verify the token, its signature and its expiry on the server for every request.', 'Ở máy chủ, xác minh mã đăng nhập, chữ ký và thời hạn của nó trong mọi yêu cầu.'),
    };
    case 'API4_RATE_LIMITING': return {
      topic: t('Abuse limits', 'Chống dò và lạm dụng'),
      bad: t('Requests can be repeated without limit', 'Có thể thử đi thử lại không giới hạn'),
      good: t('Repeated attempts are limited', 'Việc thử liên tục đã được giới hạn'),
      why: t('Passwords or codes could be guessed, or the service slowed down for everyone.', 'Kẻ xấu có thể dò mật khẩu, mã xác nhận hoặc làm hệ thống chậm đi.'),
      fix: t('Limit attempts by account and address, and slow down after failures.', 'Giới hạn số lần thử theo tài khoản và địa chỉ, tăng thời gian chờ sau mỗi lần sai.'),
    };
    case 'API8_MISCONFIGURATION': return {
      topic: t('System settings', 'Cấu hình hệ thống'),
      bad: t('Internal settings are visible from outside', 'Cấu hình nội bộ bị lộ ra ngoài'),
      good: t('Internal settings are not exposed', 'Cấu hình nội bộ không bị lộ'),
      why: t('Technical details help an attacker prepare the next step.', 'Thông tin kỹ thuật bị lộ giúp kẻ xấu chuẩn bị bước tấn công tiếp theo.'),
      fix: t('Turn off debug pages and features outside development.', 'Tắt các trang và tính năng gỡ lỗi khi đưa ra sử dụng thật.'),
    };
    case 'SECURITY_HEADERS': return {
      topic: t('Browser protection', 'Bảo vệ trình duyệt'),
      bad: t('Browser protections are missing', 'Thiếu lớp bảo vệ cho trình duyệt'),
      good: t('Browser protections are on', 'Lớp bảo vệ cho trình duyệt đã bật'),
      why: t('The browser cannot block some common tricks for you.', 'Trình duyệt không thể tự chặn giúp một số kiểu tấn công phổ biến.'),
      fix: t('Send the security headers that fit each page or API.', 'Gửi kèm các tiêu đề bảo mật phù hợp cho từng trang hoặc API.'),
    };
    case 'INPUT_VALIDATION': return {
      topic: t('Data entry', 'Dữ liệu nhập vào'),
      bad: t('The app accepts invalid data', 'Ứng dụng nhận cả dữ liệu không hợp lệ'),
      good: t('Invalid data is refused', 'Dữ liệu không hợp lệ bị từ chối'),
      why: t('Bad data can break features or open the way to other attacks.', 'Dữ liệu sai có thể làm hỏng chức năng hoặc mở đường cho kiểu tấn công khác.'),
      fix: t('Check type, length and format on the server, and refuse what does not fit.', 'Kiểm tra kiểu, độ dài và định dạng ở máy chủ; từ chối dữ liệu không đúng.'),
    };
    case 'ERROR_HANDLING': return {
      topic: t('Error handling', 'Xử lý lỗi'),
      bad: t('Unexpected input is not handled cleanly', 'Hệ thống xử lý chưa đúng khi gặp yêu cầu bất thường'),
      good: t('Unexpected input is handled cleanly', 'Yêu cầu bất thường được xử lý gọn gàng'),
      why: t('Raw errors can reveal how the system works inside, or stop it.', 'Lỗi thô có thể để lộ cách hệ thống hoạt động hoặc làm dịch vụ dừng lại.'),
      fix: t('Answer with a short, general error and keep the details in the server log.', 'Trả về thông báo lỗi ngắn gọn, chung chung và chỉ ghi chi tiết ở nhật ký máy chủ.'),
    };
    case 'TLS': return {
      topic: t('Encrypted connection', 'Kết nối mã hóa'),
      bad: t('The connection is not protected well enough', 'Kết nối chưa được bảo vệ đủ tốt'),
      good: t('The connection is encrypted', 'Kết nối được mã hóa'),
      why: t('Someone on the same network could read what customers send.', 'Người ở cùng mạng có thể đọc được thông tin khách hàng gửi đi.'),
      fix: t('Use HTTPS everywhere with a valid certificate and modern settings.', 'Dùng HTTPS ở mọi nơi với chứng chỉ hợp lệ và cấu hình mới.'),
    };
    case 'CORS': return {
      topic: t('Access from other sites', 'Truy cập từ trang web khác'),
      bad: t('Unknown websites can call the API', 'Trang web lạ gọi được vào API'),
      good: t('Only allowed websites can call the API', 'Chỉ trang web được phép mới gọi được API'),
      why: t('A malicious page could use a customer’s session behind their back.', 'Một trang web xấu có thể lợi dụng phiên đăng nhập của khách hàng.'),
      fix: t('Allow only the website addresses the app needs.', 'Chỉ cho phép những địa chỉ web mà ứng dụng thật sự cần.'),
    };
    case 'LOGGING': return {
      topic: t('Activity records', 'Ghi nhật ký'),
      bad: t('Important events are not recorded', 'Sự kiện quan trọng chưa được ghi lại'),
      good: t('Important events are recorded', 'Sự kiện quan trọng đã được ghi lại'),
      why: t('If something happens, nobody can tell when or how.', 'Khi có sự cố, không ai biết nó xảy ra lúc nào và ra sao.'),
      fix: t('Record sign-ins, refusals and admin actions, without personal data or passwords.', 'Ghi lại đăng nhập, lần bị từ chối và thao tác quản trị; không ghi mật khẩu hay dữ liệu cá nhân.'),
    };
  }
}

export function headline(item: { category: Category; method: string; result: Result; rule_id?: string | null }, t: T) {
  const alert = zapLabel(item.rule_id, t);
  if (alert) return alert;
  const words = plain(item, t);
  return { FAIL: words.bad, PASS: words.good,
    ERROR: `${words.topic}: ${t('no clear answer yet', 'chưa kết luận được')}`,
    SKIPPED: `${words.topic}: ${t('not checked', 'chưa kiểm tra')}` }[item.result];
}

// The worst outcome wins: a pass from one tool never hides a failure from another.
const weight: Record<Result, number> = { SKIPPED: 0, PASS: 1, ERROR: 2, FAIL: 3 };
const rank = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

export const bySeverity = (a: Pick<Finding, 'severity'>, b: Pick<Finding, 'severity'>) => rank[b.severity] - rank[a.severity];

// Several tools can check the same thing. People count problems, not tools.
export function worstBy(checks: CheckStatus[], key: (item: CheckStatus) => string) {
  const groups = new Map<string, CheckStatus>();
  for (const item of checks) {
    const known = groups.get(key(item));
    if (!known || weight[item.result] > weight[known.result] || (item.result === known.result && rank[item.severity] > rank[known.severity])) groups.set(key(item), item);
  }
  return [...groups.values()];
}
