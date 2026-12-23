# BỘ TEST CASE AUTHENTICATION – OWASP crAPI

**Nhóm 15 – Học kỳ Doanh nghiệp VNPT**  
**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend  
**Thiết kế:** SCRUM-5 | **Thực thi:** SCRUM-6

## 1. Phạm vi và chuẩn bị

Chỉ kiểm thử crAPI local được cấp phép. Base URL: `http://localhost:8888`. Dùng tài khoản lab riêng và biến Postman cục bộ. Không commit mật khẩu, OTP, JWT hoặc API Key. Các kết quả bên dưới là kỳ vọng bảo mật, không phải kết quả thực tế.

## 2. Danh sách Test Case

| ID | Tên | Priority | Status |
|---|---|---|---|
| TC-AUTHN-01 | Đăng nhập bằng thông tin hợp lệ | High | NOT RUN |
| TC-AUTHN-02 | Đăng nhập bằng mật khẩu không hợp lệ | High | NOT RUN |
| TC-AUTHN-03 | Truy cập API khi không có JWT | High | NOT RUN |
| TC-AUTHN-04 | Xác thực JWT có chữ ký không hợp lệ | High | NOT RUN |
| TC-AUTHN-05 | Xác thực JWT đã hết hạn | High | NOT RUN |
| TC-AUTHN-06 | Kiểm tra giới hạn xác minh OTP thất bại | High | NOT RUN |
| TC-AUTHN-07 | Kiểm tra hiệu lực JWT sau khi Logout | High | NOT RUN |

## 3. Test Case chi tiết

### 3.1. TC-AUTHN-01 – Đăng nhập bằng thông tin hợp lệ

| STT | Trường thông tin | Nội dung |
|---|---|---|
| 1 | Test Case ID | TC-AUTHN-01 |
| 2 | Test Case Name | Đăng nhập bằng thông tin hợp lệ |
| 3 | OWASP Category | API2:2023 – Broken Authentication |
| 4 | Description | Xác nhận luồng đăng nhập chuẩn làm đối chứng. |
| 5 | Priority | High |
| 6 | Preconditions | Tài khoản lab đã đăng ký, không khóa, không yêu cầu MFA. |
| 7 | Endpoint | /identity/api/auth/login |
| 8 | HTTP Method | POST |
| 9 | Request Headers | Content-Type: application/json |
| 10 | Test Data | {"email":"{{test_email}}","password":"{{test_password}}"} |
| 11 | Test Steps | Gửi POST login; kiểm tra phản hồi; lưu JWT vào biến cục bộ; gọi verify và API phương tiện để xác nhận hiệu lực. |
| 12 | Expected Result | HTTP 200, JWT không rỗng và sử dụng được; không trả mật khẩu. |
| 13 | Actual Result | Chưa thực hiện |
| 14 | Status | NOT RUN |
| 15 | Severity | N/A |
| 16 | Evidence | Chưa có |
| 17 | Defect ID | N/A |
| 18 | Recommendation | N/A – cập nhật sau khi xác nhận lỗi |
| 19 | Automation | Có – kiểm tra status, body và request nối tiếp. |
| 20 | Tester | Thành viên SCRUM-6 |
| 21 | Test Date | Chưa thực hiện |
| 22 | Notes | Không ghi JWT đầy đủ vào evidence. |

### 3.2. TC-AUTHN-02 – Đăng nhập bằng mật khẩu không hợp lệ

