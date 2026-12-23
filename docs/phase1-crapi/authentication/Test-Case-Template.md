# MẪU TEST CASE KIỂM THỬ BẢO MẬT API

**Nhóm 15 – Học kỳ Doanh nghiệp VNPT**  
**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend  
**Phạm vi:** Authentication, Authorization (BFLA), BOLA trên môi trường OWASP crAPI được cấp phép.

## 1. Mục đích

Thống nhất cách thiết kế, thực thi, ghi nhận bằng chứng và đánh giá khả năng tự động hóa Test Case giữa các thành viên.

## 2. Quy định đặt mã

| Nhóm kiểm thử | OWASP API Security Top 10 2023 | Mã mẫu |
|---|---|---|
| Authentication | API2 – Broken Authentication | TC-AUTHN-01 |
| Authorization | API5 – Broken Function Level Authorization | TC-AUTHZ-01 |
| BOLA | API1 – Broken Object Level Authorization | TC-BOLA-01 |

## 3. Mẫu Test Case trống

Sao chép bảng dưới đây cho mỗi trường hợp kiểm thử.

| STT | Trường thông tin | Nội dung |
|---|---|---|
| 1 | Test Case ID | TC-XXX-01 |
| 2 | Test Case Name | [Tên trường hợp kiểm thử] |
| 3 | OWASP Category | [Nhóm lỗ hổng] |
| 4 | Description | [Mục đích kiểm thử] |
| 5 | Priority | High / Medium / Low |
| 6 | Preconditions | [Môi trường, tài khoản, dữ liệu cần chuẩn bị] |
| 7 | Endpoint | [Đường dẫn API] |
| 8 | HTTP Method | GET / POST / PUT / PATCH / DELETE / Khác |
| 9 | Request Headers | [Header cần thiết] |
| 10 | Test Data | [Path, query, body và biến môi trường] |
| 11 | Test Steps | [Các bước thực hiện theo thứ tự] |
| 12 | Expected Result | [Status Code, Response và trạng thái dữ liệu mong đợi] |
| 13 | Actual Result | Chưa thực hiện |
| 14 | Status | NOT RUN |
| 15 | Severity | N/A |
| 16 | Evidence | [Đường dẫn bằng chứng đã che thông tin nhạy cảm] |
| 17 | Defect ID | N/A |
| 18 | Recommendation | N/A |
| 19 | Automation | [Có / Một phần / Không; giải thích] |
| 20 | Tester | [Người thực hiện] |
| 21 | Test Date | [YYYY-MM-DD] |
| 22 | Notes | [Ghi chú, phiên bản hệ thống, dữ liệu cần khôi phục] |

### Request mẫu

```http
<METHOD> <ENDPOINT>
Content-Type: application/json
Authorization: Bearer {{access_token}}
```

```json
{
  "field": "{{test_value}}"
}
```

Điều chỉnh Header và Body theo từng API; không mặc định mọi API đều yêu cầu JWT hoặc JSON.

## 4. Ví dụ Test Case

| Trường thông tin | Nội dung |
|---|---|
| Test Case ID | TC-AUTHN-01 |
| Test Case Name | Kiểm tra đăng nhập bằng thông tin hợp lệ |
| OWASP Category | API2:2023 – Broken Authentication |
| Description | Kiểm tra luồng xác thực hợp lệ làm cơ sở đối chứng cho các kiểm thử bảo mật |
| Priority | High |
| Preconditions | crAPI đang chạy; tài khoản kiểm thử đã đăng ký, không bị khóa và không yêu cầu MFA |
| Endpoint | /identity/api/auth/login |
| HTTP Method | POST |
| Request Headers | Content-Type: application/json |
| Test Data | Email và mật khẩu hợp lệ của tài khoản kiểm thử |
| Test Steps | Xem bên dưới |
| Expected Result | HTTP 200; nhận JWT hợp lệ; Response không chứa mật khẩu |
| Actual Result | Chưa thực hiện |
| Status | NOT RUN |
| Severity | N/A |
| Evidence | Chưa có |
| Defect ID | N/A |
| Recommendation | N/A |
| Automation | Có thể tự động hóa bằng Postman/Newman hoặc Jest + Axios; cần kiểm tra cả hiệu lực JWT |
| Tester | Thành viên SCRUM-6 |
| Test Date | Chưa thực hiện |
| Notes | Chỉ sử dụng tài khoản kiểm thử |

