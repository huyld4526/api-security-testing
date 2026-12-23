# TÀI LIỆU NGHIÊN CỨU: AUTHORIZATION VÀ LỖ HỔNG BFLA (BROKEN FUNCTION LEVEL AUTHORIZATION)

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend  
**Nhóm thực hiện:** Nhóm 15 (UTH – VNPT NET)  
**Đối tượng phân tích:** Hệ thống lab OWASP crAPI  
**Tham chiếu chuẩn:** OWASP API Security Top 10 (2023)  
**Ngày hoàn thành:** 28/11/2026  

---

## 1. Cơ chế Authorization (Phân quyền) trong hệ thống API

### 1.1. Khái niệm
**Authorization (AuthZ – Phân quyền)** là bước kiểm soát sau khi xác thực, quyết định xem một chủ thể (người dùng, thiết bị, dịch vụ) **có được phép thực hiện một thao tác cụ thể** lên **một chức năng hoặc tài nguyên cụ thể** hay không.

Trong giao tiếp giữa **ứng dụng di động (Mobile App)** và **Backend API**, người dùng không tương tác trực tiếp với mã nguồn giao diện bị ẩn mà gửi trực tiếp các HTTP Request (`GET`, `POST`, `PUT`, `DELETE`, `PATCH`) kèm token đến REST/GraphQL endpoint. Do đó, mọi quyết định phân quyền bắt buộc phải được thực thi tập trung tại tầng API Backend.

### 1.2. Các mô hình phân quyền phổ biến
1. **RBAC (Role-Based Access Control – Theo vai trò):**
   * Quyền hạn gắn với vai trò (`user`, `mechanic`, `admin`); tài khoản được gán một hoặc nhiều vai trò.
   * Phù hợp kiểm soát quyền ở **cấp độ chức năng (Function Level)**, ví dụ: chỉ `ROLE_ADMIN` mới được gọi endpoint thêm sản phẩm hoặc xóa video của người khác.
2. **ABAC (Attribute-Based Access Control – Theo thuộc tính):**
   * Ra quyết định dựa trên thuộc tính của chủ thể (`user.id`, `user.department`), tài nguyên (`order.owner_id`, `vehicle.owner_id`) và ngữ cảnh (thời gian, địa chỉ mạng).
   * Đặc biệt quan trọng cho kiểm soát quyền ở **cấp độ đối tượng (Object Level)** như kiểm tra `resource.ownerId == currentUser.id`.
3. **ACL (Access Control List):**
   * Quy định trực tiếp danh sách tài khoản được phép Đọc/Ghi/Xóa trên từng đối tượng cụ thể.

### 1.3. Nguyên tắc cốt lõi của Authorization an toàn
* **Deny by Default (Mặc định từ chối):** Mọi endpoint không được khai báo công khai tường minh đều phải mặc định chặn truy cập.
* **Least Privilege (Đặc quyền tối thiểu):** Chỉ cấp đúng quyền cần thiết cho từng vai trò, không dùng một quyền chung cho cả API người dùng và API quản trị.
* **Kiểm tra hai tầng (Defense in Depth):**
  * *Tầng 1 – Function Level:* Vai trò hiện tại có được phép gọi API/chức năng này không?
  * *Tầng 2 – Object Level:* Đối tượng dữ liệu có ID truyền vào có thuộc quyền sở hữu/phạm vi của người dùng này không?
* **Không tin tưởng dữ liệu kiểm soát từ Client:** Không dựa vào việc ẩn nút bấm trên Mobile App hay nhận tham số `role`/`isAdmin` trực tiếp từ request body do người dùng gửi lên.

---

## 2. Phân biệt Authentication (AuthN) và Authorization (AuthZ)

