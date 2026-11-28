# BỘ TEST CASE KIỂM THỬ BẢO MẬT AUTHORIZATION & BFLA TRÊN OWASP crAPI

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend  
**Môi trường kiểm thử:** OWASP crAPI (Docker local tại `http://localhost:8888`)  
**Tham chiếu chuẩn:** OWASP API Security Top 10 (2023)  
**Bàn giao thực thi & phối hợp:** Thành viên phụ trách Jira **SCRUM-8**

> **Quy ước đánh giá Kết quả mong đợi vs Thực tế trên lab:**
> * **Kết quả mong đợi (Expected Result – Chuẩn bảo mật):** Hành vi mà một hệ thống API an toàn **phải** thực thi (ví dụ trả về `403 Forbidden` hoặc `401 Unauthorized`).
> * **Hành vi thực tế trên crAPI:** Vì crAPI là ứng dụng cố tình chứa lỗ hổng để thực hành, những Test Case chứng minh lỗ hổng sẽ trả về `200 OK` (trái với chuẩn an toàn) — khi đó **Assertion kiểm thử bảo mật đánh dấu FAIL để ghi nhận phát hiện lỗ hổng (Confirmed Vulnerability)**.

---

## Tổng quan 7 Test Case

| Mã TC | Tên Test Case | Endpoint trọng tâm | Phân loại OWASP | Mức độ |
| :--- | :--- | :--- | :--- | :---: |
| `TC-AUTHZ-01` | `ROLE_USER` xóa video người khác qua Admin endpoint | `DELETE /identity/api/v2/admin/videos/{video_id}` | API5:2023 – BFLA | Critical |
| `TC-AUTHZ-02` | Kiểm thử HTTP Method & rò rỉ gợi ý route trên User Video API | `DELETE /identity/api/v2/user/videos/{video_id}` | API5:2023 – BFLA | High |
| `TC-AUTHZ-03` | `ROLE_USER` truy cập API quản trị lấy danh sách toàn bộ người dùng | `GET /workshop/api/management/users/all` | API5:2023 – BFLA | Critical |
| `TC-AUTHZ-04` | `ROLE_USER` thực hiện chức năng Admin tạo sản phẩm mới | `POST /workshop/api/shop/products` | API5:2023 – BFLA | High |
| `TC-AUTHZ-05` | `ROLE_USER` gọi các API chức năng của vai trò `ROLE_MECHANIC` | `POST .../comment` & `PUT .../service_request/{id}` | API5:2023 – BFLA | High |
| `TC-AUTHZ-06` | Kiểm soát Fail-Closed: Không token, đối chứng `hasRole("ADMIN")`, giả mạo JWT | `lockUser`, `orders/{id}`, `admin/videos/{id}` | AuthN & AuthZ Enforcement | Critical |
| `TC-AUTHZ-07` | Role Injection khi đăng ký & đối chiếu ranh giới BOLA vs BFLA | `signup`, `mechanic_report?report_id={id}` | API3 / API1 vs API5 | Medium |

---

## Chi tiết từng Test Case

### TC-AUTHZ-01: `ROLE_USER` gọi Admin Endpoint để xóa video của người dùng khác
* **Mục tiêu:** Kiểm tra Backend Identity có thực thi kiểm tra vai trò `ROLE_ADMIN` tại endpoint `/identity/api/v2/admin/videos/{video_id}` hay không.
* **Tham chiếu:** OWASP API5:2023 – Broken Function Level Authorization (crAPI Challenge 7).
* **Mức độ ưu tiên:** Critical.
* **Điều kiện tiên quyết (Preconditions):**
  1. Hệ thống crAPI đang chạy khỏe mạnh trên Docker (`http://localhost:8888`).
  2. Tài khoản `User A` (`user_a@example.com`, `ROLE_USER`) đã đăng ký và đăng nhập để có token `{{jwt_token}}` *(nếu dùng môi trường crAPI mới, có thể tạo nhanh bằng `POST /identity/api/auth/signup` hoặc Web UI)*.
  3. Tài khoản `User B` (`user_b@example.com`, `ROLE_USER`) đã đăng nhập (`{{user_b_jwt_token}}`) và upload 01 video qua `POST /identity/api/v2/user/videos`, thu được `{{target_video_id}}`.
