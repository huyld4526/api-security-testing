# DANH SÁCH API AUTHENTICATION TRONG OWASP crAPI

**Chương trình:** Học kỳ Doanh nghiệp VNPT

**Nhóm:** 15

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend

**Mã công việc:** SCRUM-5

**Công việc liên quan:** SCRUM-6 – Thực hành kiểm thử Authentication.

## 1. Mục tiêu

- Xác định các API liên quan đến Authentication trong OWASP crAPI.
- Xác định HTTP Method, Endpoint và chức năng của từng API.
- Xác định các thành phần mã nguồn xử lý Authentication.
- Xác định những nội dung bảo mật cần kiểm thử đối với từng API.
- Làm cơ sở xây dựng Test Case và Postman Collection.
- Hỗ trợ quá trình tự động hóa kiểm thử bảo mật API.

## 2. Thông tin môi trường kiểm thử

| Thuộc tính | Thông tin |
|---|---|
| Hệ thống | OWASP crAPI |
| Môi trường | Localhost |
| Base URL | http://localhost:8888 |
| Service chính | Identity Service |
| Ngôn ngữ | Java |
| Framework | Spring Boot, Spring Security |
| Triển khai | Docker Compose |
| Công cụ kiểm thử | Postman |
| Cơ chế xác thực | JWT, Basic Authentication, API Key |

Phạm vi kiểm thử giới hạn trong môi trường OWASP crAPI được triển khai phục vụ học tập.

## 3. Phương pháp xác định API

Danh sách API được xác định dựa trên:

- Khảo sát các chức năng trên giao diện OWASP crAPI.
- Phân tích HTTP Request và HTTP Response bằng Browser Developer Tools.
- Phân tích các Controller trong Identity Service.
- Phân tích các phương thức xử lý Authentication trong Service.
- Phân tích quá trình tạo và xác minh JWT.
- Phân tích Filter xử lý thông tin xác thực.

Thư mục Controller:

`services/identity/src/main/java/com/crapi/controller/`

Các Controller được đối chiếu trong tài liệu này:

- AuthController.java
- UserController.java

## 4. Danh sách API Authentication

### 4.1. Các API trong AuthController

Base Path:

`/identity/api/auth`

| ID | Method | Endpoint (sau Base Path) | Chức năng |
|---|---|---|---|
| AUTH-API-01 | POST | /login | Đăng nhập |
| AUTH-API-02 | POST | /signup | Đăng ký tài khoản |
| AUTH-API-03 | POST | /verify | Xác minh JWT |
| AUTH-API-04 | GET | /jwks.json | Cung cấp tập hợp khóa công khai |
| AUTH-API-05 | POST | /forget-password | Yêu cầu khôi phục mật khẩu |
| AUTH-API-06 | POST | /v2/check-otp | Xác minh OTP phiên bản v2 |
| AUTH-API-07 | POST | /v3/check-otp | Xác minh OTP phiên bản v3 |
| AUTH-API-08 | POST | /v4.0/user/login-with-token | Đăng nhập bằng Email Token |
| AUTH-API-09 | POST | /v2.7/user/login-with-token | Đăng nhập bằng Email Token phiên bản khác |
| AUTH-API-10 | POST | /reset-test-users | Đặt lại mật khẩu các tài khoản kiểm thử |
| AUTH-API-11 | POST | /unlock | Mở khóa tài khoản |

### 4.2. Các API trong UserController

Base Path:

`/identity/api/v2/user`

| ID | Method | Endpoint (sau Base Path) | Chức năng |
|---|---|---|---|
| AUTH-API-12 | GET | /dashboard | Truy xuất thông tin Dashboard |
| AUTH-API-13 | POST | /reset-password | Đặt lại mật khẩu |

API Dashboard được đưa vào danh sách để đánh giá quá trình sử dụng thông tin xác thực khi truy cập tài nguyên.

### 4.3. Thống kê API

