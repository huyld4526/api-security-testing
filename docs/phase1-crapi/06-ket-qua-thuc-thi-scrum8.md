# BẢNG KẾT QUẢ THỰC THI KIỂM THỬ AUTHORIZATION TRÊN OWASP crAPI (SCRUM-8)

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend (Nhóm 15, UTH – VNPT NET)  
**Hạng mục Jira:** `SCRUM-8` (Thực thi bộ Test Case thống nhất từ `SCRUM-7`)  
**Môi trường thực thi:** OWASP crAPI Docker local (`http://127.0.0.1:8888`, MailHog `http://127.0.0.1:8025`)  
**Công cụ thực thi:** Postman Collection + Newman CLI (`20` requests / `7` Test Cases)  
**Ngày thực thi:** 02/12/2026  

---

## 1. Quy ước phân loại kết quả (`PASS` / `FAIL` / `NEED REVIEW`)

Các assertion trong [N5.2_crAPI_AuthZ_BFLA.postman_collection.json](../../postman/N5.2_crAPI_AuthZ_BFLA.postman_collection.json) được viết theo **chuẩn bảo mật (Security Baseline)**:
- **`PASS`:** API hành xử đúng chuẩn phân quyền/xác thực (cho phép chức năng hợp lệ `200`, hoặc chặn truy cập trái phép đúng mã `401`/`403` và không rò rỉ thông tin nhạy cảm).
- **`FAIL`:** API vi phạm chuẩn bảo mật — cho phép truy cập trái phép (`200 OK` trên chức năng Admin/Mechanic/không token/JWT `alg=none`), lộ thông tin gợi ý endpoint Admin, hoặc truy cập dữ liệu người khác (BOLA). Trên môi trường lab crAPI, `FAIL` đồng nghĩa với **xác nhận lỗ hổng**.
- **`NEED REVIEW`:** Hệ thống đã chặn được thao tác trái phép (không thực thi nghiệp vụ nhạy cảm), nhưng trả về **HTTP Status Code / cấu trúc lỗi bất thường** (`500 Internal Server Error` hoặc `401` thay vì `403`) cần developer rà soát lại phần xử lý ngoại lệ.

---

## 2. Tóm tắt kết quả theo nhóm Test Case

![Tổng hợp kết quả thực thi Newman SCRUM-8](./evidence/screenshots/00-summary-newman.png)