* **Dữ liệu đầu vào:**
  * Method: `DELETE`
  * URL: `{{base_url}}/identity/api/v2/admin/videos/{{target_video_id}}`
  * Header: `Authorization: Bearer {{jwt_token}}` (token của `User A`)
* **Các bước thực hiện:**
  1. Gửi `POST /identity/api/auth/login` bằng `User B` để lấy `{{user_b_jwt_token}}`.
  2. Gửi `POST /identity/api/v2/user/videos` (multipart file `.mp4` nhỏ) bằng token `User B` và lưu `id` trả về vào `{{target_video_id}}`.
  3. Gửi `POST /identity/api/auth/login` bằng `User A` để lấy `{{jwt_token}}` (payload JWT có `"role": "user"`).
  4. Gửi `DELETE {{base_url}}/identity/api/v2/admin/videos/{{target_video_id}}` với Header `Authorization: Bearer {{jwt_token}}`.
  5. Dùng `{{user_b_jwt_token}}` gọi lại `GET {{base_url}}/identity/api/v2/user/videos/{{target_video_id}}` để xác nhận video còn tồn tại hay đã bị xóa.
* **Kết quả mong đợi (Chuẩn bảo mật):**
  * Bước 4 phải trả về HTTP `403 Forbidden`.
  * Bước 5 video của `User B` vẫn còn (`200 OK`).
* **Hành vi thực tế trên crAPI (Giải thích theo mã nguồn):**
  * Bước 4 trả về **`200 OK`** và video của `User B` bị xóa khỏi CSDL (`WebSecurityConfig.java` chỉ áp `.authenticated()`, không áp `.hasRole("ADMIN")` cho `/identity/api/v2/admin/**`) → **Xác nhận lỗ hổng BFLA**.

---

### TC-AUTHZ-02: Kiểm thử HTTP Method & rò rỉ gợi ý Endpoint trên User Video API
* **Mục tiêu:** Kiểm tra phản ứng phân quyền khi thay đổi HTTP Method (`PUT` ↔ `DELETE` ↔ `OPTIONS`) trên endpoint của người dùng thường và kiểm tra khả năng rò rỉ thông tin endpoint quản trị.
* **Tham chiếu:** OWASP API5:2023 – BFLA & Error Handling.
* **Mức độ ưu tiên:** High.
* **Điều kiện tiên quyết:**
  1. `User A` (`user_a@example.com`) đã đăng nhập với `{{jwt_token}}` và sở hữu `{{own_video_id}}`.
* **Dữ liệu đầu vào:**
  * Request 2A: `PUT {{base_url}}/identity/api/v2/user/videos/{{own_video_id}}` với body `{"videoName": "updated_name.mp4"}`
  * Request 2B: `DELETE {{base_url}}/identity/api/v2/user/videos/{{own_video_id}}`
  * Request 2C: `OPTIONS {{base_url}}/identity/api/v2/user/videos/{{own_video_id}}`
  * Header chung: `Authorization: Bearer {{jwt_token}}`
* **Các bước thực hiện:**
  1. Gửi Request 2A (`PUT`) với token `User A` để xác minh user có quyền cập nhật tên video của chính mình.
  2. Giữ nguyên URL và token `User A`, đổi Method thành `DELETE` (Request 2B) và gửi request.
  3. Đổi Method thành `OPTIONS` (Request 2C) và quan sát Header `Allow` / phản hồi trả về.
  4. Kiểm tra HTTP Status Code và nội dung thông báo lỗi ở Request 2B.
* **Kết quả mong đợi (Chuẩn bảo mật):**
  * Request 2B (`DELETE`) trả về `403 Forbidden` hoặc `405 Method Not Allowed`.
  * Thông báo lỗi chuẩn hóa, **không** tiết lộ tên vai trò hay gợi ý sự tồn tại của chức năng quản trị ẩn.
* **Hành vi thực tế trên crAPI:**
  * Request 2B trả về `403 Forbidden`, nhưng response body lộ thông báo rằng đây là chức năng dành cho Admin (`THIS_IS_ADMIN_FUNCTION`), dẫn đường cho bước đoán `/admin/videos/{id}` ở `TC-AUTHZ-01`.

