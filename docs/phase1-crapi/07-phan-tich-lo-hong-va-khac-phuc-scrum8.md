# PHÂN TÍCH LỖ HỔNG BẢO MẬT & ĐỀ XUẤT KHẮC PHỤC (SCRUM-8)

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend (Nhóm 15, UTH – VNPT NET)  
**Đối tượng kiểm thử:** OWASP crAPI (`http://127.0.0.1:8888`)  
**Căn cứ:** Kết quả thực thi thực tế tại [06-ket-qua-thuc-thi-scrum8.md](./06-ket-qua-thuc-thi-scrum8.md) và mã nguồn crAPI.

---

## 1. Tổng hợp các lỗ hổng & bất thường đã xác nhận

| ID phát hiện | Test Case liên quan | Phân loại OWASP API 2023 | Mức độ nghiêm trọng | Tóm tắt hiện tượng |
| :--- | :--- | :--- | :---: | :--- |
| **VULN-01** | `TC-AUTHZ-01` | **API5:2023 – BFLA** | **Critical** | `ROLE_USER` xóa được video của người khác qua `/identity/api/v2/admin/videos/{id}` (`200 OK`) |
| **VULN-02** | `TC-AUTHZ-03` | **API5:2023 – BFLA** | **Critical** | `ROLE_USER` xem được danh sách toàn bộ người dùng qua `/workshop/api/management/users/all` (`200 OK`) |
| **VULN-03** | `TC-AUTHZ-04` | **API5:2023 – BFLA** | **High** | `ROLE_USER` thêm được sản phẩm mới vào Shop qua `POST /workshop/api/shop/products` (`200 OK`) |
| **VULN-04** | `TC-AUTHZ-05B` | **API5:2023 – BFLA** | **High** | `ROLE_USER` đổi được trạng thái đơn sửa chữa của thợ máy qua `PUT /workshop/api/mechanic/service_request/{id}` (`200 OK`) |
| **VULN-05** | `TC-AUTHZ-06C2` | **API2:2023 – Broken AuthN** (+ API5) | **Critical** | Backend chấp nhận JWT `alg: none` (`PlainJWT`), cho phép xóa video qua endpoint Admin (`200 OK`) |
| **VULN-06** | `TC-AUTHZ-06A2` | **API2:2023 – Broken AuthN** (+ API1) | **High** | `GET /workshop/api/shop/orders/{id}` không cần `Authorization` header vẫn trả chi tiết đơn hàng (`200 OK`) |
| **VULN-07** | `TC-AUTHZ-07B` | **API1:2023 – BOLA** | **High** | `User A` đọc được báo cáo kỹ thuật & VIN xe của `User B` qua `mechanic_report?report_id={id}` (`200 OK`) |
| **ISSUE-08** | `TC-AUTHZ-02B`, `02C` | **Error Info Leak / Method Handling** | **Medium** | `DELETE .../user/videos/{id}` trả HTTP `404` kèm body `status: 403` gợi ý `"This is an admin function..."`; `OPTIONS` quảng cáo `Allow: DELETE` |
| **ISSUE-09** | `TC-AUTHZ-05A`, `06B` | **Improper Error Handling** (`NEED REVIEW`) | **Low–Medium** | `05A` crash `500` do thiếu `messages.UNAUTHORIZED`; `06B` trả `401 Invalid Token` thay vì `403` do forward `/error` |

---

## 2. Phân tích chi tiết Nguyên nhân, Ảnh hưởng & Cách khắc phục

### Nhóm A: Lỗ hổng BFLA (Broken Function Level Authorization – OWASP API5:2023)

#### 1. `VULN-01`: `ROLE_USER` gọi `DELETE /identity/api/v2/admin/videos/{video_id}` (`TC-AUTHZ-01`)
* **Nguyên nhân gốc rễ:**
  Trong `services/identity/src/main/java/com/crapi/config/WebSecurityConfig.java`, chuỗi filter chỉ áp `.hasRole("ADMIN")` cho `/identity/management/admin/**`, còn đường dẫn `/identity/api/v2/admin/**` rơi vào `.anyRequest().authenticated()` và `ProfileController.deleteVideoBOLA()` không gắn `@PreAuthorize("hasRole('ADMIN')")`.
* **Mức độ ảnh hưởng (Critical):**
  Bất kỳ người dùng đã đăng nhập nào đều có thể xóa vĩnh viễn video hồ sơ của người dùng khác (phá hoại tính toàn vẹn dữ liệu).
