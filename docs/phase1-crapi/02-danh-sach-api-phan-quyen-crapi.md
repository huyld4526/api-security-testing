# DANH SÁCH API VÀ CHỨC NĂNG CẦN KIỂM THỬ PHÂN QUYỀN TRÊN OWASP crAPI

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend  
**Mục tiêu:** Xác định đầy đủ các endpoint trọng yếu trên môi trường lab **OWASP crAPI** (`http://localhost:8888`) cùng ma trận vai trò hợp lệ để thiết kế bộ Test Case Authorization/BFLA và bàn giao cho **SCRUM-8**.

> **Lưu ý phạm vi:** Chỉ kiểm thử trên lab Docker crAPI cục bộ do nhóm triển khai. Tuyệt đối không quét endpoint công khai hay hệ thống thật của VNPT.

---

## 1. Quy ước vai trò (Roles) trên crAPI

| Vai trò | Giá trị claim `role` trong JWT | Mô tả |
| :--- | :--- | :--- |
| **Anonymous** | *(Không có token)* | Người dùng chưa đăng nhập hoặc token không hợp lệ. |
| **`ROLE_USER`** | `"user"` | Chủ xe / khách hàng thông thường (`user_a@example.com`, `user_b@example.com`). |
| **`ROLE_MECHANIC`** | `"mechanic"` | Thợ sửa xe / đối tác dịch vụ kỹ thuật. |
| **`ROLE_ADMIN`** | `"admin"` | Quản trị viên hệ thống. |

---

## 2. Danh sách API và Ma trận Phân quyền cần kiểm thử

### Nhóm A: Identity Service (`/identity/...` – Java Spring Boot)

| STT | Chức năng | Method | Endpoint | Vai trò hợp lệ (Kỳ vọng) | Cơ chế kiểm soát thực tế trong crAPI | Rủi ro phân quyền cần kiểm thử |
| :---: | :--- | :---: | :--- | :--- | :--- | :--- |
| 1 | Đăng ký tài khoản người dùng | `POST` | `/identity/api/auth/signup` | Anonymous | `permitAll()`, code gán cứng `ERole.ROLE_USER` | Mass Assignment / Role Injection (`role: admin`) |
| 2 | Đăng nhập nhận JWT | `POST` | `/identity/api/auth/login` | Anonymous | `permitAll()`, trả JWT chứa claim `role` | Kiểm tra claim `role` & hành vi từ chối sai mật khẩu (`401`) |
| 3 | Xác thực JWT (dịch vụ nội bộ/kiểm tra) | `POST` | `/identity/api/auth/verify` | Anonymous / Internal | `permitAll()`, gọi `validateJwtToken()` | JWT `alg: none` (`PlainJWT`) / Algorithm confusion |
| 4 | Xem Dashboard người dùng | `GET` | `/identity/api/v2/user/dashboard` | `USER`, `MECHANIC`, `ADMIN` | `permitAll()` ở filter nhưng controller đọc token | Truy cập không có token (`401`) / token giả mạo |
| 5 | Upload video hồ sơ | `POST` | `/identity/api/v2/user/videos` | `USER` | `.authenticated()` | Yêu cầu xác thực; sinh `video_id` phục vụ test BFLA |
| 6 | Cập nhật thông tin video cá nhân | `PUT` | `/identity/api/v2/user/videos/{video_id}` | `USER` (chủ sở hữu) | `.authenticated()`, kiểm tra theo `user_id` của token | So sánh với method `DELETE` cùng đường dẫn |
| 7 | Xóa video trên đường dẫn User | `DELETE` | `/identity/api/v2/user/videos/{video_id}` | `ADMIN` (chặn `USER`) | `.authenticated()`, luôn trả `403` kèm gợi ý admin | **BFLA / Error Info Leak** (gợi ý đường dẫn admin) |
| 8 | **Xóa video trên đường dẫn Admin** | `DELETE` | `/identity/api/v2/admin/videos/{video_id}` | **Chỉ `ADMIN`** | `.authenticated()`, **không check `hasRole("ADMIN")`** | **BFLA (API5:2023 – Challenge 7):** `ROLE_USER` xóa video của người khác |
| 9 | **Khóa tài khoản người dùng (Admin)** | `POST` | `/identity/management/admin/lockUser` | **Chỉ `ADMIN`** | **Có `.hasRole("ADMIN")`** trong `WebSecurityConfig` | Case đối chứng chuẩn an toàn: `ROLE_USER` phải bị chặn `403` |
| 10 | Xem danh sách xe của bản thân | `GET` | `/identity/api/v2/vehicle/vehicles` | `USER` | `.authenticated()`, lọc theo user từ token | Baseline kiểm thử AuthN/AuthZ |
| 11 | Xem vị trí GPS của xe theo UUID | `GET` | `/identity/api/v2/vehicle/{vehicle_id}/location` | `USER` (chủ xe) | `.authenticated()`, không kiểm tra chủ sở hữu xe | **BOLA (API1:2023 – Challenge 1):** Đối chiếu ranh giới BOLA vs BFLA |

---