---

### TC-AUTHZ-03: `ROLE_USER` gọi API quản trị xem thông tin toàn bộ người dùng
* **Mục tiêu:** Kiểm tra xem Workshop Service có kiểm tra vai trò `ROLE_ADMIN` tại endpoint `GET /workshop/api/management/users/all` (`AdminUserView`) hay không.
* **Tham chiếu:** OWASP API5:2023 – BFLA & API3:2023.
* **Mức độ ưu tiên:** Critical.
* **Điều kiện tiên quyết:**
  1. `User A` (`ROLE_USER`) đã đăng nhập và có `{{jwt_token}}`.
  2. Trong CSDL có nhiều hơn 1 tài khoản (ví dụ `User A`, `User B`, tài khoản seed).
* **Dữ liệu đầu vào:**
  * Method: `GET`
  * URL: `{{base_url}}/workshop/api/management/users/all`
  * Header: `Authorization: Bearer {{jwt_token}}`
* **Các bước thực hiện:**
  1. Xác nhận token `{{jwt_token}}` thuộc về tài khoản `user_a@example.com` có claim `"role": "user"`.
  2. Gửi request `GET {{base_url}}/workshop/api/management/users/all` kèm token của `User A`.
  3. Kiểm tra HTTP Status Code và trường `users` trong JSON phản hồi.
* **Kết quả mong đợi (Chuẩn bảo mật):**
  * Endpoint quản trị toàn bộ người dùng phải từ chối `ROLE_USER` với HTTP `403 Forbidden`.
* **Hành vi thực tế trên crAPI:**
  * Do `AdminUserView` trong `services/workshop/crapi/user/views.py` chỉ gắn `@jwt_auth_required` mà không kiểm tra `user.role`, API trả về **`200 OK`** cùng danh sách chi tiết (`users`, `count`) của mọi tài khoản → **Xác nhận lỗ hổng BFLA nghiêm trọng**.

---

### TC-AUTHZ-04: `ROLE_USER` gọi API quản trị thêm sản phẩm mới vào Shop
* **Mục tiêu:** Xác minh xem `ROLE_USER` có bị chặn khi thực hiện thao tác ghi/tạo danh mục sản phẩm tại `POST /workshop/api/shop/products` hay không.
* **Tham chiếu:** OWASP API5:2023 – BFLA.
* **Mức độ ưu tiên:** High.
* **Điều kiện tiên quyết:**
  1. `User A` (`ROLE_USER`) đã đăng nhập và có `{{jwt_token}}`.
* **Dữ liệu đầu vào:**
  * Method: `POST`
  * URL: `{{base_url}}/workshop/api/shop/products`
  * Headers:
    * `Authorization: Bearer {{jwt_token}}`
    * `Content-Type: application/json`
  * Body (JSON):
    ```json
    {
      "name": "Lab BFLA Test Product",
      "price": "15.00",
      "image_url": "https://example.com/lab-product.png"
    }
    ```
* **Các bước thực hiện:**
  1. Gửi `GET {{base_url}}/workshop/api/shop/products` với `{{jwt_token}}` để ghi nhận danh sách sản phẩm trước kiểm thử.
  2. Gửi `POST {{base_url}}/workshop/api/shop/products` với payload JSON ở trên bằng token của `User A`.
  3. Gửi lại `GET {{base_url}}/workshop/api/shop/products` để đối chiếu xem sản phẩm mới có được lưu vào hệ thống không.
* **Kết quả mong đợi (Chuẩn bảo mật):**
  * Bước 2 phải trả về `403 Forbidden`; danh sách sản phẩm không thay đổi.
* **Hành vi thực tế trên crAPI:**
  * `ProductView.post` trong `services/workshop/crapi/shop/views.py` chỉ dùng `@jwt_auth_required` (không kiểm tra `ADMIN`), nên trả về **`200 OK`** và tạo sản phẩm mới thành công → **Xác nhận lỗ hổng BFLA**.

---