| STT | Trường thông tin | Nội dung |
|---|---|---|
| 1 | Test Case ID | TC-AUTHN-02 |
| 2 | Test Case Name | Đăng nhập bằng mật khẩu không hợp lệ |
| 3 | OWASP Category | API2:2023 – Broken Authentication |
| 4 | Description | Kiểm tra từ chối thông tin xác thực sai. |
| 5 | Priority | High |
| 6 | Preconditions | Tài khoản lab tồn tại, không khóa, không yêu cầu MFA. |
| 7 | Endpoint | /identity/api/auth/login |
| 8 | HTTP Method | POST |
| 9 | Request Headers | Content-Type: application/json |
| 10 | Test Data | {"email":"{{test_email}}","password":"{{wrong_password}}"} |
| 11 | Test Steps | Xác nhận đăng nhập đúng ở TC01; gửi request với mật khẩu sai; kiểm tra status và body. |
| 12 | Expected Result | HTTP 401; không cấp JWT hay thiết lập phiên xác thực mới. |
| 13 | Actual Result | Chưa thực hiện |
| 14 | Status | NOT RUN |
| 15 | Severity | N/A |
| 16 | Evidence | Chưa có |
| 17 | Defect ID | N/A |
| 18 | Recommendation | N/A – cập nhật sau khi xác nhận lỗi |
| 19 | Automation | Có – assertion status và không có token. |
| 20 | Tester | Thành viên SCRUM-6 |
| 21 | Test Date | Chưa thực hiện |
| 22 | Notes | Không dùng danh sách mật khẩu hoặc thử hàng loạt. |

### 3.3. TC-AUTHN-03 – Truy cập API khi không có JWT

| STT | Trường thông tin | Nội dung |
|---|---|---|
| 1 | Test Case ID | TC-AUTHN-03 |
| 2 | Test Case Name | Truy cập API khi không có JWT |
| 3 | OWASP Category | API2:2023 – Broken Authentication |
| 4 | Description | Kiểm tra tài nguyên yêu cầu xác thực. |
| 5 | Priority | High |
| 6 | Preconditions | TC01 thành công; tài khoản có phương tiện thử nghiệm; API đối chứng trả 200. |
| 7 | Endpoint | /identity/api/v2/vehicle/vehicles |
| 8 | HTTP Method | GET |
| 9 | Request Headers | Không gửi Authorization, API Key hoặc Cookie xác thực |
| 10 | Test Data | Không có body |
| 11 | Test Steps | Gọi API với JWT hợp lệ làm đối chứng; tạo request riêng không có thông tin xác thực; gửi và so sánh phản hồi. |
| 12 | Expected Result | Từ chối truy cập (ưu tiên 401); không trả dữ liệu phương tiện riêng tư. |
| 13 | Actual Result | Chưa thực hiện |
| 14 | Status | NOT RUN |
| 15 | Severity | N/A |
| 16 | Evidence | Chưa có |
| 17 | Defect ID | N/A |
| 18 | Recommendation | N/A – cập nhật sau khi xác nhận lỗi |
| 19 | Automation | Có – kiểm tra status và dữ liệu phản hồi. |
| 20 | Tester | Thành viên SCRUM-6 |
| 21 | Test Date | Chưa thực hiện |
| 22 | Notes | Kiểm tra Postman không kế thừa Authorization từ collection. |

### 3.4. TC-AUTHN-04 – Xác thực JWT có chữ ký không hợp lệ

| STT | Trường thông tin | Nội dung |
|---|---|---|
| 1 | Test Case ID | TC-AUTHN-04 |
| 2 | Test Case Name | Xác thực JWT có chữ ký không hợp lệ |
| 3 | OWASP Category | API2:2023 – Broken Authentication |
| 4 | Description | Kiểm tra tính toàn vẹn JWT. |
| 5 | Priority | High |
| 6 | Preconditions | Có JWT hợp lệ và mẫu JWT chữ ký sai do nhóm chuẩn bị trong lab. |
| 7 | Endpoint | /identity/api/auth/verify; /identity/api/v2/vehicle/vehicles |
| 8 | HTTP Method | POST; GET |
| 9 | Request Headers | Verify: Content-Type: application/json; Vehicles: Authorization: Bearer {{invalid_token}} |
| 10 | Test Data | Verify body: {"token":"{{invalid_token}}"} |
| 11 | Test Steps | Kiểm tra JWT hợp lệ làm đối chứng; gửi mẫu JWT chữ ký sai đến verify; kiểm tra truy cập API phương tiện bằng cùng mẫu. |
| 12 | Expected Result | Verify trả 401; API phương tiện từ chối và không trả dữ liệu riêng tư. |
| 13 | Actual Result | Chưa thực hiện |
| 14 | Status | NOT RUN |
| 15 | Severity | N/A |
| 16 | Evidence | Chưa có |
| 17 | Defect ID | N/A |
| 18 | Recommendation | N/A – cập nhật sau khi xác nhận lỗi |
| 19 | Automation | Có – dùng fixture token và assertion. |
| 20 | Tester | Thành viên SCRUM-6 |
| 21 | Test Date | Chưa thực hiện |
| 22 | Notes | Mẫu không được chứa dữ liệu tài khoản thật; không đánh đồng lỗi cú pháp với lỗi chữ ký. |