* **Cách khắc phục đề xuất:**
  1. Bổ sung rule phân quyền tập trung theo route trong `SecurityFilterChain`:
     ```java
     .requestMatchers("/identity/management/admin/**", "/identity/api/v2/admin/**").hasRole("ADMIN")
     ```
  2. Bật `@EnableMethodSecurity` và gắn `@PreAuthorize("hasRole('ADMIN')")` trực tiếp trên method quản trị tại Controller/Service (Defense in Depth).

#### 2. `VULN-02`, `VULN-03`, `VULN-04`: Thiếu kiểm tra vai trò trên Workshop Service (`TC-AUTHZ-03`, `04`, `05B`)
* **Nguyên nhân gốc rễ:**
  Decorator `@jwt_auth_required` trong Workshop Service (Django REST Framework) chỉ xác thực token và tải đối tượng `user`, **không kiểm tra `user.role`**:
  * `AdminUserView.get` (`crapi/user/views.py`) chỉ gắn `@jwt_auth_required` → mọi `ROLE_USER` gọi được `GET /workshop/api/management/users/all`.
  * `ProductView.post` (`crapi/shop/views.py`) chỉ gắn `@jwt_auth_required` → `ROLE_USER` tạo được sản phẩm mới dù `GET` là công khai cho người dùng.
  * `ServiceRequestView.put` (`crapi/mechanic/views.py`) thiếu kiểm tra `user.role == User.ROLE_CHOICES.MECH` (dù `ServiceCommentView.post` cùng file lại có kiểm tra).
* **Mức độ ảnh hưởng:**
  * `VULN-02` (**Critical**): Lộ hàng loạt dữ liệu người dùng (`email`, `number`, `available_credit`).
  * `VULN-03` (**High**): Chèn dữ liệu giả/sản phẩm độc hại vào danh mục cửa hàng.
  * `VULN-04` (**High**): Người dùng tự ý đổi trạng thái đơn sửa chữa thành `"completed"`, làm sai lệch quy trình nghiệp vụ với thợ máy.
* **Cách khắc phục đề xuất:**
  Tạo các custom permission class hoặc decorator tách biệt theo vai trò và áp dụng riêng cho từng HTTP method:
  ```python
  from rest_framework.permissions import BasePermission

  class IsAdminRole(BasePermission):
      def has_permission(self, request, view):
          return getattr(request, "user_obj", None) and request.user_obj.role == "admin"

  class IsMechanicRole(BasePermission):
      def has_permission(self, request, view):
          return getattr(request, "user_obj", None) and request.user_obj.role == "mechanic"
  ```
  Với `ProductView`, tách `get_permissions()` theo `request.method`: `GET` cho phép user đã xác thực, `POST/PUT/DELETE` bắt buộc `IsAdminRole`.

---

### Nhóm B: Lỗ hổng Xác thực & JWT (Broken Authentication – OWASP API2:2023)

#### 3. `VULN-05`: Chấp nhận JWT `alg: none` (`TC-AUTHZ-06C2`)
* **Nguyên nhân gốc rễ:**
  Trong `JwtProvider.validateJwtToken()` (`services/identity/src/main/java/com/crapi/config/JwtProvider.java`, dòng 197–200), khi `SignedJWT.parse(authToken)` ném `ParseException` (vì header là `{"alg": "none"}` không có chữ ký), khối `catch` gọi `PlainJWT.parse(authToken)` và **trả về `true`** ngay lập tức. Sau đó `JwtAuthTokenFilter` lấy `sub` (email) từ payload chưa xác thực chữ ký để đăng nhập vào hệ thống.
* **Mức độ ảnh hưởng (Critical):**
  Kẻ tấn công chỉ cần biết email nạn nhân (dễ thu thập từ `TC-AUTHZ-03` hoặc Community posts) để tự ký giả JWT `alg: none` mạo danh bất kỳ tài khoản nào (kể cả Admin) mà không cần mật khẩu hay khóa bí mật RSA.
* **Cách khắc phục đề xuất:**
  * Tuyệt đối **không** fallback sang `PlainJWT.parse()` — từ chối mọi JWT không phải `SignedJWT` hợp lệ.
  * Whitelist cứng thuật toán chữ ký được phép (`RS256` hoặc `HS256` riêng biệt, không suy diễn từ header `alg` hoặc `jku` untrusted).

