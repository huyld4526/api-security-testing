# BÁO CÁO KẾT QUẢ SPRINT & HƯỚNG DẪN BÀN GIAO CHO SCRUM-8

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend (Nhóm 15, UTH – VNPT NET)  
**Ngày hoàn thành:** 28/11/2026  

---

## 1. Checklist đối chiếu Acceptance Criteria (Jira)

| STT | Acceptance Criteria | Trạng thái | Hồ sơ / Minh chứng tương ứng |
| :---: | :--- | :---: | :--- |
| 1 | Hoàn thành tài liệu nghiên cứu Authorization | Hoàn thành | [01-nghien-cuu-authorization-va-bfla.md](./01-nghien-cuu-authorization-va-bfla.md) (Mục 1 & 3) |
| 2 | Phân biệt được Authentication và Authorization | Hoàn thành | [01-nghien-cuu-authorization-va-bfla.md](./01-nghien-cuu-authorization-va-bfla.md) (Mục 2) |
| 3 | Hiểu được nguyên nhân và ảnh hưởng của BFLA | Hoàn thành | [01-nghien-cuu-authorization-va-bfla.md](./01-nghien-cuu-authorization-va-bfla.md) (Mục 4, kèm dẫn chứng thực tế trong crAPI) |
| 4 | Xác định được các API cần kiểm thử trên crAPI | Hoàn thành | [02-danh-sach-api-phan-quyen-crapi.md](./02-danh-sach-api-phan-quyen-crapi.md) (21 endpoint / 3 microservice) |
| 5 | Test Case có đầy đủ điều kiện, dữ liệu đầu vào, các bước thực hiện và kết quả mong đợi | Hoàn thành | [03-bo-test-case-authorization-crapi.md](./03-bo-test-case-authorization-crapi.md) (`TC-AUTHZ-01` → `TC-AUTHZ-07`) |
| 6 | Đánh giá khả năng tự động hóa của từng Test Case | Hoàn thành | [04-phan-tich-kha-nang-tu-dong-hoa.md](./04-phan-tich-kha-nang-tu-dong-hoa.md) |
| 7 | Chuyển giao bộ Test Case cho thành viên phụ trách `SCRUM-8` | Sẵn sàng bàn giao | Bộ tài liệu + [N5.2_crAPI_AuthZ_BFLA.postman_collection.json](../../postman/N5.2_crAPI_AuthZ_BFLA.postman_collection.json) |
| 8 | Đính kèm tài liệu kết quả lên Jira | Thao tác trên Jira | Đính kèm các file tài liệu/link nhánh Git lên ticket Jira và `SCRUM-8` |
| 9 | Báo cáo kết quả cuối Sprint | Sẵn sàng | Dùng mẫu tại Mục 3 bên dưới |

---

## 2. Hướng dẫn chạy nhanh & Nội dung chuyển giao cho SCRUM-8

### 2.1. Hướng dẫn thực thi Postman / Newman (trên lab Docker crAPI)
1. Đảm bảo môi trường lab OWASP crAPI đang chạy tại `http://localhost:8888` (và MailHog tại `http://localhost:8025`). Nếu môi trường mới dựng chưa có tài khoản, Collection đã kèm sẵn 2 bước `00_Setup_Signup_User_A` và `00_Setup_Signup_User_B` để tự tạo `user_a@example.com` và `user_b@example.com`.
2. Import vào Postman 2 file:
   * Collection: `postman/N5.2_crAPI_AuthZ_BFLA.postman_collection.json`
   * Environment mẫu: `postman/N5.2_crAPI_Local.postman_environment.example.json` *(lưu thành bản `.postman_environment.json` cục bộ của bạn — đã được `.gitignore` chặn để không lộ mật khẩu/token lên Git)*.
3. Điền mật khẩu lab và các ID thực tế trên DB lab của bạn vào biến Environment:
   * `target_video_id`: ID video do `user_b@example.com` upload.
   * `own_video_id`: ID video do `user_a@example.com` upload.
   * `service_request_id` và `report_id`: ID phát sinh sau khi test tính năng `contact_mechanic`.
   * `order_id`: ID đơn hàng mẫu trong Workshop Shop.
4. Chạy tuần tự từ mục `00_Setup_Signup_User_A` → `00a_Setup_Login_User_A` (tự động lưu `{{jwt_token}}`) qua các request `TC-AUTHZ-01` → `TC-AUTHZ-07`, hoặc chạy bằng CLI:
   ```bash
   newman run postman/N5.2_crAPI_AuthZ_BFLA.postman_collection.json -e postman/N5.2_crAPI_Local.postman_environment.json
   ```