| Tiêu chí | Authentication (Xác thực – AuthN) | Authorization (Phân quyền – AuthZ) |
| :--- | :--- | :--- |
| **Câu hỏi giải quyết** | **"Bạn là ai?"** (Who are you?) | **"Bạn được phép làm gì?"** (What are you allowed to do?) |
| **Vị trí trong luồng xử lý** | Diễn ra **trước** để xác minh danh tính. | Diễn ra **sau** khi danh tính đã được xác thực hợp lệ. |
| **Cơ sở kiểm tra** | Mật khẩu, OTP, khóa bí mật, chữ ký & thời hạn của JWT (`verifyJwtToken`). | Quyền/vai trò (`ROLE_ADMIN`, `ROLE_MECHANIC`, `ROLE_USER`), phạm vi (scope), quyền sở hữu tài nguyên (`user == order.user`). |
| **HTTP Status Code chuẩn** | `401 Unauthorized` (không có token, token sai, hết hạn). | `403 Forbidden` (đã xác thực danh tính hợp lệ nhưng không có quyền thực hiện chức năng/truy cập tài nguyên). |
| **Ví dụ trên crAPI** | Gửi `POST /identity/api/auth/login` để lấy JWT; hoặc gọi `GET /identity/api/v2/vehicle/vehicles` khi thiếu Header `Authorization` → bị trả `401`. | Dùng JWT hợp lệ của `ROLE_USER` gọi `POST /identity/management/admin/lockUser` → bị Spring Security chặn với `403 Forbidden`. |
| **Lỗ hổng OWASP API liên quan** | Broken Authentication (**API2:2023**). | BOLA (**API1:2023**) và **BFLA (API5:2023)**. |

> **Sai lầm phổ biến nhất:** Lập trình viên chỉ gắn bộ lọc "bắt buộc đăng nhập" (`isAuthenticated()` hoặc `@jwt_auth_required`) rồi mặc định coi như đã phân quyền xong. Khi đó hệ thống chặn được người lạ chưa đăng nhập (`401`), nhưng lại để lọt toàn bộ người dùng đã đăng nhập (`ROLE_USER`) sử dụng tự do các API chức năng của `ROLE_ADMIN` hoặc `ROLE_MECHANIC`.

---

## 3. Cơ chế phân quyền người dùng trên hệ thống OWASP crAPI

Qua phân tích kiến trúc và mã nguồn chính thức của OWASP crAPI, hệ thống gồm 3 nhóm microservice chính đứng sau Web/Gateway (`http://localhost:8888`):

### 3.1. Các vai trò (Roles) trong crAPI
Theo định nghĩa tại `services/identity/.../enums/ERole.java`:
1. **`ROLE_USER` (tên claim JWT: `"user"`):** Vai trò mặc định gán cho người dùng khi đăng ký tại `POST /identity/api/auth/signup` (`UserRegistrationServiceImpl.java` gán cứng `ERole.ROLE_USER`). Được phép quản lý xe, video cá nhân, đăng bài cộng đồng, mua hàng và liên hệ thợ máy.
2. **`ROLE_MECHANIC` (tên claim JWT: `"mechanic"`):** Vai trò dành cho thợ sửa xe đăng ký qua `POST /workshop/api/mechanic/signup`, xử lý yêu cầu dịch vụ và bình luận kỹ thuật.
3. **`ROLE_ADMIN` (tên claim JWT: `"admin"`):** Vai trò quản trị hệ thống, có quyền khóa tài khoản, quản trị video người dùng, quản lý danh mục sản phẩm và xem toàn bộ người dùng.
4. **`ROLE_PREDEFINE` (tên claim JWT: `"predefined"`):** Vai trò hệ thống định nghĩa sẵn.

### 3.2. Cách crAPI thực thi xác thực & phân quyền trên từng Microservice