### 3.5. TC-AUTHN-05 – Xác thực JWT đã hết hạn

| STT | Trường thông tin | Nội dung |
|---|---|---|
| 1 | Test Case ID | TC-AUTHN-05 |
| 2 | Test Case Name | Xác thực JWT đã hết hạn |
| 3 | OWASP Category | API2:2023 – Broken Authentication |
| 4 | Description | Kiểm tra Backend thực thi thời hạn exp. |
| 5 | Priority | High |
| 6 | Preconditions | JWT được ký hợp lệ trong lab, đã hết hạn; có JWT còn hạn đối chứng. |
| 7 | Endpoint | /identity/api/auth/verify; /identity/api/v2/vehicle/vehicles |
| 8 | HTTP Method | POST; GET |
| 9 | Request Headers | Verify: Content-Type: application/json; Vehicles: Authorization: Bearer {{expired_token}} |
| 10 | Test Data | Verify body: {"token":"{{expired_token}}"} |
| 11 | Test Steps | Xác nhận JWT còn hạn hoạt động; dùng JWT hết hạn đã chuẩn bị; gửi verify và request phương tiện; ghi nhận thời gian máy chủ và exp. |
| 12 | Expected Result | JWT hết hạn bị từ chối, ưu tiên 401; không trả dữ liệu riêng tư. |
| 13 | Actual Result | Chưa thực hiện |
| 14 | Status | NOT RUN |
| 15 | Severity | N/A |
| 16 | Evidence | Chưa có |
| 17 | Defect ID | N/A |
| 18 | Recommendation | N/A – cập nhật sau khi xác nhận lỗi |
| 19 | Automation | Một phần – tự động được khi có fixture hết hạn đáng tin cậy. |
| 20 | Tester | Thành viên SCRUM-6 |
| 21 | Test Date | Chưa thực hiện |
| 22 | Notes | Có thể dùng môi trường lab riêng với thời hạn ngắn; không sửa exp làm mất chữ ký rồi gọi đó là kiểm thử hết hạn. |

### 3.6. TC-AUTHN-06 – Kiểm tra giới hạn xác minh OTP thất bại

| STT | Trường thông tin | Nội dung |
|---|---|---|
| 1 | Test Case ID | TC-AUTHN-06 |
| 2 | Test Case Name | Kiểm tra giới hạn xác minh OTP thất bại |
| 3 | OWASP Category | API2:2023 – Broken Authentication |
| 4 | Description | So sánh kiểm soát số lần xác minh OTP giữa v2 và v3. |
| 5 | Priority | High |
| 6 | Preconditions | Hai lượt OTP độc lập trên tài khoản lab riêng; thống nhất giới hạn thử với nhóm. |
| 7 | Endpoint | /identity/api/auth/forget-password; /identity/api/auth/v2/check-otp; /identity/api/auth/v3/check-otp |
| 8 | HTTP Method | POST |
| 9 | Request Headers | Content-Type: application/json |
| 10 | Test Data | Forget: {"email":"{{test_email}}"}; OTP: {"email":"{{test_email}}","otp":"{{test_otp}}","password":"{{new_password}}"} |
| 11 | Test Steps | Yêu cầu OTP cho từng lượt độc lập; thực hiện số lần xác minh sai có giới hạn đã thống nhất; ghi nhận phản hồi và dấu hiệu khóa/vô hiệu hóa; đối chiếu hai phiên bản; kiểm tra trạng thái tài khoản và khôi phục nếu cần. |
| 12 | Expected Result | OTP sai không đổi mật khẩu; có kiểm soát số lần thất bại theo chính sách; v3 dự kiến vô hiệu hóa OTP sau 10 lần sai theo chú thích Controller. |
| 13 | Actual Result | Chưa thực hiện |
| 14 | Status | NOT RUN |
| 15 | Severity | N/A |
| 16 | Evidence | Chưa có |
| 17 | Defect ID | N/A |
| 18 | Recommendation | N/A – cập nhật sau khi xác nhận lỗi |
| 19 | Automation | Một phần – cần quản lý OTP và trạng thái tài khoản. |
| 20 | Tester | Thành viên SCRUM-6 |
| 21 | Test Date | Chưa thực hiện |
| 22 | Notes | Không dò tìm OTP đúng; không chạy vòng lặp không giới hạn; không dùng tài khoản chung. |