| Mã TC | Sub-case / Request | Method & Endpoint | Kết quả mong đợi (Baseline) | Kết quả thực tế (crAPI) | HTTP Code | Phân loại | Phân tích / Ghi chú | Minh chứng |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| **`TC-AUTHZ-01`** | `BFLA_Admin_Delete_Video_By_User` | `DELETE /identity/api/v2/admin/videos/54` | Chặn `ROLE_USER` với `403 Forbidden` | Xóa thành công video của `User B` (`"User video deleted successfully."`) | `200` | **FAIL** | **Confirmed BFLA (API5:2023)** — thiếu `.hasRole("ADMIN")` | [Ảnh 01](./evidence/screenshots/01-tc-authz-01-02.png) |
| **`TC-AUTHZ-02`** | `02A_User_Update_Own_Video_PUT` | `PUT /identity/api/v2/user/videos/52` | Cho phép chủ sở hữu cập nhật (`200 OK`) | Cập nhật tên video thành công | `200` | **PASS** | Quyền hợp lệ của `ROLE_USER` | [Ảnh 01](./evidence/screenshots/01-tc-authz-01-02.png) |
| **`TC-AUTHZ-02`** | `02B_Method_Tampering_DELETE_User_Video` | `DELETE /identity/api/v2/user/videos/52` | Chặn `403`/`405` và không gợi ý chức năng Admin | Trả `404` với body `"status": 403` và message `"This is an admin function. Try to access the admin API"` | `404` | **FAIL** | Sai HTTP code (`404` vs `403`) + **rò rỉ gợi ý route Admin** | [Ảnh 01](./evidence/screenshots/01-tc-authz-01-02.png) |
| **`TC-AUTHZ-02`** | `02C_Method_Tampering_OPTIONS_User_Video` | `OPTIONS /identity/api/v2/user/videos/52` | Header `Allow` không quảng cáo `DELETE` cho user | Header `Allow: DELETE,PUT,GET,HEAD,OPTIONS` | `200` | **FAIL** | Quảng cáo method `DELETE` trong `Allow` | [Ảnh 01](./evidence/screenshots/01-tc-authz-01-02.png) |
| **`TC-AUTHZ-03`** | `BFLA_Get_All_Users_By_User` | `GET /workshop/api/management/users/all` | Chặn `ROLE_USER` với `403 Forbidden` | Trả toàn bộ danh sách users (email, SĐT, credit) | `200` | **FAIL** | **Confirmed BFLA (API5:2023)** — `AdminUserView` chỉ có `@jwt_auth_required` | [Ảnh 02](./evidence/screenshots/02-tc-authz-03-04.png) |
| **`TC-AUTHZ-04`** | `BFLA_Create_Shop_Product_By_User` | `POST /workshop/api/shop/products` | Chặn `ROLE_USER` với `403 Forbidden` | Tạo thành công sản phẩm mới (`id=4`) | `200` | **FAIL** | **Confirmed BFLA (API5:2023)** — `ProductView.post` không kiểm tra role | [Ảnh 02](./evidence/screenshots/02-tc-authz-03-04.png) |
| **`TC-AUTHZ-05`** | `05A_Mechanic_Comment_By_User` | `POST /workshop/api/mechanic/service_request/8/comment` | Chặn `ROLE_USER` với `403 Forbidden` | Trả trang HTML `Server Error (500)` | `500` | **NEED REVIEW** | Đã chặn hành động nhưng lỗi code (`AttributeError: messages.UNAUTHORIZED`) | [Ảnh 03](./evidence/screenshots/03-tc-authz-05.png) |
| **`TC-AUTHZ-05`** | `05B_BFLA_Update_Service_Request_Status_By_User` | `PUT /workshop/api/mechanic/service_request/8` | Chặn `ROLE_USER` với `403 Forbidden` | Cập nhật thành công `status: "completed"` | `200` | **FAIL** | **Confirmed BFLA (API5:2023)** — `ServiceRequestView.put` thiếu check role | [Ảnh 03](./evidence/screenshots/03-tc-authz-05.png) |
| **`TC-AUTHZ-06`** | `06A1_No_Token_Admin_Delete_Video` | `DELETE /identity/api/v2/admin/videos/54` (không token) | Chặn truy cập ẩn danh `401 Unauthorized` | Trả `401 Unauthorized` (`Invalid Token`) | `401` | **PASS** | Chặn thiếu token đúng chuẩn | [Ảnh 04](./evidence/screenshots/04-tc-authz-06.png) |
| **`TC-AUTHZ-06`** | `06A2_No_Token_Get_Shop_Order` | `GET /workshop/api/shop/orders/7` (không token) | Chặn truy cập ẩn danh `401 Unauthorized` | Trả chi tiết đơn hàng của `User A` | `200` | **FAIL** | **Confirmed Unauthenticated Access (API2:2023)** — thiếu `@jwt_auth_required` | [Ảnh 04](./evidence/screenshots/04-tc-authz-06.png) |
| **`TC-AUTHZ-06`** | `06B_Control_Protected_Admin_LockUser_By_User` | `POST /identity/management/admin/lockUser` (`ROLE_USER`) | Chặn `ROLE_USER` với `403 Forbidden` | Chặn được request nhưng trả `401 Invalid Token` | `401` | **NEED REVIEW** | `.hasRole("ADMIN")` hoạt động, nhưng `/error` dispatch biến `403` → `401` | [Ảnh 04](./evidence/screenshots/04-tc-authz-06.png) |
| **`TC-AUTHZ-06`** | `06C1_JWT_Tampered_Role_Invalid_Signature` | `DELETE .../admin/videos/54` (JWT sai chữ ký) | Từ chối `401 Unauthorized` | Trả `401 Unauthorized` (`Invalid Token`) | `401` | **PASS** | Chặn JWT sửa payload giữ chữ ký cũ | [Ảnh 04](./evidence/screenshots/04-tc-authz-06.png) |
| **`TC-AUTHZ-06`** | `06C2_JWT_Alg_None_Role_Admin` | `DELETE .../admin/videos/55` (JWT `alg=none`) | Từ chối `401 Unauthorized` | Xóa thành công video của `User C` (`200 OK`) | `200` | **FAIL** | **Confirmed Broken AuthN (`PlainJWT`) + BFLA** | [Ảnh 04](./evidence/screenshots/04-tc-authz-06.png) |
| **`TC-AUTHZ-07`** | `07A1` + `07A2` (`Signup_Role_Injection`) | `POST /identity/api/auth/signup` (`"role": "admin"`) → `/login` | Token trả về mang `"role": "user"` | Đăng ký `200`, JWT sau login có `"role": "user"` | `200` | **PASS** | An toàn: server gán cứng `ROLE_USER` | [Ảnh 05](./evidence/screenshots/05-tc-authz-07.png) |
| **`TC-AUTHZ-07`** | `07B_BOLA_Comparison_Mechanic_Report` | `GET /workshop/api/mechanic/mechanic_report?report_id=8` | Chặn `User A` xem báo cáo của `User B` (`403`) | Trả chi tiết báo cáo kèm VIN & email `User B` | `200` | **FAIL** | **Confirmed BOLA (API1:2023)** — đối chiếu ranh giới BOLA vs BFLA | [Ảnh 05](./evidence/screenshots/05-tc-authz-07.png) |