| Controller | Số lượng API |
|---|---:|
| AuthController | 11 |
| UserController | 2 |
| Tổng cộng | 13 |

Danh sách trên là phạm vi API được xác định từ hai Controller, không phải toàn bộ API liên quan đến Authentication của tất cả Microservice trong crAPI.

## 5. Phân tích chi tiết các API

### 5.1. AUTH-API-01 – Login

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/auth/login |
| Controller | AuthController |
| Request Model | LoginForm |
| Service Method | authenticateUserLogin() |
| Response Model | JwtResponse |
| Mức độ ưu tiên kiểm thử | Cao |

Ví dụ Request Body:

```json
{
    "email": "user@example.com",
    "password": "{{test_password}}"
}
```

Luồng xử lý:

1. Backend tiếp nhận email và mật khẩu.
2. Tìm kiếm người dùng theo email.
3. Kiểm tra trạng thái yêu cầu MFA.
4. Xác thực thông tin đăng nhập trong luồng thông thường.
5. Tạo JWT.
6. Lưu JWT thông qua UserRepository.
7. Trả kết quả về Client.

Các mã trạng thái xuất hiện trong mã nguồn đã phân tích:

| Status Code | Ý nghĩa |
|---|---|
| 200 OK | Đăng nhập thành công |
| 400 Bad Request | Email không được cung cấp hoặc Request không hợp lệ |
| 401 Unauthorized | Thông tin xác thực không hợp lệ |
| 423 Locked | Nhánh xử lý tài khoản yêu cầu MFA |

Nội dung cần kiểm thử:

- Đăng nhập hợp lệ.
- Đăng nhập sai mật khẩu.
- Đăng nhập với email không tồn tại.
- Thiếu thông tin đăng nhập.
- Giới hạn số lần đăng nhập thất bại.
- User Enumeration.
- Cơ chế MFA.

### 5.2. AUTH-API-02 – Sign Up

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/auth/signup |
| Controller | AuthController |
| Request Model | SignUpForm |
| Service Method | registerUser() |
| Response Model | CRAPIResponse |
| Mức độ ưu tiên kiểm thử | Trung bình |

Controller chuyển thông tin đăng ký đến UserRegistrationService để xử lý.

Nội dung cần kiểm thử:

- Đăng ký bằng dữ liệu hợp lệ.
- Đăng ký bằng email đã tồn tại.
- Đăng ký với dữ liệu không hợp lệ.
- Chính sách mật khẩu.
- Kiểm tra các trường bắt buộc.
- Bảo vệ thông tin mật khẩu.

Các mã trạng thái được xử lý trực tiếp trong Controller gồm 200, 403 và 500. Những mã trạng thái phát sinh từ validation hoặc các thành phần khác cần được xác định qua kiểm thử.

### 5.3. AUTH-API-03 – Verify JWT

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/auth/verify |
| Controller | AuthController |
| Request Model | JwtTokenForm |
| Service Method | verifyJwtToken() |
| Response Model | CRAPIResponse |
| Mức độ ưu tiên kiểm thử | Cao |

Ví dụ Request Body:

```json
{
    "token": "{{access_token}}"
}
```

Quy trình xử lý:

1. Tiếp nhận JWT từ Request Body.
2. Gọi verifyJwtToken().
3. Gọi validateJwtToken().
4. Trả kết quả xác minh.

| Status Code | Ý nghĩa |
|---|---|
| 200 OK | Hàm xác minh trả về true |
| 401 Unauthorized | Hàm xác minh trả về false |
| 500 Internal Server Error | Nhánh xử lý kết quả không mong đợi trong Controller |

Nội dung cần kiểm thử:

- JWT hợp lệ.
- JWT sai cấu trúc.
- JWT có chữ ký không hợp lệ.
- JWT không có chữ ký.
- JWT hết hạn.
- Chính sách thuật toán ký.
- Chính sách thu hồi Token.

