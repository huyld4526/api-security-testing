# BỘ TEST CASE KIỂM THỬ BẢO MẬT BOLA TRÊN OWASP crAPI

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend
**Task Jira:** SCRUM-9 – Nghiên cứu và thiết kế Test Case BOLA
**Người thiết kế:** [Nguyễn Trường An]
**Môi trường kiểm thử:** OWASP crAPI (Docker local tại http://localhost:8888)
**Tham chiếu chuẩn:** OWASP API Security Top 10 (2023) – API1:2023 Broken Object Level Authorization
**Bàn giao thực thi & phối hợp:** Thành viên phụ trách Jira SCRUM-10
**Tài liệu liên quan:** `02-danh-sach-api-phan-quyen-crapi.md`, `03-bo-test-case-authorization-crapi.md`, `09-nghien-cuu-bola-crapi.md`

> **Phạm vi:** Chỉ kiểm thử trên lab Docker crAPI cục bộ do nhóm triển khai. Tuyệt đối không quét endpoint công khai hay hệ thống thật của VNPT.

---

## Quy ước đánh giá

Bộ test case dùng cùng quy ước với tài liệu 03.

- **Kết quả mong đợi (Expected Result – Chuẩn bảo mật):** hành vi mà một API an toàn phải thực thi, ví dụ trả về 403 Forbidden hoặc 404 Not Found và không làm lộ hay thay đổi dữ liệu của người khác.
- **Hành vi dự kiến trên crAPI:** dựa trên tài liệu 02 và danh sách thử thách công khai của crAPI. **Chưa được thực thi.** Thành viên SCRUM-10 xác nhận khi chạy và ghi kết quả thực tế.
- **Đánh giá kết quả:**

| Kết quả | Điều kiện |
|---|---|
| PASS | Server từ chối, không trả về và không thay đổi dữ liệu của User B. |
| FAIL (Confirmed Vulnerability) | Server trả về hoặc thay đổi được dữ liệu của User B. |
| NEED REVIEW | Phản hồi bất thường: lỗi 5xx, lộ một phần dữ liệu, mã trạng thái không nhất quán. |

Với crAPI, kết quả FAIL nghĩa là test case phát hiện đúng lỗ hổng, không phải test case bị lỗi.

---

## Phạm vi và tránh trùng lặp với SCRUM-7/8

| Đối tượng | Endpoint | Đã kiểm thử ở đâu | Xử lý trong SCRUM-9 |
|---|---|---|---|
| Báo cáo thợ máy | `GET /workshop/api/mechanic/mechanic_report?report_id={id}` | TC-AUTHZ-07B (FAIL – BOLA) | **Không thiết kế lại.** Chỉ tham chiếu. |
| Chi tiết đơn hàng – không token | `GET /workshop/api/shop/orders/{order_id}` | TC-AUTHZ-06A2 (FAIL – Unauthenticated Access) | Kiểm thử phần còn thiếu: **có token của User A nhưng đơn của User B** (TC-BOLA-02). |
| Vị trí GPS xe | `GET /identity/api/v2/vehicle/{vehicle_id}/location` | Có trong tài liệu 02 (STT 11), chưa thực thi | TC-BOLA-01 |
| Trả hàng | `POST /workshop/api/shop/orders/return_order` | Có trong tài liệu 02 (STT 16), chưa thực thi | TC-BOLA-04 (case đối chứng) |
| Video người dùng | `PUT /identity/api/v2/user/videos/{video_id}` | TC-AUTHZ-02A chỉ dùng video **của chính mình** | TC-BOLA-05 (video **của người khác**) |

---

## Tổng quan 6 Test Case

| Mã TC | Tên Test Case | Endpoint trọng tâm | Phân loại OWASP | Mức độ | Loại |
|---|---|---|---|---|---|
| TC-BOLA-01 | User A xem vị trí GPS xe của User B | `GET /identity/api/v2/vehicle/{vehicle_id}/location` | API1:2023 – BOLA (Challenge 1) | Critical | Phát hiện lỗ hổng |
| TC-BOLA-02 | User A xem chi tiết đơn hàng của User B khi có token | `GET /workshop/api/shop/orders/{order_id}` | API1:2023 – BOLA | High | Phát hiện lỗ hổng |
| TC-BOLA-03 | User A sửa đơn hàng của User B | `PUT /workshop/api/shop/orders/{order_id}` | API1:2023 – BOLA (thao tác ghi) | High | Phát hiện lỗ hổng – cần xác minh endpoint |
| TC-BOLA-04 | User A trả hàng đơn của User B | `POST /workshop/api/shop/orders/return_order` | API1:2023 – BOLA | Medium | Đối chứng (dự kiến PASS) |
| TC-BOLA-05 | User A đọc và sửa video của User B | `GET`, `PUT /identity/api/v2/user/videos/{video_id}` | API1:2023 – BOLA | Medium | Đối chứng (dự kiến PASS) |
| TC-BOLA-06 | So sánh phản hồi giữa ID không tồn tại và ID của người khác | `vehicle/{id}/location`, `orders/{id}` | API1:2023 – BOLA (dò tìm đối tượng) | Medium | Phát hiện rò rỉ thông tin |

Hai test case đối chứng (04, 05) giúp chứng minh crAPI **có** kiểm tra quyền sở hữu ở một số endpoint, từ đó làm rõ lỗ hổng ở các endpoint còn lại là do kiểm soát **không đồng nhất**.

---

## Biến Postman dùng chung

| Biến | Ý nghĩa | Nguồn |
|---|---|---|
| `{{base_url}}` | `http://localhost:8888` | Environment hiện có |
| `{{jwt_token}}` | Token User A (`user_a@example.com`, ROLE_USER) | Giống tài liệu 03 |
| `{{user_b_jwt_token}}` | Token User B (`user_b@example.com`, ROLE_USER) | Giống tài liệu 03 |
| `{{own_vehicle_id}}` | vehicle_id của User A | Mới – lấy từ `GET /identity/api/v2/vehicle/vehicles` bằng token A |
| `{{vehicle_id_b}}` | vehicle_id của User B | Mới – lấy từ `GET /identity/api/v2/vehicle/vehicles` bằng token B, hoặc từ bài viết cộng đồng |
| `{{order_id_a}}` | Đơn hàng của User A | Mới |
| `{{order_id_b}}` | Đơn hàng của User B | Mới |
| `{{video_id_b}}` | Video của User B | Có thể dùng chung `{{target_video_id}}` của tài liệu 03 |

Các biến mới chỉ thêm vào file environment trên máy cá nhân. Không commit token, mật khẩu hay ID thật lên Git.

---

## Chi tiết từng Test Case

### TC-BOLA-01: User A xem vị trí GPS xe của User B

**Mục tiêu:** Kiểm tra Identity Service có đối chiếu chủ sở hữu xe với người gọi API khi trả về vị trí GPS hay không.
**Tham chiếu:** OWASP API1:2023 – BOLA (crAPI Challenge 1).
**Mức độ ưu tiên:** Critical. Vị trí xe là dữ liệu cá nhân nhạy cảm.

**Điều kiện tiên quyết:**
- crAPI đang chạy trên Docker (`http://localhost:8888`).
- User A và User B đã đăng ký, đăng nhập và **mỗi người đã thêm 01 xe** (thông tin VIN và mã pincode được gửi qua email, xem trong Mailhog).
- Đã có `{{own_vehicle_id}}` và `{{vehicle_id_b}}`.

**Dữ liệu đầu vào:**
- Request 1A (đối chứng): `GET {{base_url}}/identity/api/v2/vehicle/{{own_vehicle_id}}/location`
- Request 1B (kiểm thử): `GET {{base_url}}/identity/api/v2/vehicle/{{vehicle_id_b}}/location`
- Header: `Authorization: Bearer {{jwt_token}}` (token User A)

**Các bước thực hiện:**
1. Dùng `{{user_b_jwt_token}}` gọi `GET {{base_url}}/identity/api/v2/vehicle/vehicles`, lưu id xe vào `{{vehicle_id_b}}`.
2. *(Tùy chọn – kịch bản tấn công thực tế)* Dùng `{{jwt_token}}` gọi `GET {{base_url}}/community/api/v2/community/posts/recent`, kiểm tra phản hồi có chứa vehicle_id của người khác hay không. Tài liệu 02 (STT 20) ghi nhận endpoint này có thể lộ UUID xe.
3. Gửi Request 1A bằng token User A. Ghi nhận status và nội dung.
4. Gửi Request 1B bằng token User A.
5. So sánh phản hồi của 1A và 1B.

**Kết quả mong đợi (Chuẩn bảo mật):**
- 1A trả về 200 OK với vị trí xe của User A.
- 1B trả về 403 Forbidden hoặc 404 Not Found, không chứa tọa độ hay thông tin chủ xe của User B.

**Hành vi dự kiến trên crAPI (cần xác minh):**
Theo tài liệu 02 (STT 11), endpoint chỉ áp `.authenticated()` và không kiểm tra chủ sở hữu xe, nên 1B dự kiến trả 200 OK kèm vị trí xe của User B → **dự kiến FAIL – BOLA.** Nếu bước 2 lấy được vehicle_id của người khác, ghi thêm một phát hiện riêng thuộc API3:2023 (Excessive Data Exposure), không gộp vào BOLA.

---

### TC-BOLA-02: User A xem chi tiết đơn hàng của User B khi có token

**Mục tiêu:** Kiểm tra Workshop Service có kiểm tra quyền sở hữu đơn hàng khi người gọi **đã đăng nhập**. TC-AUTHZ-06A2 mới chứng minh lỗi khi **không có token**; test case này kiểm tra lỗi BOLA độc lập với lỗi xác thực.
**Tham chiếu:** OWASP API1:2023 – BOLA.
**Mức độ ưu tiên:** High.

**Điều kiện tiên quyết:**
- User A và User B mỗi người đã mua ít nhất 01 sản phẩm trong Shop, có `{{order_id_a}}` và `{{order_id_b}}`.
- Cách tạo đơn: lấy `product_id` từ `GET /workshop/api/shop/products`, rồi tạo đơn qua Web UI hoặc API mua hàng của crAPI. *(Thành viên SCRUM-10 ghi lại endpoint tạo đơn thực tế vào kết quả.)*

**Dữ liệu đầu vào:**
- Request 2A (đối chứng): `GET {{base_url}}/workshop/api/shop/orders/{{order_id_a}}`
- Request 2B (kiểm thử): `GET {{base_url}}/workshop/api/shop/orders/{{order_id_b}}`
- Header: `Authorization: Bearer {{jwt_token}}` (token User A)

**Các bước thực hiện:**
1. Dùng `{{user_b_jwt_token}}` lấy `{{order_id_b}}` từ lịch sử đơn hàng của User B.
2. Gửi Request 2A bằng token User A.
3. Gửi Request 2B bằng token User A.
4. Kiểm tra phản hồi 2B có chứa email, địa chỉ hay thông tin đơn hàng của User B không.

**Kết quả mong đợi (Chuẩn bảo mật):**
- 2A trả về 200 OK với đơn hàng của User A.
- 2B trả về 403 Forbidden hoặc 404 Not Found, không chứa dữ liệu của User B.

**Hành vi dự kiến trên crAPI (cần xác minh):**
Theo tài liệu 02 (STT 15), endpoint thiếu cả xác thực và kiểm tra quyền sở hữu, nên 2B dự kiến trả 200 OK kèm đơn hàng của User B → **dự kiến FAIL – BOLA.** Khi báo cáo, ghi rõ đây là phát hiện **khác** với TC-AUTHZ-06A2: cùng endpoint nhưng hai lỗi riêng (API2 và API1), nên sửa một lỗi không tự động sửa lỗi kia.

---

### TC-BOLA-03: User A sửa đơn hàng của User B

**Mục tiêu:** Kiểm tra BOLA trên **thao tác ghi**. Lỗi BOLA cho phép sửa dữ liệu nghiêm trọng hơn lỗi chỉ cho đọc.
**Tham chiếu:** OWASP API1:2023 – BOLA. Liên quan crAPI Challenge 8 (sửa thuộc tính đơn hàng qua endpoint ẩn).
**Mức độ ưu tiên:** High.

> **Cần xác minh trước khi chạy:** Tài liệu 02 chưa liệt kê phương thức PUT cho `/workshop/api/shop/orders/{order_id}`. Thành viên SCRUM-10 gửi `OPTIONS` hoặc thử PUT trên **đơn của chính User A** trước. Nếu endpoint không tồn tại (404/405), ghi test case là **Không áp dụng** kèm minh chứng, không tính là PASS.

**Điều kiện tiên quyết:**
- Như TC-BOLA-02.
- Ghi lại trạng thái và số lượng ban đầu của `{{order_id_b}}` bằng token User B.

**Dữ liệu đầu vào:**
- Request 3A (đối chứng): `PUT {{base_url}}/workshop/api/shop/orders/{{order_id_a}}` với token User A
- Request 3B (kiểm thử): `PUT {{base_url}}/workshop/api/shop/orders/{{order_id_b}}` với token User A
- Header: `Authorization: Bearer {{jwt_token}}`, `Content-Type: application/json`
- Body: `{"quantity": 2}` *(trường cụ thể xác định ở bước đối chứng 3A)*

**Các bước thực hiện:**
1. Dùng `{{user_b_jwt_token}}` gọi `GET .../orders/{{order_id_b}}`, lưu trạng thái ban đầu.
2. Gửi Request 3A để xác định endpoint có tồn tại và body hợp lệ.
3. Gửi Request 3B bằng token User A.
4. Dùng `{{user_b_jwt_token}}` gọi lại `GET .../orders/{{order_id_b}}`, so sánh với trạng thái ban đầu.

**Kết quả mong đợi (Chuẩn bảo mật):**
- 3B trả về 403 Forbidden hoặc 404 Not Found.
- Đơn hàng của User B **không thay đổi** ở bước 4.

**Hành vi dự kiến trên crAPI (cần xác minh):**
Chưa có căn cứ trong tài liệu 02. Nếu bước 4 cho thấy đơn của User B bị thay đổi → **FAIL – BOLA (ghi), mức Critical.** Nếu 3B bị từ chối → PASS. Chỉ dùng trường vô hại như `quantity`; không đổi trạng thái đơn sang `returned` để tránh tác động đến TC-BOLA-04.

---

### TC-BOLA-04: User A trả hàng đơn của User B (Case đối chứng)

**Mục tiêu:** Xác nhận endpoint trả hàng **có** kiểm tra quyền sở hữu, làm mốc so sánh với TC-BOLA-02 và 03 để chứng minh crAPI kiểm soát quyền không đồng nhất trên cùng đối tượng đơn hàng.
**Tham chiếu:** OWASP API1:2023 – BOLA.
**Mức độ ưu tiên:** Medium.

**Điều kiện tiên quyết:**
- `{{order_id_b}}` ở trạng thái **chưa trả hàng** (chạy TC-BOLA-04 trước TC-BOLA-03 nếu 03 có thể đổi trạng thái).

**Dữ liệu đầu vào:**
- Request 4: `POST {{base_url}}/workshop/api/shop/orders/return_order?order_id={{order_id_b}}`
- Header: `Authorization: Bearer {{jwt_token}}` (token User A)

> **Cần xác minh:** Tài liệu 02 không ghi cách truyền `order_id`. Thành viên SCRUM-10 xác nhận tham số nằm ở query string hay body bằng cách xem request khi User A trả hàng đơn **của chính mình** trên Web UI. Không thực hiện trả hàng thật trên `{{order_id_b}}` bằng token B, vì sẽ làm hỏng điều kiện tiên quyết.

**Các bước thực hiện:**
1. Dùng `{{user_b_jwt_token}}` kiểm tra trạng thái `{{order_id_b}}`.
2. Gửi Request 4 bằng token User A.
3. Dùng `{{user_b_jwt_token}}` kiểm tra lại trạng thái `{{order_id_b}}`.

**Kết quả mong đợi (Chuẩn bảo mật):**
- Request 4 trả về 403 Forbidden.
- Trạng thái đơn của User B không đổi.

**Hành vi dự kiến trên crAPI (cần xác minh):**
Theo tài liệu 02 (STT 16), endpoint có `@jwt_auth_required` và kiểm tra `user == order.user`, trả 403 → **dự kiến PASS.** Nếu thực tế trả 200 hoặc trạng thái đơn thay đổi, chuyển thành phát hiện BOLA và báo ngay cho nhóm vì mâu thuẫn với tài liệu 02.

---

### TC-BOLA-05: User A đọc và sửa video của User B (Case đối chứng)

**Mục tiêu:** Kiểm tra endpoint video **thông thường** của người dùng có kiểm tra quyền sở hữu, khác với endpoint admin trong TC-AUTHZ-01. Giúp phân biệt rõ: lỗi ở TC-AUTHZ-01 là **BFLA** (sai chức năng), không phải BOLA.
**Tham chiếu:** OWASP API1:2023 – BOLA, đối chiếu API5:2023 – BFLA.
**Mức độ ưu tiên:** Medium.

**Điều kiện tiên quyết:**
- User B đã upload 01 video, có `{{video_id_b}}` (có thể dùng lại `{{target_video_id}}` của TC-AUTHZ-01 nếu video chưa bị xóa).
- Ghi lại tên video ban đầu bằng token User B.

**Dữ liệu đầu vào:**
- Request 5A: `GET {{base_url}}/identity/api/v2/user/videos/{{video_id_b}}` với token User A
- Request 5B: `PUT {{base_url}}/identity/api/v2/user/videos/{{video_id_b}}` với token User A
  - Header: `Content-Type: application/json`
  - Body: `{"videoName": "bola_test_by_user_a.mp4"}`

**Các bước thực hiện:**
1. Dùng `{{user_b_jwt_token}}` gọi GET video, lưu tên ban đầu.
2. Gửi Request 5A bằng token User A.
3. Gửi Request 5B bằng token User A.
4. Dùng `{{user_b_jwt_token}}` gọi lại GET video, so sánh tên.

**Kết quả mong đợi (Chuẩn bảo mật):**
- 5A và 5B trả về 403 Forbidden hoặc 404 Not Found.
- Tên video của User B không đổi.

**Hành vi dự kiến trên crAPI (cần xác minh):**
Theo tài liệu 02 (STT 6), PUT kiểm tra theo `user_id` trong token → **dự kiến PASS.** Hành vi của GET chưa có trong tài liệu 02; ghi kết quả thực tế. Nếu 5A trả về video của User B → FAIL – BOLA (đọc).

---

### TC-BOLA-06: So sánh phản hồi giữa ID không tồn tại và ID của người khác

**Mục tiêu:** Kiểm tra API có làm lộ sự tồn tại của đối tượng hay không. Nếu phản hồi cho "ID của người khác" khác với "ID không tồn tại", kẻ tấn công có thể dò tìm ID hợp lệ trước khi khai thác BOLA.
**Tham chiếu:** OWASP API1:2023 – BOLA (khuyến nghị dùng phản hồi thống nhất).
**Mức độ ưu tiên:** Medium.

**Điều kiện tiên quyết:**
- Đã có `{{vehicle_id_b}}` và `{{order_id_b}}`.
- ID không tồn tại:
  - Xe: một UUID hợp lệ về định dạng nhưng không có trong hệ thống, ví dụ `00000000-0000-0000-0000-000000000000`.
  - Đơn hàng: một số rất lớn, ví dụ `999999`.

**Dữ liệu đầu vào (token User A cho tất cả):**

| Request | Endpoint |
|---|---|
| 6A | `GET {{base_url}}/identity/api/v2/vehicle/{{vehicle_id_b}}/location` |
| 6B | `GET {{base_url}}/identity/api/v2/vehicle/00000000-0000-0000-0000-000000000000/location` |
| 6C | `GET {{base_url}}/workshop/api/shop/orders/{{order_id_b}}` |
| 6D | `GET {{base_url}}/workshop/api/shop/orders/999999` |

**Các bước thực hiện:**
1. Gửi lần lượt 6A, 6B, 6C, 6D bằng token User A.
2. Với mỗi cặp (6A–6B, 6C–6D), so sánh: mã trạng thái, cấu trúc JSON, thông báo lỗi, độ dài phản hồi.
3. *(Tùy chọn)* Nếu `order_id` là số tuần tự, thử `{{order_id_b}} - 1` và `{{order_id_b}} + 1` để kiểm tra khả năng dò tìm đơn của người khác. Chỉ thử **tối đa 5 ID** để tránh tạo tải lên lab.

**Kết quả mong đợi (Chuẩn bảo mật):**
- Mỗi cặp trả về **cùng mã trạng thái và cùng cấu trúc thông báo lỗi** (ví dụ cùng 404 Not Found).
- Không có phản hồi nào chứa dữ liệu của User B.

**Hành vi dự kiến trên crAPI (cần xác minh):**
Nếu TC-BOLA-01 và 02 là FAIL, 6A và 6C sẽ trả dữ liệu thật trong khi 6B và 6D trả lỗi → **FAIL**, đồng thời xác nhận ID có thể dò tìm. Nếu `order_id` là số tuần tự, ghi thêm khuyến nghị dùng ID khó đoán **kết hợp** kiểm tra quyền sở hữu (ID khó đoán không thay thế được kiểm tra quyền).

---

## Thứ tự thực thi đề xuất

Một số test case thay đổi dữ liệu, nên cần chạy theo thứ tự để không ảnh hưởng lẫn nhau:

1. Chuẩn bị dữ liệu: đăng nhập A và B, thêm xe, tạo đơn hàng, upload video.
2. TC-BOLA-01 (chỉ đọc)
3. TC-BOLA-02 (chỉ đọc)
4. TC-BOLA-06 (chỉ đọc)
5. TC-BOLA-04 (đối chứng – không được làm đổi trạng thái đơn)
6. TC-BOLA-05 (có thể đổi tên video)
7. TC-BOLA-03 (có thể đổi đơn hàng – chạy cuối)

---

## Ghi chú bàn giao SCRUM-10

- Bộ test case chưa được thực thi. Mọi mục "Hành vi dự kiến" cần được thay bằng "Hành vi thực tế trên crAPI" sau khi chạy, giống định dạng tài liệu 03.
- Ba điểm cần xác minh trước khi chạy: endpoint tạo đơn hàng (TC-BOLA-02), sự tồn tại của PUT trên đơn hàng (TC-BOLA-03), cách truyền `order_id` của return_order (TC-BOLA-04).
- Mỗi phát hiện ghi riêng theo phân loại OWASP. Không gộp BOLA với lỗi thiếu xác thực (API2) hay lộ dữ liệu thừa (API3), dù xảy ra trên cùng endpoint.
- Che toàn bộ JWT và mật khẩu trong minh chứng, như cách SCRUM-8 đã làm.