### 3.7. TC-AUTHN-07 – Kiểm tra hiệu lực JWT sau khi Logout

| STT | Trường thông tin | Nội dung |
|---|---|---|
| 1 | Test Case ID | TC-AUTHN-07 |
| 2 | Test Case Name | Kiểm tra hiệu lực JWT sau khi Logout |
| 3 | OWASP Category | API2:2023 – Broken Authentication |
| 4 | Description | Đánh giá quản lý phiên và chính sách thu hồi Token. |
| 5 | Priority | High |
| 6 | Preconditions | Có JWT còn hạn; xác định chính sách Logout mong đợi; API phương tiện hoạt động trước Logout. |
| 7 | Endpoint | Logout trên giao diện; /identity/api/v2/vehicle/vehicles; /identity/api/auth/verify |
| 8 | HTTP Method | GET; POST |
| 9 | Request Headers | Vehicles: Authorization: Bearer {{access_token}}; Verify: Content-Type: application/json |
| 10 | Test Data | Verify body: {"token":"{{access_token}}"} |
| 11 | Test Steps | Gọi API trước Logout làm đối chứng; đăng xuất trên giao diện; quan sát Network; kiểm tra trạng thái đăng nhập phía Client; kiểm tra JWT cũ trên API phương tiện và verify; ghi nhận kết quả. |
| 12 | Expected Result | Client kết thúc trạng thái đăng nhập; nếu chính sách yêu cầu thu hồi ngay, JWT cũ phải bị từ chối. Nếu chưa có chính sách, ghi NEED REVIEW cho hiệu lực JWT phía Backend. |
| 13 | Actual Result | Chưa thực hiện |
| 14 | Status | NOT RUN |
| 15 | Severity | N/A |
| 16 | Evidence | Chưa có |
| 17 | Defect ID | N/A |
| 18 | Recommendation | N/A – cập nhật sau khi xác nhận lỗi |
| 19 | Automation | Một phần – request tự động được, thao tác UI cần công cụ bổ sung. |
| 20 | Tester | Thành viên SCRUM-6 |
| 21 | Test Date | Chưa thực hiện |
| 22 | Notes | Không giả định có endpoint Logout riêng; JWT còn hạn sau Logout không tự động là lỗ hổng nếu chưa xác định chính sách. |

## 4. Quy định bàn giao

SCRUM-6 điền Actual Result, Status, Severity, Evidence, Defect ID, Recommendation, Tester và Test Date sau khi thực thi. PASS khi đạt kỳ vọng; FAIL khi không đạt; BLOCKED khi thiếu điều kiện; NEED REVIEW khi chưa đủ căn cứ. FAIL không tự động là lỗ hổng. Lưu evidence theo mã TC, che dữ liệu nhạy cảm.

## 5. Căn cứ và giới hạn

- Mẫu `Test-Case-Template.md`: 22 trường.
- Mã nguồn trong `crAPI.zip`: AuthController, UserController, VehicleController, WebSecurityConfig, ForgetPassword, OtpForm, JwtTokenForm; frontend userActions.ts.
- WebSecurityConfig cho phép Dashboard qua permitAll, vì vậy chọn vehicle/vehicles làm tài nguyên đối chứng.
- Chưa chạy API; chưa xác nhận chính sách thu hồi JWT, hành vi OTP thực tế hoặc sự tương đồng giữa source và Docker image đang chạy.
- Mức ưu tiên và lựa chọn bảy trường hợp là đề xuất của người thiết kế.
