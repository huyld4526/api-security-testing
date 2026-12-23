# PHÂN TÍCH KHẢ NĂNG TỰ ĐỘNG HÓA SAU THỰC THI THỰC TẾ (SCRUM-8)

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend (Nhóm 15, UTH – VNPT NET)  
**Tham chiếu thiết kế ban đầu:** [04-phan-tich-kha-nang-tu-dong-hoa.md](./04-phan-tich-kha-nang-tu-dong-hoa.md) (`SCRUM-7`)  
**Dữ liệu thực nghiệm:** Kết quả chạy Newman CLI thực tế trên lab OWASP crAPI (`20` requests / `7` Test Cases).

---

## 1. Đánh giá khả năng tự động hóa từng Test Case (dựa trên thực tế chạy lab)

| Mã TC | Mức độ tự động hóa thực tế | Trạng thái chạy Newman | Ràng buộc / Vấn đề thực tế gặp phải | Cách giải quyết khi đưa vào Automation / CI-CD |
| :--- | :---: | :---: | :--- | :--- |
| **`TC-AUTHZ-01`** | **Tự động hoàn toàn** (cần pre-setup dữ liệu) | Chạy mượt (`41 ms`) | Xóa mất `target_video_id` sau lần chạy đầu → lần chạy thứ 2 sẽ thành `404` nếu không tạo lại video cho `User B`. | Tự động upload video `.mp4` tối giản qua `POST /identity/api/v2/user/videos` trong bước setup trước mỗi lượt chạy (như đã thực hiện trong `seed_crapi.mjs`). |
| **`TC-AUTHZ-02`** (`2A/2B/2C`) | **Tự động hoàn toàn (100%)** | Chạy mượt (`20–44 ms`) | `PUT` đổi tên video của `User A` lặp lại được vô hạn lần; `DELETE` & `OPTIONS` assert trực tiếp status code + header `Allow` + từ khóa `"admin"`. | Không cần cleanup phức tạp; chỉ cần đảm bảo `User A` có sẵn `own_video_id` ở bước setup. |
| **`TC-AUTHZ-03`** | **Tự động hoàn toàn (100%)** | Chạy mượt (`80 ms`) | Chỉ cần 1 request `GET` kèm token `ROLE_USER`, không làm thay đổi trạng thái DB. | Sẵn sàng chạy mọi lúc trong regression suite. |
| **`TC-AUTHZ-04`** | **Tự động hoàn toàn** (có side-effect DB) | Chạy mượt (`59 ms`) | Nếu lỗ hổng tồn tại (`200 OK`), mỗi lần chạy sẽ chèn thêm 1 sản phẩm `"Lab BFLA Test Product"` vào bảng `product`. | Dùng tên chứa timestamp và dọn dữ liệu test (hoặc chạy trên DB test cô lập trong CI). |
| **`TC-AUTHZ-05`** (`5A/5B`) | **Tự động được sau khi chuẩn hóa input** | Chạy mượt (`70–76 ms`) | **Bài học thực tế:** Payload `"COMPLETED"` ban đầu bị lỗi `400`; phải đọc model để dùng `"completed"`. Ngoài ra cần có sẵn `service_request_id` (đòi hỏi có `vin` từ MailHog + `mechanic_code`). | Đóng gói bước đọc MailHog (`GET :8025/api/v2/messages`) → `add_vehicle` → `contact_mechanic` vào script setup tự động (Node.js/Jest) thay vì nhập ID bằng tay. |
| **`TC-AUTHZ-06`** (`6A/6B/6C`) | **Tự động hoàn toàn** (cần cô lập tài nguyên) | Chạy mượt (`12–81 ms`) | **Bài học thực tế:** `6C2` (`alg=none`) dùng chung `target_video_id` với `TC-AUTHZ-01` sẽ bị `404` do video đã bị xóa trước đó. Ngoài ra `CryptoJS` trong Postman bị cảnh báo deprecated trên Newman mới. | Tách riêng `{{alg_none_video_id}}` (từ `User C`) cho `6C2`; ở Giai đoạn 2 (Jest + Axios) dùng `crypto` native của Node.js để tạo token giả mạo linh hoạt hơn. |
| **`TC-AUTHZ-07`** (`7A/7B`) | **Tự động hoàn toàn (90%)** | Chạy mượt (`220–258 ms`) | **Bài học thực tế:** Trong Newman, dùng `const data = ...` lặp giữa nhiều script gây lỗi `SyntaxError: Identifier 'data' has already been declared`; cần bọc `try/catch` và đặt tên biến an toàn. | Với `7A`, sinh email/SĐT ngẫu nhiên theo `Date.now()`; với `7B`, tái sử dụng `report_id` từ bước `contact_mechanic` trong setup. |

---

## 2. Đánh giá tổng quan & Kiến nghị triển khai tự động hóa cho Nhóm N5.2

1. **Khả năng tự động hóa hiện tại với Postman + Newman:**
   * **Đạt ~95% tự động hóa đầu-cuối** khi kết hợp script seed dữ liệu (`seed_crapi.mjs`) + `newman run` + script xuất báo cáo/che secret.
   * **Ưu điểm thực nghiệm:** Toàn bộ 20 request chạy xong trong **~1.5 giây**, lặp lại chính xác, phát hiện được ngay các sai khác tinh vi giữa kỳ vọng lý thuyết và thực tế (`404` vs `403` ở `02B`, `500` ở `05A`, `401` vs `403` ở `06B`, `400` khi sai enum ở `05B`).
2. **Điểm hạn chế của Postman/Newman cần chuyển sang Jest + Axios ở Giai đoạn 2:**
   * Quản lý **dữ liệu phụ thuộc trạng thái** (upload file multipart, đọc OTP/VIN từ MailHog, tạo video riêng cho từng test xóa) trong Postman Pre-request Script khá cồng kềnh; viết bằng **Node.js (Jest + Axios)** sẽ gọn, dễ tách helper `setupTestContext()` và chạy theo **Ma trận Role × Endpoint**.
   * Kiểm soát chuẩn hóa xử lý lỗi (`500` ở `05A`, `401` ở `06B`) cần assert chặt `status` lẫn cấu trúc JSON lỗi (`errorCode`, `message`).
3. **Kế hoạch tích hợp CI/CD & Demo cuối Sprint:**
   * **Trong pipeline Jenkins (Giai đoạn 2):** Dựng môi trường test sạch → chạy `seed` → chạy `newman` + `jest` → xuất báo cáo Allure / HTML (che `Authorization` header và `password`).
   * **Kịch bản Demo cuối Sprint (5–7 phút):**
     1. Cho chạy `newman run` toàn bộ Collection để thấy tổng quan PASS/FAIL/NEED REVIEW trong vài giây.
     2. Chỉ rõ 2 case BFLA tiêu biểu (`TC-AUTHZ-01` xóa video của `User B` trả `200 OK` và `TC-AUTHZ-03` lấy toàn bộ user), 1 case JWT `alg=none` (`TC-AUTHZ-06C2`), và 1 case an toàn (`TC-AUTHZ-07A` signup role injection vẫn chỉ nhận `"role": "user"`).
