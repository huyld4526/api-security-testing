# PHÂN TÍCH KHẢ NĂNG TỰ ĐỘNG HÓA CÁC TEST CASE AUTHORIZATION

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend  
**Nhóm thực hiện:** Nhóm 15 (UTH – VNPT NET)  
**Công cụ mục tiêu theo kế hoạch N5.2:** Postman, Newman (CLI), JavaScript + Jest + Axios, OWASP ZAP, Jenkins, SonarQube, OWASP Dependency-Check, Allure Report  
**Bàn giao phối hợp:** Thành viên phụ trách **SCRUM-8**

---

## 1. Bộ tiêu chí đánh giá khả năng tự động hóa

Mỗi Test Case trong bộ `TC-AUTHZ-01` → `TC-AUTHZ-07` được chấm theo 4 tiêu chí thực nghiệm:
1. **Tính xác định (Determinism):** Kết quả đúng/sai có kiểm chứng rõ ràng bằng HTTP Status Code (`401`/`403` vs `200`) và cấu trúc JSON không?
2. **Độ phức tạp dữ liệu đầu vào (Test Data Setup):** Có cần chuẩn bị tài nguyên động (`video_id`, `service_request_id`, `order_id`, `report_id`) hay thao tác sửa chuỗi JWT ở runtime không?
3. **Khả năng chạy Headless trên CI/CD (Newman / Jest):** Có chạy hoàn toàn bằng dòng lệnh mà không cần tương tác UI (Web/MailHog) không?
4. **Giá trị kiểm thử hồi quy (Regression Value):** Mức độ cần thiết khi chuyển sang Giai đoạn 2 (Backend Spring Boot tự xây dựng).

---

## 2. Bảng đánh giá khả năng tự động hóa từng Test Case

| Mã TC | Nội dung kiểm thử chính | Mức độ khả thi | Công cụ phù hợp nhất | Điều kiện dữ liệu & Tiền xử lý cần thiết | Ưu tiên Automation |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **`TC-AUTHZ-01`** | `ROLE_USER` xóa video qua `DELETE .../admin/videos/{id}` | **Cao (95%)** | **Postman + Newman** / **Jest + Axios** | Cần tạo/upload sẵn video của `User B` qua `POST .../user/videos` (multipart file `.mp4` nhỏ) để lấy `target_video_id` động trước khi test xóa. | **P1 (Bắt buộc)** |
| **`TC-AUTHZ-02`** | Method Tampering (`PUT`/`DELETE`/`OPTIONS`) & kiểm tra rò rỉ gợi ý `/admin/` | **Cao (100%)** | **Postman + Newman** / **Jest + Axios** | Dùng chung `own_video_id` của `User A`; assert status `403`/`405` và assert response body không chứa cụm `"admin"` / `"/admin/"`. | **P1 (Bắt buộc)** |
| **`TC-AUTHZ-03`** | `ROLE_USER` gọi `GET /workshop/api/management/users/all` | **Cao (100%)** | **Postman + Newman** / **Jest + Axios** | Không cần tạo tài nguyên trước; chỉ cần login lấy `jwt_token` của `User A` và assert status `403`. | **P1 (Bắt buộc)** |
| **`TC-AUTHZ-04`** | `ROLE_USER` gọi `POST /workshop/api/shop/products` | **Cao (95%)** | **Postman + Newman** / **Jest + Axios** | Gửi JSON payload cố định; lưu ý có side-effect thêm bản ghi vào DB nếu bị lỗi BFLA → nên dùng tên sản phẩm có prefix test để dọn dẹp sau khi chạy. | **P1 (Bắt buộc)** |
| **`TC-AUTHZ-05`** | `ROLE_USER` gọi API của `ROLE_MECHANIC` (`POST .../comment`, `PUT .../service_request/{id}`) | **Trung bình – Cao (85%)** | **Jest + Axios** / **Newman** | Cần có `service_request_id` hợp lệ (tạo tự động trước bằng `POST /workshop/api/merchant/contact_mechanic` kèm VIN xe của user). | **P2 (Nên làm)** |
| **`TC-AUTHZ-06`** | Thiếu token (`6A1/6A2`), đối chứng `lockUser` (`6B`), JWT giả mạo/alg `none` (`6C1/6C2`) | **Cao (95%)** | **Jest + Axios** *(vượt trội cho `6C`)* / **Postman + Newman** | Case `6A` & `6B` chạy thẳng không cần setup phức tạp. Case `6C1/6C2` cần helper JS encode/sửa Base64Url phần header & payload JWT trong `Pre-request Script` hoặc hàm helper Jest. | **P1 (Bắt buộc)** |
| **`TC-AUTHZ-07`** | Role Injection khi `signup` (`7A`) & đối chiếu BOLA `mechanic_report` (`7B`) | **Trung bình (75%)** | **Jest + Axios** / **Newman** | Case `7A` cần sinh email ngẫu nhiên theo timestamp (`role_inject_${ts}@example.com`) rồi gọi `/login` kiểm tra claim `role` trong JWT. Case `7B` cần `report_id` của `User B`. | **P2 (Nên làm)** |