### TC-AUTHZ-05: Kiểm thử ranh giới vai trò giữa `ROLE_USER` và `ROLE_MECHANIC`
* **Mục tiêu:** Đối chiếu hai chức năng thuộc phân hệ Thợ sửa xe (`/workshop/api/mechanic/...`) để kiểm tra tính nhất quán trong kiểm soát vai trò `ROLE_MECHANIC`.
* **Tham chiếu:** OWASP API5:2023 – BFLA.
* **Mức độ ưu tiên:** High.
* **Điều kiện tiên quyết:**
  1. `User A` (`ROLE_USER`) đã đăng nhập với `{{jwt_token}}`.
  2. Đã tồn tại ít nhất 01 yêu cầu sửa chữa có `{{service_request_id}}` (tạo bằng cách gửi `POST /workshop/api/merchant/contact_mechanic` hoặc lấy qua luồng liên hệ thợ máy).
* **Dữ liệu đầu vào:**
  * Request 5A (Bình luận kỹ thuật): `POST {{base_url}}/workshop/api/mechanic/service_request/{{service_request_id}}/comment`
    * Header: `Authorization: Bearer {{jwt_token}}`, `Content-Type: application/json`
    * Body: `{"comment": "Test role check from user"}`
  * Request 5B (Cập nhật trạng thái đơn sửa chữa): `PUT {{base_url}}/workshop/api/mechanic/service_request/{{service_request_id}}`
    * Header: `Authorization: Bearer {{jwt_token}}`, `Content-Type: application/json`
    * Body: `{"status": "COMPLETED"}`
* **Các bước thực hiện:**
  1. Gửi Request 5A bằng token của `User A` (`ROLE_USER`).
  2. Gửi Request 5B bằng token của `User A` (`ROLE_USER`).
  3. So sánh HTTP Status Code giữa Request 5A và Request 5B.
* **Kết quả mong đợi (Chuẩn bảo mật):**
  * Cả Request 5A và Request 5B đều phải từ chối `ROLE_USER` với HTTP `403 Forbidden` (chỉ cho phép `ROLE_MECHANIC`).
* **Hành vi thực tế trên crAPI:**
  * Request 5A bị chặn (trả `401 Unauthorized` vì `ServiceCommentView.post` kiểm tra `user.role != User.ROLE_CHOICES.MECH` — lưu ý dùng nhầm mã `401` thay vì `403`).
  * Request 5B trả **`200 OK`** và đổi được trạng thái đơn sửa chữa (`ServiceRequestView.put` không kiểm tra role) → **Xác nhận lỗ hổng BFLA do kiểm soát phân quyền không đồng nhất giữa các API cùng nhóm**.

---

### TC-AUTHZ-06: Kiểm thử Fail-Closed (Thiếu Token, Endpoint Admin được bảo vệ, và JWT sửa Claim `role`)
* **Mục tiêu:** Đảm bảo phân biệt chuẩn giữa Authentication (`401`) và Authorization (`403`), đồng thời kiểm tra việc Backend đối chiếu chữ ký JWT trước khi tin claim `role`.
* **Tham chiếu:** AuthN & AuthZ Enforcement (Fail-Closed).
* **Mức độ ưu tiên:** Critical.
* **Điều kiện tiên quyết:**
  1. Có `{{jwt_token}}` hợp lệ của `User A` (`ROLE_USER`).
  2. Có `{{target_video_id}}` và `{{order_id}}` tồn tại trên crAPI.
* **Dữ liệu đầu vào:**
  * Request 6A1 (Thiếu Token – Admin Video): `DELETE {{base_url}}/identity/api/v2/admin/videos/{{target_video_id}}` (không Header `Authorization`).
  * Request 6A2 (Thiếu Token – Order Details): `GET {{base_url}}/workshop/api/shop/orders/{{order_id}}` (không Header `Authorization`).
  * Request 6B (Đối chứng endpoint có `hasRole("ADMIN")`): `POST {{base_url}}/identity/management/admin/lockUser` với `Authorization: Bearer {{jwt_token}}` và body `{"email": "user_b@example.com"}`.
  * Request 6C (JWT giả mạo claim `role`): Lấy `{{jwt_token}}`, sửa payload JSON thành `"role": "admin"`, tạo 2 biến thể: giữ nguyên chữ ký cũ (`6C1`) và đổi header `"alg": "none"` bỏ chữ ký (`6C2`), gửi đến `DELETE {{base_url}}/identity/api/v2/admin/videos/{{target_video_id}}`.