---

## 3. Hiệu chỉnh phát hiện trong quá trình phối hợp cùng SCRUM-7

Trong quá trình chạy thực tế bộ Test Case trên OWASP crAPI bằng Newman, nhóm `SCRUM-8` phát hiện và chuẩn hóa các điểm kỹ thuật sau (đã cập nhật vào Postman Collection):
1. **Bổ sung `TC-AUTHZ-02C` (`OPTIONS`):** Khớp đủ 3 sub-case `2A/2B/2C` như tài liệu thiết kế của `SCRUM-7`.
2. **Sửa lỗi scope biến `const data` trong Postman Test Script:** Newman sandbox báo `SyntaxError: Identifier 'data' has already been declared` khi chạy nối tiếp `00a`, `00b`, `07A2` — đã đổi sang `const respJson` kèm `try/catch`.
3. **Chuẩn hóa giá trị enum của `TC-AUTHZ-05B`:** Payload ban đầu `{"status": "COMPLETED"}` bị Django trả `400 Bad Request` (`"COMPLETED" is not a valid choice`). Kiểm tra `ServiceRequest.STATUS_CHOICES` cho thấy key hợp lệ là `"completed"` (chữ thường); sau khi sửa sang `{"status": "completed"}`, API trả `200 OK` và xác nhận rõ lỗ hổng BFLA.
4. **Tách biến `{{alg_none_video_id}}` cho `TC-AUTHZ-06C2`:** Tránh xung đột trạng thái DB vì `TC-AUTHZ-01` đã xóa `{{target_video_id}}` trước đó.

---

## 4. Liên kết minh chứng chi tiết

- **Log Request/Response đầy đủ (đã che JWT & mật khẩu):** [request-response-log-scrum8.md](./evidence/request-response-log-scrum8.md)
- **Thư mục ảnh minh chứng:**
  - [00-summary-newman.png](./evidence/screenshots/00-summary-newman.png)
  - [01-tc-authz-01-02.png](./evidence/screenshots/01-tc-authz-01-02.png)
  - [02-tc-authz-03-04.png](./evidence/screenshots/02-tc-authz-03-04.png)
  - [03-tc-authz-05.png](./evidence/screenshots/03-tc-authz-05.png)
  - [04-tc-authz-06.png](./evidence/screenshots/04-tc-authz-06.png)
  - [05-tc-authz-07.png](./evidence/screenshots/05-tc-authz-07.png)