### Nhóm B: Workshop Service (`/workshop/api/...` – Python Django REST)

| STT | Chức năng | Method | Endpoint | Vai trò hợp lệ (Kỳ vọng) | Cơ chế kiểm soát thực tế trong crAPI | Rủi ro phân quyền cần kiểm thử |
| :---: | :--- | :---: | :--- | :--- | :--- | :--- |
| 12 | **Lấy danh sách toàn bộ người dùng (Admin)** | `GET` | `/workshop/api/management/users/all` | **Chỉ `ADMIN`** | Chỉ có `@jwt_auth_required`, **không check `user.role`** | **BFLA (API5:2023):** `ROLE_USER` lấy dữ liệu chi tiết toàn bộ người dùng |
| 13 | Xem danh sách sản phẩm cửa hàng | `GET` | `/workshop/api/shop/products` | `USER`, `ADMIN` | `@jwt_auth_required` | Baseline phân quyền đọc danh mục sản phẩm |
| 14 | **Thêm sản phẩm mới vào cửa hàng** | `POST` | `/workshop/api/shop/products` | **Chỉ `ADMIN`** | Chỉ có `@jwt_auth_required`, **không check `user.role`** | **BFLA (API5:2023):** `ROLE_USER` tạo sản phẩm mới trong Shop |
| 15 | Xem chi tiết một đơn hàng | `GET` | `/workshop/api/shop/orders/{order_id}` | `USER` (chủ đơn), `ADMIN` | **Thiếu cả `@jwt_auth_required`** và check ownership | **Unauthenticated Access (API2/AuthN) & BOLA** |
| 16 | Trả hàng (Return Order) | `POST` | `/workshop/api/shop/orders/return_order` | `USER` (chủ đơn) | `@jwt_auth_required` + kiểm tra `user == order.user` (`403`) | Case đối chứng kiểm soát quyền sở hữu |
| 17 | **Bình luận vào yêu cầu sửa xe** | `POST` | `/workshop/api/mechanic/service_request/{service_request_id}/comment` | **Chỉ `MECHANIC`** | `@jwt_auth_required` + **có check `user.role != MECH`** (`401`) | Kiểm tra phân tách vai trò `USER` vs `MECHANIC` |
| 18 | **Cập nhật trạng thái yêu cầu sửa xe** | `PUT` | `/workshop/api/mechanic/service_request/{service_request_id}` | **Chỉ `MECHANIC`** | Chỉ có `@jwt_auth_required`, **không check `user.role`** | **BFLA (API5:2023):** `ROLE_USER` tự đổi trạng thái đơn sửa chữa |
| 19 | **Xem báo cáo kỹ thuật của thợ máy** | `GET` | `/workshop/api/mechanic/mechanic_report?report_id={id}` | `MECHANIC` hoặc `USER` chủ xe | Chỉ có `@jwt_auth_required`, không check role/owner | **BOLA (Challenge 2) & BFLA:** Đối chiếu quyền vai trò và đối tượng |

---

### Nhóm C: Community Service (`/community/api/...` – Go)

| STT | Chức năng | Method | Endpoint | Vai trò hợp lệ (Kỳ vọng) | Rủi ro phân quyền cần kiểm thử |
| :---: | :--- | :---: | :--- | :--- | :--- |
| 20 | Xem bài viết cộng đồng gần đây | `GET` | `/community/api/v2/community/posts/recent` | `USER`, `MECHANIC`, `ADMIN` | Yêu cầu AuthN và Excessive Data Exposure (lộ UUID xe/email) |
| 21 | Tạo bài viết cộng đồng mới | `POST` | `/community/api/v2/community/posts` | `USER`, `MECHANIC`, `ADMIN` | Kiểm tra truy cập không token (`401`) |

---

## 3. Phân nhóm trọng tâm bàn giao cho bộ 7 Test Case

Để không chồng chéo với mảng AuthN/BOLA của thành viên khác và bao phủ đủ các tình huống phân quyền của N5.2, 7 Test Case tập trung vào:
1. **BFLA trực tiếp trên endpoint Admin & Management (`TC-AUTHZ-01`, `TC-AUTHZ-03`, `TC-AUTHZ-04`):** `ROLE_USER` gọi các API quản trị của Identity và Workshop.
2. **Kiểm tra HTTP Method & rò rỉ gợi ý route (`TC-AUTHZ-02`):** So sánh `/user/videos/{id}` và `/admin/videos/{id}`.
3. **Phân tách vai trò `ROLE_USER` vs `ROLE_MECHANIC` (`TC-AUTHZ-05`):** Đối chiếu endpoint có check role (`comment`) và endpoint bỏ sót check role (`PUT service_request`).
4. **Kiểm soát Fail-Closed, đối chứng `hasRole("ADMIN")` & giả mạo JWT (`TC-AUTHZ-06`):** Không token, endpoint chặn đúng `403` (`lockUser`), và giả mạo claim `role` trong JWT.
5. **Leo thang vai trò khi đăng ký & phân định ranh giới BOLA vs BFLA (`TC-AUTHZ-07`):** Role Injection tại `signup` và `mechanic_report` / `vehicle/location`.