1. **Identity Service (`/identity/...` – Java / Spring Boot):**
   * Khi đăng nhập, `JwtProvider.java` tạo JWT (RS256) chứa claim `sub` (email) và `role` (tên role).
   * Bộ lọc `JwtAuthTokenFilter.java` lấy JWT từ Header `Authorization: Bearer <token>`, xác thực token và tải `UserDetails` (kèm danh sách quyền `ROLE_*`) từ CSDL PostgreSQL vào `SecurityContextHolder`.
   * **Cấu hình phân quyền tại `WebSecurityConfig.java`:**
     * Mở công khai (`permitAll()`): `/identity/api/auth/**`, `/identity/health_check`, `/identity/api/v2/user/dashboard`, `/identity/management/user/**`.
     * Giới hạn đúng vai trò Admin (`hasRole("ADMIN")`): **`/identity/management/admin/**`**.
     * Các endpoint còn lại (bao gồm **`/identity/api/v2/admin/videos/{video_id}`**): chỉ cấu hình `.anyRequest().authenticated()` → **thiếu kiểm tra vai trò `ADMIN`**.

2. **Workshop Service (`/workshop/api/...` – Python / Django REST Framework):**
   * Sử dụng decorator `@jwt_auth_required` (`services/workshop/utils/jwt.py`): gửi token sang Identity `/identity/api/auth/verify`; nếu trả `200 OK`, dịch vụ giải mã payload JWT để tìm `User` trong DB và truyền vào hàm xử lý.
   * **Điểm yếu cốt lõi:** Decorator `@jwt_auth_required` chỉ xác thực danh tính (`Authentication`), **không kiểm tra `user.role`**. Chỉ có rất ít view tự kiểm tra thủ công (ví dụ `ServiceCommentView.post` kiểm tra `user.role != User.ROLE_CHOICES.MECH`); các chức năng quản trị như `AdminUserView` (`/workshop/api/management/users/all`) hay `ProductView.post` (`/workshop/api/shop/products`) hoàn toàn bỏ qua bước kiểm tra vai trò. Thậm chí một số endpoint (`OrderControlView.get`, `ServiceRequestView.get`) còn thiếu cả `@jwt_auth_required`.

3. **Community Service (`/community/api/...` – Go):**
   * Xác thực người dùng cho diễn đàn bài viết/bình luận và quản lý mã giảm giá; tồn tại rủi ro lộ dữ liệu nội bộ (Excessive Data Exposure) giúp kẻ tấn công thu thập thông tin phục vụ leo thang khai thác.

---

## 4. Nghiên cứu lỗ hổng Broken Function Level Authorization (BFLA)

### 4.1. Định nghĩa
**Broken Function Level Authorization (BFLA)** — xếp hạng **API5:2023** trong *OWASP API Security Top 10 (2023)* — là lỗ hổng xảy ra khi hệ thống **không thực thi hoặc thực thi sai cơ chế kiểm tra quyền ở cấp độ chức năng (API endpoint / HTTP method)**. Lỗi này cho phép người dùng ở vai trò thấp hơn (hoặc chưa được cấp quyền) thực thi các chức năng đặc quyền thuộc về quản trị viên (`ROLE_ADMIN`) hoặc vai trò nghiệp vụ khác (`ROLE_MECHANIC`).

### 4.2. Phân biệt BFLA với BOLA
* **BOLA (API1:2023 – Broken Object Level Authorization):** Sai phạm ở **dữ liệu/đối tượng**. Người dùng *được phép* dùng chức năng đó, nhưng lại thao tác lên đối tượng của người khác (ví dụ User A xem báo cáo sửa chữa `report_id` của User B hoặc vị trí xe `vehicle_id` của User B).
* **BFLA (API5:2023 – Broken Function Level Authorization):** Sai phạm ở **chức năng/hành động**. Người dùng *hoàn toàn không được phép* gọi API chức năng đó dựa trên vai trò của mình (ví dụ User thường gọi `DELETE /identity/api/v2/admin/videos/{id}`, `GET /workshop/api/management/users/all`, hoặc `POST /workshop/api/shop/products`).

### 4.3. Nguyên nhân gây ra BFLA (kèm dẫn chứng thực tế trên crAPI)
1. **Chỉ cấu hình Authentication mà quên Authorization ở Router/Filter:**
   * *Dẫn chứng trên crAPI:* `WebSecurityConfig.java` chỉ bảo vệ `/identity/management/admin/**` bằng `.hasRole("ADMIN")`, còn `/identity/api/v2/admin/videos/{video_id}` rơi vào `.anyRequest().authenticated()`. Tương tự, `AdminUserView` và `ProductView.post` ở Workshop Service chỉ gắn `@jwt_auth_required`.