**Request:** `POST {{base_url}}/identity/api/auth/login`

```json
{
  "email": "{{test_email}}",
  "password": "{{test_password}}"
}
```

**Test Steps:**

1. Mở Postman và chọn môi trường kiểm thử crAPI.
2. Tạo Request POST với Endpoint trên.
3. Thiết lập Header và Request Body.
4. Gửi Request.
5. Kiểm tra Status Code, Response Body và hiệu lực JWT bằng API phù hợp đã xác nhận.
6. Ghi nhận kết quả và lưu bằng chứng đã che thông tin nhạy cảm.

## 5. Quy định trạng thái

| Status | Ý nghĩa |
|---|---|
| PASS | Kết quả thực tế đáp ứng kết quả mong đợi |
| FAIL | Kết quả thực tế không đáp ứng kết quả mong đợi |
| BLOCKED | Không thể thực thi do trở ngại |
| NOT RUN | Chưa thực hiện |
| NEED REVIEW | Cần phân tích thêm trước khi kết luận |

FAIL không đồng nghĩa với lỗ hổng đã được xác nhận. Cần phân tích nguyên nhân, tái hiện và đánh giá ảnh hưởng.

## 6. Mức độ nghiêm trọng

| Severity | Ý nghĩa |
|---|---|
| Critical | Ảnh hưởng đặc biệt nghiêm trọng |
| High | Ảnh hưởng bảo mật lớn |
| Medium | Ảnh hưởng bảo mật trung bình |
| Low | Ảnh hưởng bảo mật thấp |
| Informational | Thông tin hoặc khuyến nghị |
| N/A | Không áp dụng |

Priority là mức độ ưu tiên kiểm thử; Severity là mức độ nghiêm trọng của phát hiện. Cần giải thích căn cứ đánh giá Severity dựa trên khả năng xảy ra và tác động thực tế.

## 7. Phân chia trách nhiệm

| Nội dung | Thành viên nghiên cứu | Thành viên thực hành |
|---|---|---|
| Trường 1–12: thiết kế và kết quả mong đợi | Chịu trách nhiệm | Đối chiếu |
| Trường 13–18: kết quả, lỗi, bằng chứng và khắc phục | Hỗ trợ phân tích | Chịu trách nhiệm |
| Trường 19: khả năng tự động hóa | Đề xuất | Đánh giá thực tế |
| Trường 20–21: người và ngày kiểm thử | | Chịu trách nhiệm |
| Trường 22: ghi chú | Cập nhật | Cập nhật |

| Nhóm | Thiết kế | Thực hành |
|---|---|---|
| Authentication | SCRUM-5 | SCRUM-6 |
| Authorization | SCRUM-7 | SCRUM-8 |
| BOLA | SCRUM-9 | SCRUM-10 |

## 8. Quy trình thực hiện

1. Thành viên nghiên cứu thiết kế Test Case.
2. Leader review Endpoint, dữ liệu, điều kiện và kết quả mong đợi.
3. Thành viên thực hành thực thi trên crAPI.
4. Ghi Actual Result, Status và bằng chứng.
5. Phân tích kết quả; tạo lỗi trên Jira nếu xác nhận có lỗi.
6. Đánh giá khả năng tự động hóa.
7. Tổng hợp tài liệu trên GitHub.

## 9. Quy định lưu trữ và bàn giao

- Mỗi Test Case phải có mã duy nhất, không thay đổi mã tùy tiện.
- Không điền kết quả thực tế khi chưa thực thi.
- Không đưa mật khẩu, JWT đầy đủ, OTP, API Key hoặc dữ liệu cá nhân lên GitHub/Jira.
- Chỉ kiểm thử môi trường được cấp phép; tránh thay đổi dữ liệu dùng chung ngoài kế hoạch.
- Lưu bằng chứng theo mã Test Case, ví dụ `evidence/TC-AUTHN-01/`.
- Mẫu này là tiêu chuẩn nội bộ đề xuất của nhóm, cần được Leader và các thành viên thống nhất trước khi áp dụng.
