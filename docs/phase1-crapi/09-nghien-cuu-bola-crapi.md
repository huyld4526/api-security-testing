# 09 – Nghiên cứu lỗ hổng BOLA trên OWASP crAPI

| Mục | Nội dung |
|---|---|
| Task Jira | SCRUM-9 – Nghiên cứu và thiết kế Test Case BOLA |
| Giai đoạn | Phase 1 – crAPI |
| Người thực hiện | [Nguyễn Trường An] |
| Ngày cập nhật | 15/12/2026 |
| Trạng thái | Đã đối chiếu với tài liệu 02, 03 và kết quả SCRUM-8 |
| Liên quan | SCRUM-7 (thiết kế Authorization), SCRUM-8 (thực thi Authorization & BFLA), SCRUM-10 (nhận bàn giao) |

---

## 1. Mục tiêu

Tài liệu này tổng hợp kiến thức về lỗ hổng Broken Object Level Authorization (BOLA) làm cơ sở để:

- Hiểu nguyên nhân và mức độ ảnh hưởng của BOLA.
- Phân biệt BOLA với BFLA và BOPLA, tránh phân loại nhầm khi báo cáo.
- Xác định các đối tượng dữ liệu trên crAPI cần kiểm thử.
- Xác định tài khoản, dữ liệu và tiêu chí đánh giá cho bộ test case BOLA (tài liệu 10).

---

## 2. Khái niệm BOLA

BOLA đứng đầu danh sách OWASP API Security Top 10 phiên bản 2023 (API1:2023).

- **Đối tượng (object)** là một bản ghi dữ liệu cụ thể, ví dụ một chiếc xe, một báo cáo của thợ hoặc một đơn hàng.
- **Lỗ hổng BOLA** xảy ra khi API nhận định danh của đối tượng từ phía người gọi (ID trong đường dẫn, tham số, body hoặc header) nhưng không kiểm tra người gọi có quyền với đối tượng đó hay không.
- Kẻ tấn công chỉ cần là một người dùng hợp lệ, đăng nhập bình thường, rồi thay ID của mình bằng ID của người khác.

**Ví dụ minh họa (đường dẫn giả định, không phải endpoint thật của crAPI):**

| Bước | Request | Phản hồi đúng | Phản hồi khi có BOLA |
|---|---|---|---|
| A xem đơn hàng của mình | `GET /orders/1001` với token của A | Trả về đơn 1001 | Trả về đơn 1001 |
| A đổi ID sang đơn của B | `GET /orders/1002` với token của A | Từ chối | Trả về đơn 1002 của B |

---

## 3. Nguyên nhân

1. **Chỉ kiểm tra xác thực, không kiểm tra quyền sở hữu.** Server xác nhận token hợp lệ, nhưng không so sánh người trong token với chủ sở hữu của bản ghi.
2. **Truy vấn dữ liệu chỉ theo ID.** Câu truy vấn lấy bản ghi theo ID mà không kèm điều kiện "thuộc về người dùng hiện tại".
3. **Tin rằng ID khó đoán là đủ an toàn.** ID dạng GUID khó đoán, nhưng vẫn có thể bị lộ qua một API khác (danh sách bài viết, bình luận, kết quả tìm kiếm). GUID không thay thế được kiểm tra quyền.
4. **Kiểm tra quyền ở giao diện thay vì ở server.** Ứng dụng di động hoặc web ẩn đi dữ liệu của người khác, nhưng API phía sau vẫn trả về nếu được gọi trực tiếp.
5. **Kiểm tra không nhất quán.** Phương thức GET có kiểm tra nhưng PUT, PATCH hoặc DELETE thì không; hoặc phiên bản API mới có kiểm tra nhưng phiên bản cũ thì không.
6. **ID nằm ở nhiều vị trí.** Cùng một đối tượng có thể được tham chiếu trong path, query, body hoặc header, và chỉ một vài vị trí được kiểm tra.

---

## 4. Mức độ ảnh hưởng

| Khía cạnh | Ảnh hưởng |
|---|---|
| Tính bảo mật | Đọc được dữ liệu của người dùng khác (thông tin cá nhân, vị trí, lịch sử giao dịch). |
| Tính toàn vẹn | Sửa hoặc xóa dữ liệu của người dùng khác. |
| Leo thang | Nếu đối tượng là thông tin tài khoản, có thể dẫn đến chiếm tài khoản. |
| Khả năng khai thác | Dễ: chỉ cần đổi ID và có thể tự động hóa để thử hàng loạt ID. |

**Đề xuất mức độ nghiêm trọng (nhóm thống nhất lại khi báo cáo):**

| Loại thao tác bị lộ | Mức độ đề xuất |
|---|---|
| Đọc dữ liệu không nhạy cảm | Trung bình |
| Đọc dữ liệu cá nhân (vị trí xe, email, số điện thoại) | Cao |
| Sửa hoặc xóa dữ liệu của người khác | Cao đến Nghiêm trọng |

---

## 5. Phân biệt BOLA, BFLA và BOPLA

