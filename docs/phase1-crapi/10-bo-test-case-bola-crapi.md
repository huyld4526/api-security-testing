# BỘ TEST CASE KIỂM THỬ BẢO MẬT BOLA TRÊN OWASP crAPI

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend
**Task Jira:** SCRUM-9 – Nghiên cứu và thiết kế Test Case BOLA
**Người thiết kế:** [Nguyễn Trường An]
**Môi trường kiểm thử:** OWASP crAPI (Docker local tại http://localhost:8888)
**Tham chiếu chuẩn:** OWASP API Security Top 10 (2023) – API1:2023 Broken Object Level Authorization
**Thực thi:** SCRUM-10 – Thực hành kiểm thử BOLA (báo cáo `Báo_cáo_kiểm_thử_BOLA__crAPI__SCRUM-10`, đính kèm Jira ngày 12/12/2026)
**Tài liệu liên quan:** `02-danh-sach-api-phan-quyen-crapi.md`, `03-bo-test-case-authorization-crapi.md`, `09-nghien-cuu-bola-crapi.md`

> **Phạm vi:** Chỉ kiểm thử trên lab Docker crAPI cục bộ do nhóm triển khai. Tuyệt đối không quét endpoint công khai hay hệ thống thật của VNPT.

> **Ghi chú phiên bản:** SCRUM-10 đã thực thi trước khi SCRUM-9 hoàn tất. Tài liệu này được đồng bộ theo **mã và phạm vi 7 test case của SCRUM-10**, bổ sung đầy đủ điều kiện tiên quyết, dữ liệu, các bước và kết quả mong đợi theo khuôn mẫu tài liệu 03. Mục "Hành vi thực tế" lấy từ báo cáo SCRUM-10.

---

## Quy ước đánh giá

- **Kết quả mong đợi (Chuẩn bảo mật):** hành vi mà một API an toàn phải thực thi, ví dụ trả về 403 Forbidden hoặc 404 Not Found và không làm lộ hay thay đổi dữ liệu của người khác.
- **Hành vi thực tế trên crAPI:** kết quả SCRUM-10 ghi nhận khi chạy.

| Kết quả | Điều kiện |
|---|---|
| PASS | Server từ chối, không trả về và không thay đổi dữ liệu của tài khoản khác. |
| FAIL (Confirmed Vulnerability) | Server trả về hoặc thay đổi được dữ liệu của tài khoản khác. |
| NEED REVIEW | Phản hồi bất thường, hoặc phát hiện không thuộc nhóm BOLA nhưng cần ghi nhận. |

---

## Tài khoản và biến Postman

Dùng tên biến theo Postman Environment của SCRUM-10.

| Biến | Ý nghĩa |
|---|---|
| `{{baseUrl}}` | `http://localhost:8888` |
| `{{user_a_email}}`, `{{user_b_email}}` | Email tài khoản test. Trong tài liệu dùng `user_a@example.com`, `user_b@example.com`. |
| `{{token_a}}`, `{{token_b}}` | JWT của User A và User B, lấy qua `POST /identity/api/auth/login` |
| `{{vehicle_uuid_a}}`, `{{vehicle_uuid_b}}` | UUID xe của từng người, lấy từ `GET /identity/api/v2/vehicle/vehicles` |
| `{{vin_a}}`, `{{vin_b}}` | VIN xe của từng người |
| `{{report_id_a}}`, `{{report_id_b}}` | Mechanic report của từng người |
| `{{order_id_a}}` | Đơn hàng của User A, lấy từ `GET /workshop/api/shop/orders/all` |
| `{{video_id_a}}` | Video của User A |

Các biến này khác quy ước của tài liệu 03 (`{{base_url}}`, `{{jwt_token}}`, `{{user_b_jwt_token}}`). Cần leader thống nhất một bộ tên biến khi gộp collection.

Không commit token, mật khẩu hay email thật lên Git.

---

## Tổng quan 7 Test Case

| Mã TC | Tên Test Case | Endpoint trọng tâm | Phân loại OWASP | Mức độ | Kết quả SCRUM-10 |
|---|---|---|---|---|---|
| TC-BOLA-01 | Xem mechanic report của người dùng khác | `GET /workshop/api/mechanic/mechanic_report?report_id={id}` | API1:2023 – BOLA (Challenge 2) | High | FAIL |
| TC-BOLA-02 | Xem vị trí GPS và thông tin cá nhân của xe người khác | `GET /identity/api/v2/vehicle/{uuid}/location` | API1:2023 – BOLA (Challenge 1) | Critical | FAIL |
| TC-BOLA-03 | Gửi Contact Mechanic bằng VIN xe của người khác | `POST /workshop/api/merchant/contact_mechanic` | API1:2023 – BOLA (thao tác ghi) | High | FAIL |
| TC-BOLA-04 | Xem chi tiết đơn hàng của người dùng khác | `GET /workshop/api/shop/orders/{order_id}` | API1:2023 – BOLA | High | FAIL |
| TC-BOLA-05 | Kiểm tra rò rỉ dữ liệu qua bài viết Community | `GET /community/api/v2/community/posts/recent` | API3:2023 – Excessive Data Exposure (hỗ trợ BOLA) | Medium | NEED REVIEW |
| TC-BOLA-06 | Xem video của người dùng khác (đối chứng) | `GET /identity/api/v2/user/videos/{id}` | API1:2023 – BOLA | Medium | PASS |
| TC-BOLA-07 | Đổi email bằng email của người dùng khác | `POST /identity/api/v2/user/change-email` | API1:2023 – BOLA, nguy cơ chiếm tài khoản | Critical | FAIL |

**Tổng kết SCRUM-10:** 5 FAIL, 1 NEED REVIEW, 1 PASS.

---

## Quan hệ với SCRUM-7/8

| Test case BOLA | Liên quan | Ghi chú |
|---|---|---|
| TC-BOLA-01 | TC-AUTHZ-07B (SCRUM-8) | Cùng endpoint, SCRUM-10 thực thi lại với dữ liệu riêng. Hai kết quả nhất quán (FAIL). |
| TC-BOLA-04 | TC-AUTHZ-06A2 (SCRUM-8) | Cùng endpoint nhưng hai lỗi khác nhau: 06A2 là truy cập không cần token (API2), TC-BOLA-04 là có token nhưng xem đơn người khác (API1). Phải sửa cả hai. |
| TC-BOLA-06 | TC-AUTHZ-01, 02 (SCRUM-8) | Endpoint video người dùng có kiểm tra quyền sở hữu, khác với endpoint admin bị BFLA. Dùng để phân biệt BOLA và BFLA. |

---

## Chi tiết từng Test Case

### TC-BOLA-01: Xem mechanic report của người dùng khác

**Mục tiêu:** Kiểm tra Workshop Service có đối chiếu chủ xe của report với người gọi API hay không.
**Tham chiếu:** OWASP API1:2023 – BOLA (crAPI Challenge 2).
**Mức độ ưu tiên:** High.

**Điều kiện tiên quyết:**
- User A và User B đã đăng nhập, có `{{token_a}}` và `{{token_b}}`.
- Mỗi người đã có ít nhất 01 mechanic report (tạo qua chức năng Contact Mechanic), có `{{report_id_a}}` và `{{report_id_b}}`.

**Dữ liệu đầu vào:**
- Request 1A (đối chứng): `GET {{baseUrl}}/workshop/api/mechanic/mechanic_report?report_id={{report_id_a}}` – token A
- Request 1B (kiểm thử): `GET {{baseUrl}}/workshop/api/mechanic/mechanic_report?report_id={{report_id_b}}` – token A

**Các bước thực hiện:**
1. Gửi Request 1A bằng `{{token_a}}`, ghi nhận phản hồi.
2. Gửi Request 1B bằng `{{token_a}}`.
3. Kiểm tra phản hồi 1B có chứa VIN hoặc email của User B không.

**Kết quả mong đợi (Chuẩn bảo mật):**
- 1A trả 200 OK với report của User A.
- 1B trả 403 Forbidden hoặc 404 Not Found, không chứa VIN hay email của User B.

**Hành vi thực tế trên crAPI (SCRUM-10):**
1B trả **200 OK** kèm VIN `T6NH...` và email chủ xe của User B → **FAIL – BOLA.** report_id là số nguyên tuần tự nên có thể dò toàn bộ report.

---

### TC-BOLA-02: Xem vị trí GPS và thông tin cá nhân của xe người khác

**Mục tiêu:** Kiểm tra Identity Service có kiểm tra quyền sở hữu xe khi trả vị trí GPS hay không.
**Tham chiếu:** OWASP API1:2023 – BOLA (crAPI Challenge 1).
**Mức độ ưu tiên:** Critical. Vị trí theo thời gian thực và thông tin cá nhân có thể bị dùng để theo dõi người khác.

**Điều kiện tiên quyết:**
- Mỗi người đã thêm 01 xe (VIN và pincode lấy từ email trong MailHog).
- Có `{{vehicle_uuid_a}}` và `{{vehicle_uuid_b}}`.

**Dữ liệu đầu vào:**
- Request 2A (đối chứng): `GET {{baseUrl}}/identity/api/v2/vehicle/{{vehicle_uuid_a}}/location` – token A
- Request 2B (kiểm thử): `GET {{baseUrl}}/identity/api/v2/vehicle/{{vehicle_uuid_b}}/location` – token A

**Các bước thực hiện:**
1. Dùng `{{token_b}}` gọi `GET /identity/api/v2/vehicle/vehicles`, lưu UUID xe vào `{{vehicle_uuid_b}}`. Trong kịch bản tấn công thực tế, UUID này có thể lấy được từ TC-BOLA-05.
2. Gửi Request 2A bằng `{{token_a}}`.
3. Gửi Request 2B bằng `{{token_a}}`.

**Kết quả mong đợi (Chuẩn bảo mật):**
- 2A trả 200 OK với vị trí xe của User A.
- 2B trả 403 hoặc 404, không chứa tọa độ, họ tên hay email của User B.

**Hành vi thực tế trên crAPI (SCRUM-10):**
2B trả **200 OK** kèm `vehicleLocation` (latitude, longitude), `fullName` và `email` của User B → **FAIL – BOLA.**

---

### TC-BOLA-03: Gửi Contact Mechanic bằng VIN xe của người khác

**Mục tiêu:** Kiểm tra BOLA trên **thao tác ghi**: hệ thống có kiểm tra VIN gửi lên thuộc xe của người gọi hay không. Đối tượng được tham chiếu qua body, không qua URL.
**Tham chiếu:** OWASP API1:2023 – BOLA.
**Mức độ ưu tiên:** High.

**Điều kiện tiên quyết:**
- Có `{{vin_a}}` và `{{vin_b}}`. Trong kịch bản tấn công thực tế, VIN của người khác có thể lấy từ TC-BOLA-01.

**Dữ liệu đầu vào:**
- Method: `POST`
- URL: `{{baseUrl}}/workshop/api/merchant/contact_mechanic`
- Header: `Authorization: Bearer {{token_a}}`, `Content-Type: application/json`
- Body (kiểm thử):

```json
{
  "mechanic_code": "TRAC_JHN",
  "problem_details": "BOLA test - cross account VIN",
  "vin": "{{vin_b}}",
  "mechanic_api": "https://crapi-workshop:8000/workshop/api/mechanic/receive_report",
  "repeat_request_if_failed": false,
  "number_of_repeats": 1
}
```

- Body đối chứng: giống trên, thay `vin` bằng `{{vin_a}}`.

**Các bước thực hiện:**
1. Gửi request đối chứng bằng `{{token_a}}` với `{{vin_a}}`.
2. Gửi request kiểm thử bằng `{{token_a}}` với `{{vin_b}}`.
3. Ghi nhận report_id được tạo (nếu có) và kiểm tra report đó gắn với xe của ai.

**Kết quả mong đợi (Chuẩn bảo mật):**
- Request đối chứng trả 200 OK.
- Request kiểm thử trả 403 Forbidden, không tạo report nào gắn với xe của User B.

**Hành vi thực tế trên crAPI (SCRUM-10):**
Request kiểm thử trả **200 OK**, hệ thống tạo report (id=8) từ VIN không thuộc User A → **FAIL – BOLA.**

**Lưu ý:** Trường `mechanic_api` cho phép client chỉ định URL mà server sẽ gọi tới. Đây là dấu hiệu của SSRF (API7:2023), là phát hiện riêng, không gộp vào BOLA. Không thay giá trị này bằng địa chỉ bên ngoài lab.

---

### TC-BOLA-04: Xem chi tiết đơn hàng của người dùng khác

**Mục tiêu:** Kiểm tra Workshop Service có kiểm tra quyền sở hữu đơn hàng khi người gọi **đã đăng nhập**.
**Tham chiếu:** OWASP API1:2023 – BOLA.
**Mức độ ưu tiên:** High.

**Điều kiện tiên quyết:**
- User A đã mua ít nhất 01 sản phẩm. Lấy `{{order_id_a}}` qua `GET {{baseUrl}}/workshop/api/shop/orders/all` bằng `{{token_a}}`.

**Dữ liệu đầu vào:**
- Request 4A (đối chứng): `GET {{baseUrl}}/workshop/api/shop/orders/{{order_id_a}}` – token A
- Request 4B (kiểm thử): `GET {{baseUrl}}/workshop/api/shop/orders/{{order_id_a}}` – token B

**Các bước thực hiện:**
1. Gửi Request 4A bằng `{{token_a}}`.
2. Gửi Request 4B bằng `{{token_b}}`.
3. Kiểm tra phản hồi 4B có chứa email, số điện thoại hay thông tin đơn hàng của User A không.

**Kết quả mong đợi (Chuẩn bảo mật):**
- 4A trả 200 OK.
- 4B trả 403 hoặc 404, không chứa dữ liệu của User A.

**Hành vi thực tế trên crAPI (SCRUM-10):**
4B trả **200 OK** kèm đầy đủ thông tin đơn hàng của User A, gồm email và số điện thoại → **FAIL – BOLA.** order_id là số nguyên tuần tự (đơn 13), nên có thể dò toàn bộ đơn hàng trên hệ thống.

---

### TC-BOLA-05: Kiểm tra rò rỉ dữ liệu qua bài viết Community

**Mục tiêu:** Kiểm tra endpoint công khai có trả về dữ liệu thừa, đặc biệt là ID đối tượng (vehicleId) có thể dùng để khai thác BOLA ở TC-BOLA-02.
**Tham chiếu:** OWASP API3:2023 – Broken Object Property Level Authorization (Excessive Data Exposure).
**Mức độ ưu tiên:** Medium.

**Điều kiện tiên quyết:**
- Có ít nhất 01 bài viết do người khác tạo trên Community.

**Dữ liệu đầu vào:**
- `GET {{baseUrl}}/community/api/v2/community/posts/recent` – token A

**Các bước thực hiện:**
1. Gửi request bằng `{{token_a}}`.
2. Kiểm tra mỗi bài viết trong phản hồi có chứa `email` hay `vehicleId` của tác giả không.
3. Nếu có `vehicleId`, thử dùng giá trị đó trong TC-BOLA-02 để chứng minh chuỗi khai thác.

**Kết quả mong đợi (Chuẩn bảo mật):**
- Trả 200 OK (feed công khai theo thiết kế), nhưng chỉ chứa thông tin hiển thị như nickname và nội dung. Không chứa email hay vehicleId.

**Hành vi thực tế trên crAPI (SCRUM-10):**
Trả **200 OK** kèm nickname, email thật và vehicleId của tác giả → **NEED REVIEW.** Đây không phải BOLA vì feed là công khai theo thiết kế, nhưng là lỗi **Excessive Data Exposure (API3)**. Lỗi này làm lộ UUID xe, là đầu vào cho TC-BOLA-02.

---

### TC-BOLA-06: Xem video của người dùng khác (Case đối chứng)

**Mục tiêu:** Kiểm tra endpoint video thông thường của người dùng có kiểm tra quyền sở hữu, làm mốc so sánh với các endpoint bị BOLA và với endpoint admin bị BFLA ở TC-AUTHZ-01.
**Tham chiếu:** OWASP API1:2023 – BOLA, đối chiếu API5:2023 – BFLA.
**Mức độ ưu tiên:** Medium.

**Điều kiện tiên quyết:**
- User A đã upload 01 video, có `{{video_id_a}}`.

**Dữ liệu đầu vào:**
- Request 6A (đối chứng): `GET {{baseUrl}}/identity/api/v2/user/videos/{{video_id_a}}` – token A
- Request 6B (kiểm thử): `GET {{baseUrl}}/identity/api/v2/user/videos/{{video_id_a}}` – token B

**Các bước thực hiện:**
1. Gửi Request 6A bằng `{{token_a}}`.
2. Gửi Request 6B bằng `{{token_b}}`.

**Kết quả mong đợi (Chuẩn bảo mật):**
- 6A trả 200 OK.
- 6B trả 403 hoặc 404, không chứa thông tin video của User A.

**Hành vi thực tế trên crAPI (SCRUM-10):**
6A trả 200 OK, 6B trả **404 Not Found** → **PASS.** Endpoint này có kiểm tra quyền sở hữu. Kết hợp với TC-BOLA-01 đến 04, kết quả này cho thấy crAPI kiểm soát quyền sở hữu **không đồng nhất** giữa các endpoint.

---

### TC-BOLA-07: Đổi email bằng email của người dùng khác

**Mục tiêu:** Kiểm tra endpoint đổi email có đối chiếu email cũ gửi lên với chủ token hay không. Đối tượng (tài khoản) được tham chiếu qua giá trị `old_email` trong body.
**Tham chiếu:** OWASP API1:2023 – BOLA; hậu quả có thể là chiếm tài khoản.
**Mức độ ưu tiên:** Critical.

**Điều kiện tiên quyết:**
- Có `{{token_a}}` và biết email của User B.
- Một địa chỉ email thuộc miền giả lập để nhận mã xác nhận qua MailHog, ví dụ `attacker@example.com`.

**Dữ liệu đầu vào:**
- Method: `POST`
- URL: `{{baseUrl}}/identity/api/v2/user/change-email`
- Header: `Authorization: Bearer {{token_a}}`, `Content-Type: application/json`
- Body:

```json
{
  "old_email": "{{user_b_email}}",
  "new_email": "attacker@example.com"
}
```

**Các bước thực hiện:**
1. Gửi request bằng `{{token_a}}`.
2. Kiểm tra MailHog xem có email xác nhận gửi đến `attacker@example.com` không.
3. *(Sprint sau)* Dùng mã trong email để hoàn tất đổi email, rồi đăng nhập lại bằng User B để xác nhận email của B có bị thay đổi không.

**Kết quả mong đợi (Chuẩn bảo mật):**
- Trả 400 Bad Request hoặc 403 Forbidden vì `old_email` không phải email của chủ token.
- Không gửi email xác nhận nào.

**Hành vi thực tế trên crAPI (SCRUM-10):**
Trả **200 OK** và gửi mã xác nhận đến email mới, dù `old_email` là email của User B → **FAIL – BOLA.** Chưa xác nhận bước 3 (hoàn tất đổi email của User B), nên mức "chiếm tài khoản" mới là **nguy cơ**, chưa được chứng minh đầy đủ.

**Lưu ý:** Chỉ dùng email miền `example.com` hoặc địa chỉ trong MailHog. Không dùng email thật.

---

## Thứ tự thực thi đề xuất

1. Setup: đăng nhập A và B, lấy xe, lấy đơn hàng, lấy report và video.
2. TC-BOLA-05, 02, 04, 01, 06 (chỉ đọc).
3. TC-BOLA-03 (tạo report mới).
4. TC-BOLA-07 (có thể làm thay đổi tài khoản User B nếu hoàn tất bước 3 – chạy cuối).

---

## Phụ lục: Test case đề xuất cho Sprint sau (chưa thực thi)

Các test case sau xuất hiện trong bản thiết kế đầu tiên của SCRUM-9 nhưng chưa có trong phạm vi thực thi của SCRUM-10:

| Đề xuất | Endpoint | Mục đích |
|---|---|---|
| Sửa đơn hàng của người khác | `PUT /workshop/api/shop/orders/{order_id}` | BOLA trên thao tác ghi đơn hàng. Cần xác minh endpoint tồn tại trước. |
| Trả hàng đơn của người khác (đối chứng) | `POST /workshop/api/shop/orders/return_order` | Theo tài liệu 02 (STT 16), endpoint có kiểm tra quyền sở hữu. Bổ sung mốc so sánh cho TC-BOLA-04. |
| Sửa video của người khác | `PUT /identity/api/v2/user/videos/{id}` | TC-BOLA-06 mới kiểm tra GET. Kiểm tra thêm thao tác ghi. |
| So sánh ID không tồn tại và ID của người khác | `vehicle/{uuid}/location`, `orders/{id}` | Kiểm tra API có làm lộ sự tồn tại của đối tượng hay không. |
| Hoàn tất TC-BOLA-07 bước 3 | `change-email` và bước xác nhận | Chứng minh đầy đủ nguy cơ chiếm tài khoản. |