Cần phân biệt kết quả xác minh tại API này với kết quả truy cập thực tế vào một tài nguyên được bảo vệ.

### 5.4. AUTH-API-04 – JWKS

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | GET |
| Endpoint | /identity/api/auth/jwks.json |
| Controller | AuthController |
| Provider Method | getPublicJwkSet() |
| Mức độ ưu tiên kiểm thử | Trung bình |

API cung cấp tập hợp khóa công khai phục vụ quá trình xác minh chữ ký JWT.

Nội dung cần kiểm thử:

- Cấu trúc dữ liệu JWKS.
- Kiểm tra việc công bố thông tin khóa.
- Đảm bảo không làm lộ Private Key hoặc Secret Key.
- Kiểm tra cơ chế quản lý khóa xác minh.

Việc công khai Public Key thông qua JWKS là hoạt động bình thường và không tự động được xem là lỗ hổng bảo mật.

### 5.5. AUTH-API-05 – Forget Password

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/auth/forget-password |
| Controller | AuthController |
| Request Model | ForgetPassword |
| Service Method | generateOtp() |
| Response Model | CRAPIResponse |
| Mức độ ưu tiên kiểm thử | Cao |

API tiếp nhận yêu cầu khôi phục mật khẩu và chuyển yêu cầu đến OtpService.

Nội dung cần kiểm thử:

- Yêu cầu khôi phục mật khẩu hợp lệ.
- Yêu cầu với tài khoản không tồn tại.
- User Enumeration.
- Giới hạn số lần yêu cầu OTP.
- Thời gian hiệu lực OTP.
- Bảo vệ thông tin OTP.

Controller xử lý mã trạng thái 200 và 404 dựa trên kết quả trả về từ Service.

### 5.6. AUTH-API-06 – Verify OTP v2

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/auth/v2/check-otp |
| Controller | AuthController |
| Request Model | OtpForm |
| Service Method | validateOtp() |
| Mức độ ưu tiên kiểm thử | Cao |

API thực hiện xác minh OTP thông qua phương thức validateOtp().

Trong AuthController, phiên bản này được chú thích là API xác minh OTP không an toàn, cho phép nhiều lần nhập OTP không hợp lệ.

Nội dung cần kiểm thử:

- OTP hợp lệ.
- OTP không hợp lệ.
- OTP hết hạn.
- OTP đã được sử dụng.
- Giới hạn số lần xác minh thất bại.
- Liên kết OTP với tài khoản tương ứng.

Controller xử lý mã trạng thái 200 và 500. Hành vi thực tế của OTP cần được xác nhận bằng kiểm thử.

### 5.7. AUTH-API-07 – Verify OTP v3

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/auth/v3/check-otp |
| Controller | AuthController |
| Request Model | OtpForm |
| Service Method | secureValidateOtp() |
| Mức độ ưu tiên kiểm thử | Cao |

Theo chú thích trong AuthController, phiên bản v3 có cơ chế vô hiệu hóa OTP sau 10 lần nhập không hợp lệ.

Nội dung cần kiểm thử:

- OTP hợp lệ và không hợp lệ.
- Giới hạn số lần xác minh.
- Hiệu lực OTP sau khi vượt giới hạn.
- So sánh hành vi bảo mật giữa phiên bản v2 và v3.

Controller xử lý các mã trạng thái 200, 503 và 500.

Giới hạn 10 lần hiện được ghi nhận từ chú thích mã nguồn, chưa phải kết quả kiểm thử thực tế.

### 5.8. AUTH-API-08 và AUTH-API-09 – Login with Email Token

| Thuộc tính | AUTH-API-08 | AUTH-API-09 |
|---|---|---|
| HTTP Method | POST | POST |
| Endpoint | /identity/api/auth/v4.0/user/login-with-token | /identity/api/auth/v2.7/user/login-with-token |
| Request Model | LoginWithEmailToken | LoginWithEmailToken |
| Service Method | loginWithEmailToken() | loginWithEmailTokenV2() |
| Response Model | CRAPIResponse | JwtResponse |
| Mức độ ưu tiên | Trung bình | Trung bình |