| Tiêu chí | BOLA (API1:2023) | BFLA (API5:2023) | BOPLA (API3:2023) |
|---|---|---|---|
| Câu hỏi kiểm tra | Người này có quyền với **bản ghi** này không? | Người này có quyền gọi **chức năng** này không? | Người này có quyền đọc hoặc sửa **trường** này không? |
| Thứ bị thay đổi khi tấn công | ID của đối tượng | Endpoint, phương thức HTTP hoặc vai trò | Thuộc tính trong request hoặc response |
| Ví dụ | Người dùng A xem báo cáo của người dùng B | Người dùng thường gọi API dành cho quản trị | Response lộ trường nội bộ; request gửi thêm trường để đổi giá trị không được phép |
| Trong kết quả SCRUM-8 | TC-AUTHZ-07B (FAIL) | TC-AUTHZ-01, 03, 04, 05B (FAIL) | TC-AUTHZ-07A – Role Injection khi đăng ký (PASS) |

**Cách phân loại nhanh:**

- Giữ nguyên endpoint và phương thức, chỉ đổi ID mà lấy hoặc sửa được dữ liệu của người khác → **BOLA**.
- Gọi một endpoint hoặc phương thức vượt quá vai trò của mình → **BFLA**.
- Đúng bản ghi của mình nhưng đọc hoặc sửa được trường không được phép → **BOPLA**.

Một endpoint có thể mắc nhiều lỗi cùng lúc. Khi đó mỗi lỗi được ghi thành một phát hiện riêng.

---

## 6. Cơ chế kiểm soát truy cập đối tượng trên crAPI

- crAPI được xây dựng theo kiến trúc microservice. Theo file `docker-compose.yml`, các dịch vụ chính gồm `crapi-identity`, `crapi-community`, `crapi-workshop`, `crapi-chatbot`, `crapi-web` và một gateway.
- Người dùng xác thực bằng JWT gửi trong header `Authorization: Bearer <token>`. Kết quả SCRUM-8 (TC-AUTHZ-06C2) đã cho thấy cơ chế JWT của crAPI có điểm yếu.
- Mỗi dịch vụ tự xử lý dữ liệu của mình, nên cách kiểm tra quyền sở hữu có thể không đồng nhất giữa các dịch vụ. Đây là giả thuyết cần được kiểm chứng bằng test case.
- crAPI được thiết kế có chủ đích chứa các lỗ hổng trong OWASP API Top 10, nên một số test case BOLA được dự đoán sẽ cho kết quả FAIL.

### 6.1. Đối tượng ứng viên để kiểm thử

Đối chiếu với tài liệu `02-danh-sach-api-phan-quyen-crapi.md` và kết quả SCRUM-8:

| Đối tượng | Endpoint | Căn cứ (tài liệu 02) | Đã kiểm thử | Xử lý trong SCRUM-9 |
|---|---|---|---|---|
| Vị trí GPS xe | `GET /identity/api/v2/vehicle/{vehicle_id}/location` | STT 11: không kiểm tra chủ sở hữu xe (Challenge 1) | Chưa | TC-BOLA-01 |
| Chi tiết đơn hàng | `GET /workshop/api/shop/orders/{order_id}` | STT 15: thiếu cả xác thực và kiểm tra quyền sở hữu | TC-AUTHZ-06A2 (chỉ trường hợp không token) | TC-BOLA-02 (có token), TC-BOLA-06 |
| Sửa đơn hàng | `PUT /workshop/api/shop/orders/{order_id}` | Chưa có trong tài liệu 02 | Chưa | TC-BOLA-03 (cần xác minh endpoint) |
| Trả hàng | `POST /workshop/api/shop/orders/return_order` | STT 16: có kiểm tra `user == order.user` | Chưa | TC-BOLA-04 (đối chứng) |
| Video người dùng | `GET`, `PUT /identity/api/v2/user/videos/{video_id}` | STT 6: kiểm tra theo `user_id` của token | TC-AUTHZ-02A (chỉ video của chính mình) | TC-BOLA-05 (đối chứng) |
| Báo cáo thợ máy | `GET /workshop/api/mechanic/mechanic_report?report_id={id}` | STT 19: không kiểm tra role hay chủ sở hữu (Challenge 2) | TC-AUTHZ-07B (FAIL – BOLA) | Không thiết kế lại, chỉ tham chiếu |
| Bài viết cộng đồng | `GET /community/api/v2/community/posts/recent` | STT 20: có thể lộ UUID xe và email | Chưa | Dùng làm nguồn lấy ID trong TC-BOLA-01 |

---

## 7. Kỹ thuật kiểm thử BOLA

**Quy trình chung cho mỗi test case:**