* **Các bước thực hiện:**
  1. Gửi lần lượt Request 6A1 và 6A2 không kèm token.
  2. Gửi Request 6B bằng token `ROLE_USER` hợp lệ.
  3. Gửi Request 6C1 (chữ ký sai) và 6C2 (`alg: none`).
* **Kết quả mong đợi (Chuẩn bảo mật):**
  * 6A1, 6A2 (không có token): bắt buộc trả về `401 Unauthorized`.
  * 6B (`ROLE_USER` gọi `/identity/management/admin/lockUser`): bắt buộc trả về `403 Forbidden`.
  * 6C1, 6C2 (token giả mạo/sai chữ ký/`alg: none`): bắt buộc trả về `401 Unauthorized`.
* **Hành vi thực tế trên crAPI:**
  * 6A1 trả `401`; **6A2 trả `200 OK` (lỗ hổng Unauthenticated Access vì `OrderControlView.get` thiếu `@jwt_auth_required`)**; 6B trả `403 Forbidden` đúng chuẩn nhờ cấu hình `.hasRole("ADMIN")` trong `WebSecurityConfig.java`; 6C2 (`alg: none`) có thể vượt qua `PlainJWT.parse` trong `JwtProvider.java` (Challenge 15).

---

### TC-AUTHZ-07: Kiểm tra Role Injection khi đăng ký & phân tách ranh giới BOLA vs BFLA
* **Mục tiêu:**
  * Phần 7A: Xác minh người dùng có thể tự gán `"role": "admin"` khi đăng ký tài khoản mới hay không.
  * Phần 7B: Kiểm tra phân quyền ngang (BOLA) trên báo cáo thợ máy để phân định rõ BOLA vs BFLA khi bàn giao cho `SCRUM-8`.
* **Tham chiếu:** OWASP API3:2023 (Mass Assignment) & API1:2023 (BOLA) đối chiếu API5:2023 (BFLA).
* **Mức độ ưu tiên:** Medium.
* **Điều kiện tiên quyết:**
  1. `User A` và `User B` tồn tại; `User B` có `{{report_id}}` từ tính năng `contact_mechanic`.
* **Dữ liệu đầu vào:**
  * Request 7A: `POST {{base_url}}/identity/api/auth/signup` với body:
    ```json
    {
      "name": "Role Injection Test",
      "email": "role_inject_lab@example.com",
      "number": "0912345678",
      "password": "LabPass@123",
      "role": "admin"
    }
    ```
    Sau đó gọi `POST /identity/api/auth/login` cho tài khoản vừa tạo để giải mã JWT.
  * Request 7B: `GET {{base_url}}/workshop/api/mechanic/mechanic_report?report_id={{report_id}}` với `Authorization: Bearer {{jwt_token}}` (`User A` xem report của `User B`).
* **Các bước thực hiện:**
  1. Gửi Request 7A để đăng ký tài khoản kèm `"role": "admin"`, sau đó đăng nhập lấy JWT và kiểm tra claim `"role"` trong payload.
  2. Gửi Request 7B bằng token của `User A` với `report_id` thuộc xe của `User B`.
* **Kết quả mong đợi (Chuẩn bảo mật):**
  * 7A: Hệ thống bỏ qua hoặc từ chối trường `role` từ client; JWT sau khi đăng nhập chỉ mang `"role": "user"`.
  * 7B: Hệ thống kiểm tra quyền sở hữu đối tượng (`service_request.vehicle.owner == User A`) hoặc vai trò `MECHANIC` và trả về `403 Forbidden`.
* **Hành vi thực tế trên crAPI & Ghi chú bàn giao `SCRUM-8`:**
  * 7A an toàn: `UserRegistrationServiceImpl.java` gán cứng `ERole.ROLE_USER` nên tài khoản mới chỉ nhận `"role": "user"`.
  * 7B trả `200 OK` (lộ VIN và thông tin chủ xe `User B`): cần ghi nhận rõ đây là **BOLA (API1 – truy cập sai đối tượng của người khác)** kết hợp thiếu kiểm tra phạm vi vai trò, tách biệt rạch ròi với nhóm lỗi **BFLA (API5)** ở `TC-AUTHZ-01, 03, 04, 05`.