---

## 3. Phân tích lựa chọn công cụ theo 2 giai đoạn của N5.2

### 3.1. Giai đoạn 1 (Tuần 6–10 trên OWASP crAPI): Postman + Newman & OWASP ZAP
* **Postman + Newman (triển khai ngay cùng `SCRUM-8`):**
  * **Ưu điểm:** Dùng chung cấu trúc biến `{{base_url}}`, `{{jwt_token}}`, dễ viết assertion bằng JavaScript (`pm.test(...)`), chạy CLI qua `newman run` và xuất báo cáo nhanh phục vụ kiểm thử thủ công lẫn bán tự động.
  * **Giới hạn:** Việc xử lý luồng đa bước phụ thuộc DB (upload file video tạo `target_video_id`, tạo `service_request_id`, dọn dữ liệu rác sau test) khi viết trong Postman Pre-request Script dễ dài dòng và khó tái sử dụng.
* **OWASP ZAP:**
  * Dùng hiệu quả để **rà soát tự động các endpoint ẩn/chưa liệt kê** (nhập OpenAPI spec `crapi-openapi-spec.json` hoặc Spider) và quét các lỗ hổng cấu hình (CORS, thiếu Security Headers).
  * **Không thay thế được Test Case BFLA:** Máy quét tự động không tự phân biệt được logic nghiệp vụ rằng `/workshop/api/shop/products` được `GET` nhưng cấm `POST` đối với `ROLE_USER`. Vì vậy **cần kết hợp** bộ Test Case Postman/Newman với ZAP (ví dụ chạy Postman Collection qua proxy của ZAP để ZAP thu thập đủ request/token hợp lệ).

### 3.2. Giai đoạn 2 (Tuần 15–16 trên Spring Boot Backend tự dựng): Jest + Axios + Jenkins + Allure
* Khi chuyển sang Backend Spring Boot do nhóm tự phát triển (`Authentication`, `User`, `Product`, `Order`, `Admin`), **toàn bộ 7 kịch bản trên đạt độ tự động hóa gần 100%** với **Jest + Axios** nhờ các lợi thế:
  1. **Kiểm thử theo Ma trận Role × Endpoint (Data-Driven Testing):** Chỉ cần định nghĩa một mảng cấu trúc gồm `[method, url, allowedRoles, samplePayload]`, Jest tự động lặp qua toàn bộ tài khoản (`anonymous`, `ROLE_USER`, `ROLE_ADMIN`) để kiểm chứng mọi quyền trái phép đều trả `401`/`403`.
  2. **Thao tác JWT linh hoạt:** Dễ dàng tạo JWT hết hạn, sai chữ ký, đổi `"role"`, hay `alg: none` bằng Node.js mà không bị giới hạn như sandbox của Postman.
  3. **Tích hợp CI/CD Jenkins & Allure Report:** Mỗi Pull Request hoặc build trên Jenkins tự chạy `newman` + `jest` (cùng `SonarQube` và `OWASP Dependency-Check`), hiển thị báo cáo pass/fail trực quan trước và sau khi vá lỗ hổng ở Tuần 16.

---

## 4. Rủi ro khi tự động hóa & Cách phòng tránh

1. **Rủi ro dữ liệu phụ thuộc trạng thái (Test Coupling):**
   * Nếu `TC-AUTHZ-01` xóa mất video `id=2` trên một crAPI chưa vá, lần chạy thứ 2 sẽ nhận `404 Not Found` thay vì `200 OK`, làm sai lệch kết quả.
   * **Cách xử lý:** Luôn chạy bước setup tạo/upload tài nguyên test mới ở đầu suite hoặc dùng biến môi trường cập nhật động.
2. **Rò rỉ thông tin xác thực lên GitHub:**
   * Không bao giờ export Collection hoặc Environment có chứa `jwt_token` thật hay mật khẩu thật lên repository. Chỉ commit file Collection dùng biến và file `.postman_environment.example.json` có giá trị mẫu/placeholder.
3. **Ngộ nhận trạng thái PASS/FAIL trên môi trường lab cố tình lỗi:**
   * Trên OWASP crAPI, các assertion viết theo **chuẩn bảo mật (kỳ vọng `403`/`401`)** sẽ báo **FAIL** khi chạy (vì crAPI trả `200 OK`). Cần ghi chú rõ trong báo cáo cho `SCRUM-8` rằng *"Assertion FAIL trên crAPI = Xác nhận phát hiện lỗ hổng BFLA"*; chỉ khi chuyển sang bản đã vá ở Giai đoạn 2 thì toàn bộ bộ test mới chuyển sang **PASS** hoàn toàn.