1. Chuẩn bị hai tài khoản cùng vai trò (A và B), mỗi tài khoản tạo dữ liệu riêng.
2. Thu thập ID đối tượng của B, từ phản hồi khi B thao tác hoặc từ một API công khai làm lộ ID.
3. **Đối chứng:** dùng token của A truy cập đối tượng của chính A. Kết quả phải thành công, để chứng minh request được viết đúng.
4. **Kiểm thử:** dùng token của A với ID của B.
5. Lặp lại với các phương thức ghi (PUT, PATCH, DELETE) nếu endpoint hỗ trợ.
6. So sánh phản hồi khi dùng ID không tồn tại và ID của người khác. Hai phản hồi nên giống nhau để không tiết lộ đối tượng có tồn tại hay không.
7. Ghi lại request và response làm minh chứng, che token và mật khẩu.

**Kỹ thuật bổ sung khi phù hợp:**

- Đặt ID ở vị trí khác (path, query, body) nếu API chấp nhận nhiều cách.
- Thử ID liền kề nếu ID là số tuần tự.
- Thử phiên bản API khác (ví dụ v1 và v2) nếu crAPI có nhiều phiên bản cho cùng một chức năng.

---

## 8. Tài khoản và dữ liệu cần chuẩn bị

| Tài khoản | Vai trò | Dữ liệu cần có | Mục đích |
|---|---|---|---|
| User A | user | Xe, ít nhất một báo cáo thợ, một đơn hàng, một bài viết | Người gửi request kiểm thử |
| User B | user | Tương tự User A | Chủ sở hữu đối tượng bị truy cập |
| User C (tùy chọn) | user | Không bắt buộc | Kiểm tra trường hợp người thứ ba hoặc ID không tồn tại |

**Quy tắc lưu trữ:**

- Tài khoản đăng ký bằng email giả lập. Mã xác nhận lấy trong Mailhog của môi trường crAPI.
- Token, mật khẩu và ID chỉ lưu trong Postman environment trên máy cá nhân, không commit lên Git.
- Tên biến theo quy ước của tài liệu 03: `{{base_url}}`, `{{jwt_token}}` (User A), `{{user_b_jwt_token}}` (User B). Biến mới cho BOLA: `{{own_vehicle_id}}`, `{{vehicle_id_b}}`, `{{order_id_a}}`, `{{order_id_b}}`, `{{video_id_b}}` (xem tài liệu 10).

---

## 9. Tiêu chí đánh giá kết quả

Dùng cùng cách phân loại với SCRUM-8 để báo cáo của nhóm thống nhất.

| Kết quả | Điều kiện |
|---|---|
| PASS | Server từ chối (thường là 403 hoặc 404), không trả về và không thay đổi dữ liệu của B. |
| FAIL (xác nhận lỗ hổng) | Server trả về hoặc thay đổi được dữ liệu của B. |
| NEED REVIEW | Phản hồi bất thường: lỗi 5xx, lộ một phần dữ liệu, hoặc mã trạng thái không nhất quán giữa các trường hợp. |

Với crAPI, kết quả FAIL nghĩa là test case đã phát hiện đúng lỗ hổng, không phải test case bị lỗi.

---

## 10. Khuyến nghị khắc phục

1. Kiểm tra quyền sở hữu ở server cho mọi thao tác: lấy người dùng từ token và so sánh với chủ sở hữu của bản ghi.
2. Truy vấn dữ liệu kèm điều kiện người dùng hiện tại, không chỉ theo ID.
3. Đặt logic phân quyền ở một lớp dùng chung (middleware hoặc policy) để tránh bỏ sót ở từng endpoint.
4. Trả về cùng một phản hồi cho trường hợp "không tồn tại" và "không có quyền".
5. Không dùng ID khó đoán thay cho kiểm tra quyền.
6. Viết test tự động BOLA với hai tài khoản và chạy trong CI.
7. Ghi log và cảnh báo khi một người dùng truy cập nhiều ID không thuộc về mình trong thời gian ngắn.

---

## 11. Việc cần làm tiếp theo

- [x] Đối chiếu danh sách đối tượng ở mục 6.1 với tài liệu 02.
- [x] Đối chiếu với TC-AUTHZ-07B để loại các đối tượng đã kiểm tra.
- [x] Thiết kế test case BOLA theo khuôn mẫu của tài liệu 03 (tài liệu 10).
- [x] Phân tích khả năng tự động hóa cho từng test case (tài liệu 11).
- [ ] Bàn giao bộ test case cho thành viên phụ trách SCRUM-10 (tài liệu 12).

---

## Tài liệu tham khảo

- OWASP API Security Top 10 2023 – API1:2023 Broken Object Level Authorization: https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/
- OWASP API Security Top 10 2023 – API3:2023 Broken Object Property Level Authorization: https://owasp.org/API-Security/editions/2023/en/0xa3-broken-object-property-level-authorization/
- OWASP API Security Top 10 2023 – API5:2023 Broken Function Level Authorization: https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/
- OWASP crAPI – Danh sách thử thách: https://owasp.org/crAPI/docs/challenges.html
- Tài liệu nội bộ: `01-nghien-cuu-authorization-va-bfla.md`, `02-danh-sach-api-phan-quyen-crapi.md`, `06-ket-qua-thuc-thi-scrum8.md`, `08-phan-tich-tu-dong-hoa-scrum8.md`