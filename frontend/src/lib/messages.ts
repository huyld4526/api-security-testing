import type { LanguageContextValue } from './i18n';

// Answers of the server a person has to act on. Others are shown as they come.
const known: [RegExp, string][] = [
  [/^These variables have no value: (.*)\.$/, 'Các biến này chưa có giá trị: $1. Hãy chọn môi trường hoặc điền giá trị.'],
  [/^Nothing answers at this address/, 'Không có gì trả lời ở địa chỉ này. API đã chạy chưa, cổng có đúng không?'],
  [/^The name of the server was not found/, 'Không tìm thấy máy chủ theo tên miền này.'],
  [/^The server does not speak HTTPS/, 'Cổng này không dùng HTTPS. Hãy thử http://.'],
  [/^The server closed the connection/, 'Máy chủ ngắt kết nối mà không trả lời đúng chuẩn.'],
  [/^The API did not answer in time/, 'API không trả lời kịp trong 60 giây.'],
  [/^The request was stopped/, 'Đã dừng request.'],
  [/^The request failed \((.*)\)/, 'Request không thành công ($1).'],
  [/^This is not a complete address/, 'Địa chỉ chưa đầy đủ.'],
  [/^Only http:\/\/ and https/, 'Chỉ gọi được địa chỉ http:// và https://.'],
  [/^The API redirected more than/, 'API chuyển hướng quá 10 lần.'],
  [/^The script before the request failed/, 'Script chạy trước request bị lỗi nên chưa gửi. Xem mục Kiểm tra bên dưới.'],
  [/^Choose the file for "(.*)" again/, 'Hãy chọn lại tệp cho trường "$1". Nội dung tệp không được lưu.'],
  [/^The GraphQL variables are not valid/, 'Biến GraphQL không phải JSON hợp lệ.'],
  [/^"(.*)" is not a valid header name/, '"$1" không phải tên header hợp lệ.'],
  [/^The value of the header "(.*)" contains/, 'Giá trị của header "$1" có ký tự xuống dòng.'],
  [/^Enter the token address/, 'Hãy nhập địa chỉ lấy token của máy chủ OAuth 2.0.'],
  [/^Enter the sign-in address/, 'Hãy nhập địa chỉ đăng nhập của máy chủ OAuth 2.0.'],
  [/^The OAuth 2.0 server did not give a token \((.*)\)/, 'Máy chủ OAuth 2.0 không cấp token ($1).'],
  [/^Sign in to the OAuth 2.0 server first/, 'Hãy bấm Đăng nhập OAuth 2.0 trong mục Xác thực trước.'],
  [/^This sign-in is no longer valid/, 'Lần đăng nhập này đã hết hiệu lực. Hãy bắt đầu lại.'],
  [/^Someone else changed this/, 'Người khác vừa sửa mục này. Hãy tải lại trước khi lưu.'],
  [/^This is not a Postman collection/, 'Tệp này không phải Postman Collection.'],
  [/^Paste a command that starts with/, 'Hãy dán lệnh bắt đầu bằng "curl".'],
  [/^A quote in the cURL command/, 'Lệnh cURL có dấu nháy chưa đóng.'],
  [/^The cURL command has no address/, 'Lệnh cURL không có địa chỉ.'],
  [/^Enter an address that starts with/, 'Địa chỉ cần bắt đầu bằng https:// hoặc http://.'],
  [/^The address must not contain/, 'Địa chỉ không được chứa mật khẩu, phần sau dấu ? hoặc dấu #.'],
  [/^The path of the address/, 'Phần đường dẫn của địa chỉ có ký tự chưa hỗ trợ.'],
  [/^The name (\S+) was not found/, 'Không tìm thấy tên miền $1. Hãy kiểm tra lại địa chỉ.'],
  [/^This address is reserved/, 'Địa chỉ này thuộc vùng dành riêng, không được phép kiểm thử.'],
  [/^(\S+) is on the Internet\. Add it/, '$1 nằm trên Internet. Khi chủ API đã đồng ý, hãy nhờ người quản lý máy chủ thêm tên miền này vào N52_ALLOWED_HOSTS trong tệp .env rồi khởi động lại.'],
  [/^An API on the Internet must use/, 'API trên Internet phải dùng https://.'],
  [/^An application or version with this name/, 'Tên ứng dụng hoặc phiên bản này đã có.'],
  [/^Enter the token or password of every/, 'Hãy nhập token hoặc mật khẩu cho từng tài khoản thử.'],
  [/^Set N52_SECRET_KEY/, 'Máy chủ chưa có khóa mã hóa. Người quản lý máy chủ cần đặt N52_SECRET_KEY trong tệp .env ("npm start" tự tạo nếu thiếu).'],
  [/^The test accounts cannot be read/, 'Không giải mã được tài khoản thử vì khóa mã hóa đã đổi. Hãy nhập lại tài khoản thử.'],
  [/^Check the test accounts/, 'Thông tin tài khoản thử chưa đúng định dạng. Hãy kiểm tra lại các ô đã nhập.'],
  [/^The API did not answer/, 'API không phản hồi. Hãy kiểm tra địa chỉ và chắc chắn API đang chạy.'],
  [/^The certificate of the API is not trusted/, 'Chứng chỉ HTTPS của API chưa được tin cậy. Nếu dùng CA nội bộ, hãy khai báo NODE_EXTRA_CA_CERTS trong tệp .env.'],
  [/^The run reached the request limit/, 'Lần chạy đã dùng hết số yêu cầu được phép.'],
  [/^No check fits the scope of this run/, 'Không có phép thử nào nằm trong phạm vi đã duyệt. Hãy kiểm tra lại tài khoản thử.'],
  [/^The scope expired or was revoked/, 'Phạm vi đã hết hạn hoặc bị thu hồi.'],
  [/^This target version already has a run/, 'Phiên bản này đang có một lần chạy.'],
  [/^Another administrator must approve/, 'Bạn không thể tự duyệt yêu cầu của mình. Cần một quản trị viên khác.'],
  [/^Swagger 2\.0 is not supported/, 'Chưa hỗ trợ Swagger 2.0. Hãy chuyển tệp sang OpenAPI 3 trước.'],
  [/^The file is not an OpenAPI/, 'Tệp này không phải OpenAPI 3 hay Postman Collection.'],
  [/^The file does not describe any operation/, 'Tệp không mô tả thao tác nào.'],
  [/^Unsupported path: (.*)/, 'Đường dẫn chưa được hỗ trợ: $1'],
];

export function serverText(message: string, lang: LanguageContextValue['lang']) {
  const found = lang === 'vi' && known.find(([pattern]) => pattern.test(message));
  if (!found) return message;
  const match = found[0].exec(message)!;
  return found[1].replace('$1', match[1] ?? '');
}