2. **Ẩn tính năng trên giao diện (Security through Obscurity):**
   * Mobile App hoặc Web chỉ hiển thị menu Quản trị / Thợ máy khi token có role tương ứng, nhưng Backend vẫn mở toang endpoint cho bất kỳ ai gửi HTTP Request trực tiếp.
3. **Cấu trúc API đối xứng, dễ đoán:**
   * Route người dùng `/identity/api/v2/user/videos/{id}` và route quản trị `/identity/api/v2/admin/videos/{id}` chỉ khác đúng một đoạn tiền tố `/user/` ↔ `/admin/`. Hơn nữa, khi user thường gọi `DELETE /identity/api/v2/user/videos/{id}`, crAPI trả `403` kèm thông báo *"This is an admin function"* (gợi ý trực tiếp cho kẻ tấn công dò sang `/admin/`).
4. **Thiếu kiểm tra phân quyền theo từng HTTP Method:**
   * Cùng một đường dẫn `/workshop/api/shop/products`, `GET` cho phép mọi user xem danh sách sản phẩm là hợp lệ, nhưng `POST` (tạo sản phẩm mới) lẽ ra chỉ dành cho `ADMIN` lại dùng chung mức kiểm tra quyền với `GET`.

### 4.4. Ảnh hưởng (Impact) của lỗ hổng BFLA
* **Leo thang đặc quyền chức năng (Privilege Escalation):** Tài khoản `ROLE_USER` thông thường thực hiện được hành vi của `ROLE_ADMIN` hoặc `ROLE_MECHANIC`.
* **Phá hoại hoặc làm sai lệch dữ liệu hệ thống:** Xóa video/tài nguyên của bất kỳ người dùng nào khác (Challenge 7 trên crAPI), tự ý thêm/thay đổi sản phẩm kinh doanh, sửa trạng thái đơn sửa chữa của thợ máy.
* **Rò rỉ dữ liệu diện rộng:** Gọi các API tổng hợp dành cho quản trị (`GET /workshop/api/management/users/all`) để trích xuất thông tin toàn bộ người dùng trong hệ thống.
* **Mất an toàn chuỗi nghiệp vụ trên Mobile Backend:** Kẻ tấn công chỉ cần lấy JWT từ luồng đăng nhập của Mobile App (qua proxy như ZAP/Burp) rồi gọi trực tiếp các chức năng quản trị bỏ qua hoàn toàn ứng dụng di động.

### 4.5. Phương pháp khắc phục & Phòng ngừa (Remediation)
1. **Áp dụng chính sách Deny-by-Default tập trung:**
   * Ở Spring Security (Java), cấu hình rõ ràng từng nhóm route theo role ngay trong `SecurityFilterChain`, kết hợp `@EnableMethodSecurity` và `@PreAuthorize("hasRole('ADMIN')")` ở từng phương thức nhạy cảm.
   * Ở Django REST Framework (Python), tạo custom permission class kế thừa `BasePermission` (ví dụ `IsAdminRole`, `IsMechanicRole`) thay vì chỉ dùng decorator xác thực JWT chung chung.
2. **Tách biệt quyền theo từng HTTP Method:** Không dùng một mức quyền chung cho cả `GET` (đọc) và `POST`/`PUT`/`DELETE` (ghi/xóa) trên cùng một endpoint.
3. **Chuẩn hóa thông báo lỗi:** Khi từ chối truy cập (`403 Forbidden`), trả về thông báo chung (ví dụ `"Access denied"`), không gợi ý tên vai trò nội bộ hay đường dẫn API quản trị khác.
4. **Đưa kiểm thử ma trận Role × Endpoint vào quy trình tự động:** Mọi API dành cho `ADMIN` hoặc `MECHANIC` phải được kiểm thử hồi quy tự động với token của `USER` và yêu cầu không token để đảm bảo luôn trả về `403`/`401`.