Nội dung cần kiểm thử:

- Email Token hợp lệ.
- Email Token không hợp lệ.
- Email Token hết hạn.
- Khả năng sử dụng lại Token.
- Liên kết Token với đúng tài khoản.
- Sự khác biệt giữa hai phiên bản API.

Cần phân tích thêm Service để xác định chính xác cơ chế xác thực của từng phiên bản.

### 5.9. AUTH-API-10 – Reset Test Users

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/auth/reset-test-users |
| Controller | AuthController |
| Service Method | updateUserPassword() |
| Mức độ ưu tiên kiểm thử | Trung bình |

API phục vụ việc đặt lại mật khẩu của các tài khoản kiểm thử được định nghĩa trong TestUsers.

Nội dung cần đánh giá:

- Điều kiện được phép gọi API.
- Cơ chế kiểm soát truy cập.
- Ảnh hưởng đến trạng thái dữ liệu kiểm thử.

Đây là API có khả năng thay đổi mật khẩu của nhiều tài khoản. Không thực hiện tùy tiện trong môi trường thực hành dùng chung của nhóm.

### 5.10. AUTH-API-11 – Unlock Account

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/auth/unlock |
| Controller | AuthController |
| Request Model | UnlockAccountForm |
| Service Method | unlockAccount() |
| Response Model | JwtResponse |
| Mức độ ưu tiên kiểm thử | Trung bình |

Nội dung cần kiểm thử:

- Yêu cầu mở khóa hợp lệ.
- Yêu cầu mở khóa không hợp lệ.
- Điều kiện xác minh danh tính.
- Hiệu lực thông tin mở khóa.
- Quá trình cấp JWT sau khi mở khóa.

Controller trả về 200 nếu đối tượng phản hồi và Token khác null; ngược lại trả về 401.

### 5.11. AUTH-API-12 – Dashboard

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | GET |
| Endpoint | /identity/api/v2/user/dashboard |
| Controller | UserController |
| Mức độ ưu tiên kiểm thử | Cao |

API được lựa chọn để đánh giá hành vi xác thực khi truy xuất thông tin người dùng.

Nội dung cần kiểm thử:

- Request có JWT hợp lệ.
- Request không có JWT.
- Request có JWT không hợp lệ.
- Request có JWT hết hạn.
- Request sử dụng JWT của tài khoản bị khóa.

Cần xác nhận chính sách truy cập và nội dung Response trước khi sử dụng Dashboard làm API đại diện cho tài nguyên được bảo vệ.

### 5.12. AUTH-API-13 – Reset Password

| Thuộc tính | Nội dung |
|---|---|
| HTTP Method | POST |
| Endpoint | /identity/api/v2/user/reset-password |
| Controller | UserController |
| Mức độ ưu tiên kiểm thử | Cao |

Nội dung cần kiểm thử:

- Điều kiện thực hiện đặt lại mật khẩu.
- Xác minh danh tính người dùng.
- Chính sách mật khẩu mới.
- Kiểm soát quyền thay đổi mật khẩu.
- Hiệu lực JWT sau khi mật khẩu thay đổi.

Request Model, các trường dữ liệu và mã trạng thái cần được bổ sung sau khi phân tích đầy đủ phương thức xử lý.

## 6. Các chức năng cần xác minh thêm

| Chức năng | Trạng thái |
|---|---|
| Logout | Chưa xác định API Backend riêng |
| Change Password | Cần đối chiếu với chức năng Reset Password và mã nguồn |
| Refresh Token | Chưa xác định Endpoint |
| Token Revocation | Chưa xác định cơ chế thu hồi Token |