5. **Cách ghi nhận kết quả cho `SCRUM-8`:**
   * Các `pm.test(...)` trong Collection được viết theo **chuẩn bảo mật (kỳ vọng `401`/`403`)**.
   * Khi một case BFLA trên crAPI trả về `200 OK` (assertion báo FAIL), **đây là bằng chứng xác nhận có lỗ hổng trên crAPI** — hãy chụp ảnh Request/Response (nhớ che JWT token trước khi đưa lên Git/Jira) và log bug theo đúng phân loại:
     * **BFLA (API5:2023):** `TC-AUTHZ-01`, `03`, `04`, `05B`.
     * **Unauthenticated Access / JWT:** `TC-AUTHZ-06A2`, `06C2`.
     * **BOLA (API1:2023 – đối chiếu):** `TC-AUTHZ-07B`.
     * **An toàn / Chặn đúng quy định:** `TC-AUTHZ-06B` (`lockUser` trả `403`), `TC-AUTHZ-07A` (`signup` gán cứng `ROLE_USER`).

### 2.2. Tin nhắn bàn giao mẫu trên Jira / Nhóm chat
> Chào bạn phụ trách **SCRUM-8**, mình đã hoàn thành và đẩy toàn bộ tài liệu nghiên cứu Authorization/BFLA, danh sách 21 API phân quyền trên crAPI, bộ 7 Test Case (`TC-AUTHZ-01` → `TC-AUTHZ-07`), bảng phân tích tự động hóa cùng file Postman Collection + Environment mẫu lên nhánh `docs/scrum-authz-bfla`.
> 
> Khi test theo Collection, bạn chú ý **chỉ dùng dữ liệu lab localhost (`http://localhost:8888`)**, cập nhật các biến ID (`target_video_id`, `own_video_id`, `service_request_id`, `report_id`, `order_id`) theo DB máy bạn và **tách riêng lỗi BFLA (API5) với lỗi BOLA (API1) / Unauthenticated Access** khi lập báo cáo phát hiện nhé. Cần điều chỉnh payload hoặc endpoint nào cứ nhắn mình để đồng bộ ngay!

---

## 3. Mẫu báo cáo cuối Sprint (Bám sát Quy định Mục 10 của đề tài N5.2)

### A. Kết quả đã đạt được
* Hoàn thành tài liệu nghiên cứu cơ chế Authorization, phân biệt AuthN vs AuthZ và phân tích chi tiết lỗ hổng BFLA (kèm dẫn chứng cấu hình phân quyền thực tế trong `WebSecurityConfig.java` và `workshop/views.py` của OWASP crAPI).
* Lập danh sách 21 API trên 3 microservice (`/identity`, `/workshop`, `/community`) cần kiểm thử phân quyền.
* Thiết kế bộ 7 Test Case đầy đủ điều kiện, dữ liệu đầu vào, các bước thực hiện, kết quả mong đợi và đóng gói sẵn Postman Collection cho **SCRUM-8**.
* Đánh giá khả năng tự động hóa của từng Test Case theo công cụ **Postman/Newman**, **Jest + Axios** (Giai đoạn 2) và **OWASP ZAP**.

### B. Hai nội dung báo cáo bắt buộc của nhóm N5.2
1. **Kiến thức mới đã học được trong tuần:**
   * Phân biệt chính xác giữa **Authentication (`401`)** và **Authorization (`403`)**, cũng như cách Spring Security (`WebSecurityConfig`) và Django REST (`@jwt_auth_required`) tách rời bước xác thực với bước kiểm tra vai trò (`hasRole("ADMIN")`).
   * Hiểu rõ nguyên nhân gốc rễ gây ra **BFLA (API5:2023)**: chỉ đặt kiểm tra `.authenticated()` mà quên kiểm tra vai trò theo từng route/HTTP method, và phân biệt rạch ròi giữa **BFLA** (sai quyền chức năng) với **BOLA** (sai quyền sở hữu đối tượng).
2. **Kiến thức phối hợp với thành viên liên quan (`SCRUM-8`):**
   * Hiểu rõ quy trình tiếp nhận và thực thi bộ Test Case của thành viên phụ trách **SCRUM-8** qua Postman/Newman: nắm được cách truyền biến Collection/Environment (`{{base_url}}`, `{{jwt_token}}`), cách chuẩn bị dữ liệu điều kiện trước khi test (`video_id`, `service_request_id`), và cách phân loại chính xác mã lỗi OWASP (`API1` vs `API5`) để tổng hợp vào báo cáo lỗ hổng chung của nhóm.