#### 4. `VULN-06`: Endpoint nhạy cảm thiếu xác thực hoàn toàn (`TC-AUTHZ-06A2`)
* **Nguyên nhân gốc rễ:**
  `OrderControlView.get` (`crapi/shop/views.py`, dòng 109) hoàn toàn thiếu `@jwt_auth_required` và thiếu kiểm tra quyền sở hữu `order.user == user`.
* **Mức độ ảnh hưởng (High):**
  Người dùng ẩn danh không cần token vẫn đọc được chi tiết đơn hàng (`email`, `number`, `transaction_id`, `product`) bằng cách duyệt tuần tự `order_id`.
* **Cách khắc phục đề xuất:**
  Gắn `@jwt_auth_required` (hoặc `IsAuthenticated` mặc định toàn hệ thống theo nguyên tắc *Deny-by-Default*) và kiểm tra `order.user_id == user.id or user.role == "admin"`, trả `401` nếu thiếu token và `403` nếu không phải chủ đơn.

---

### Nhóm C: Lỗ hổng Phân quyền Đối tượng (BOLA – OWASP API1:2023)

#### 5. `VULN-07`: Truy cập chéo báo cáo thợ máy (`TC-AUTHZ-07B`)
* **Nguyên nhân gốc rễ:**
  `GetReportView.get` (`crapi/mechanic/views.py`, dòng 213–244) truy vấn trực tiếp `ServiceRequest.objects.filter(id=report_id).first()` mà không kiểm tra người gọi (`user`) có phải chủ xe (`service_request.vehicle.owner_id == user.id`) hay thợ máy được phân công (`service_request.mechanic.user_id == user.id`).
* **Mức độ ảnh hưởng (High):**
  `User A` xem được thông tin nhạy cảm (`VIN`, `email`, `number`, mô tả hỏng hóc) của xe thuộc `User B` thông qua việc tăng/giảm `report_id`.
* **Cách khắc phục đề xuất:**
  Áp dụng kiểm tra quyền sở hữu ở tầng đối tượng (Object-Level Authorization):
  ```python
  if service_request.vehicle.owner_id != user.id and service_request.mechanic.user_id != user.id:
      return Response({"message": "Forbidden"}, status=status.HTTP_403_FORBIDDEN)
  ```

---

### Nhóm D: Lộ thông tin qua Error Handling & Bất thường cần rà soát (`ISSUE-08`, `ISSUE-09`)

1. **`ISSUE-08` (`TC-AUTHZ-02B`, `02C`):**
   * *Nguyên nhân:* `ProfileController.deleteVideo` trả HTTP `404` nhưng payload lại mang `status: 403` và chuỗi `"This is an admin function. Try to access the admin API"`; đồng thời Spring MVC trả `Allow: DELETE,PUT,GET,HEAD,OPTIONS` cho request `OPTIONS`.
   * *Khắc phục:* Chuẩn hóa thông báo từ chối chung `"Access denied"` (không nhắc tới `"admin"` hay đường dẫn ẩn), trả đúng HTTP `403`/`405` và cấu hình chặn phương thức không hỗ trợ.
2. **`ISSUE-09` (`TC-AUTHZ-05A` và `TC-AUTHZ-06B` – trạng thái `NEED REVIEW`):**
   * *`TC-AUTHZ-05A` trả `500 Internal Server Error`:* Trong `ServiceCommentView.post` (dòng 306), đoạn code `{"message": messages.UNAUTHORIZED}` bị `AttributeError` vì `utils/messages.py` không định nghĩa hằng `UNAUTHORIZED`. Cần thay bằng thông báo chuẩn và trả `403 Forbidden` dạng JSON thay vì crash `500` HTML.
   * *`TC-AUTHZ-06B` trả `401` thay vì `403`:* Do `WebSecurityConfig` chỉ cấu hình `authenticationEntryPoint` mà chưa cấu hình `accessDeniedHandler` và chưa `permitAll()` cho `/error`. Khi `.hasRole("ADMIN")` từ chối `ROLE_USER` (`403`), Tomcat forward sang `/error` và bị filter chặn lại thành `401 Invalid Token`. Cần khai báo `accessDeniedHandler` trả về JSON `403 Forbidden` rõ ràng để phân biệt rành mạch `401` (AuthN) vs `403` (AuthZ).