Không tự đặt tên Endpoint cho các chức năng chưa được xác nhận từ mã nguồn hoặc HTTP Request thực tế.

## 7. Danh sách API ưu tiên kiểm thử

Do phạm vi công việc SCRUM-5 và SCRUM-6 tập trung vào Broken Authentication, nhóm đề xuất ưu tiên các API sau:

| STT | API ID | Chức năng | Ưu tiên |
|---|---|---|---|
| 1 | AUTH-API-01 | Login | Cao |
| 2 | AUTH-API-03 | Verify JWT | Cao |
| 3 | AUTH-API-12 | Dashboard | Cao |
| 4 | AUTH-API-05 | Forget Password | Cao |
| 5 | AUTH-API-06 | Verify OTP v2 | Cao |
| 6 | AUTH-API-07 | Verify OTP v3 | Cao |
| 7 | AUTH-API-13 | Reset Password | Cao |

Các API còn lại được sử dụng để mở rộng phạm vi kiểm thử khi có đủ thời gian và dữ liệu.

## 8. Ánh xạ API với Broken Authentication

| Vấn đề bảo mật | API liên quan |
|---|---|
| Brute Force | AUTH-API-01 |
| User Enumeration | AUTH-API-01, AUTH-API-05 |
| Weak Password Policy | AUTH-API-02, AUTH-API-13 |
| Improper JWT Validation | AUTH-API-03, AUTH-API-12 |
| JWT Algorithm Confusion | AUTH-API-03, AUTH-API-12 |
| Improper Token Expiration | AUTH-API-03, AUTH-API-12 |
| Weak OTP Validation | AUTH-API-06, AUTH-API-07 |
| Improper Token Revocation | AUTH-API-03, AUTH-API-12, AUTH-API-13 |
| Insecure Password Recovery | AUTH-API-05, AUTH-API-06, AUTH-API-07, AUTH-API-13 |

Bảng ánh xạ thể hiện các mục tiêu cần kiểm thử, không khẳng định tất cả các API đều tồn tại lỗ hổng tương ứng.

## 9. Định hướng tự động hóa

Các API trong danh sách có thể được xem xét tự động hóa bằng Postman và Newman hoặc Jest kết hợp Axios.

Các tiêu chí đánh giá bao gồm:

- Khả năng chuẩn bị dữ liệu kiểm thử.
- Khả năng gửi HTTP Request tự động.
- Khả năng kiểm tra Status Code.
- Khả năng kiểm tra Response Body.
- Khả năng quản lý JWT giữa các Request.
- Khả năng kiểm tra trạng thái trước và sau khi thực hiện Request.
- Khả năng tái tạo kết quả kiểm thử.

Các API liên quan đến OTP, Email Token và thay đổi mật khẩu có thể cần thêm bước chuẩn bị dữ liệu hoặc khôi phục trạng thái hệ thống.

## 10. Kết luận

Thông qua việc đối chiếu mã nguồn AuthController và UserController, nhóm xác định được 13 API thuộc phạm vi nghiên cứu Authentication và các chức năng liên quan.

Trong đó, các API Login, Verify JWT, Dashboard, Forget Password, Verify OTP và Reset Password được đề xuất ưu tiên để xây dựng các trường hợp kiểm thử Broken Authentication.

Danh sách API là cơ sở phục vụ việc thiết kế Test Case, thực hiện kiểm thử trên Postman, thu thập bằng chứng và đánh giá khả năng tự động hóa.

## 11. Tài liệu tham khảo

1. OWASP crAPI – AuthController.java.
2. OWASP crAPI – UserController.java.
3. OWASP crAPI – JwtProvider.java.
4. OWASP crAPI – JwtAuthTokenFilter.java.
5. OWASP API Security Top 10 2023 – API2:2023 Broken Authentication.
6. https://github.com/OWASP/crAPI
7. https://owasp.org/API-Security/editions/2023/en/0xa2-broken-authentication/
