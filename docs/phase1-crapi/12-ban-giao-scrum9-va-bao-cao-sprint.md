# BÀN GIAO SCRUM-9 VÀ BÁO CÁO SPRINT

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend
**Task Jira:** SCRUM-9 – Nghiên cứu và thiết kế Test Case BOLA
**Người thực hiện:** [Nguyễn Trường An]
**Người nhận bàn giao:** [Quốc Huy]
**Nhánh Git:** `SCRUM-9/bola-test-cases`
**Ngày bàn giao:** [05/12/2026]

---

## 1. Danh sách tài liệu bàn giao

| STT | Tài liệu | Nội dung | Deliverable SCRUM-9 |
|---|---|---|---|
| 1 | `09-nghien-cuu-bola-crapi.md` | Khái niệm, nguyên nhân, mức độ ảnh hưởng của BOLA; phân biệt BOLA – BFLA – BOPLA; đối tượng cần kiểm thử; tài khoản và dữ liệu | Tài liệu nghiên cứu BOLA; danh sách API và đối tượng |
| 2 | `10-bo-test-case-bola-crapi.md` | 6 test case TC-BOLA-01 đến TC-BOLA-06, biến Postman, thứ tự thực thi | Bộ 5–7 test case BOLA |
| 3 | `11-phan-tich-tu-dong-hoa-bola.md` | Mức tự động hóa từng test case, cấu trúc collection đề xuất | Tài liệu phân tích khả năng tự động hóa |
| 4 | `12-ban-giao-scrum9-va-bao-cao-sprint.md` | Tài liệu này | Bàn giao và báo cáo sprint |
| 5 | `postman/N5.2_crAPI_BOLA.postman_collection.json` | Collection viết sẵn cho 6 test case (23 request), chưa thực thi. SCRUM-10 điền mật khẩu lab và chạy bằng Newman | Hỗ trợ thực thi và tự động hóa |

---

## 2. Đối chiếu tiêu chí hoàn thành (Acceptance Criteria)

| Tiêu chí | Trạng thái | Minh chứng |
|---|---|---|
| Hoàn thành tài liệu nghiên cứu BOLA | Đã xong | Tài liệu 09, mục 2–4 |
| Hiểu được nguyên nhân và mức độ ảnh hưởng | Đã xong | Tài liệu 09, mục 3–4 |
| Phân biệt được BOLA và BFLA | Đã xong | Tài liệu 09, mục 5; tài liệu 10, TC-BOLA-05 |
| Xác định được các API cần kiểm thử trên crAPI | Đã xong | Tài liệu 09, mục 6.1; tài liệu 10, mục "Phạm vi" |
| Test case có đủ điều kiện, dữ liệu, các bước, kết quả mong đợi | Đã xong | Tài liệu 10 |
| Đánh giá khả năng tự động hóa từng test case | Đã xong | Tài liệu 11 |
| Chuyển giao bộ test case cho SCRUM-10 | [Cập nhật sau buổi bàn giao] | Pull Request và xác nhận của người nhận |
| Đính kèm tài liệu lên Jira | [Cập nhật] | Link PR trong SCRUM-9 |
| Báo cáo kết quả cuối Sprint | [Cập nhật] | Tài liệu này, mục 5 |

---

## 3. Nội dung cần SCRUM-10 xác minh trước khi thực thi

| Test case | Điểm cần xác minh | Cách xác minh |
|---|---|---|
| TC-BOLA-02 | Endpoint tạo đơn hàng | Xem request khi mua hàng trên Web UI |
| TC-BOLA-03 | Phương thức PUT trên `/workshop/api/shop/orders/{order_id}` có tồn tại không | Thử trên đơn của chính User A trước |
| TC-BOLA-04 | `order_id` truyền qua query string hay body | Xem request khi User A trả hàng đơn của chính mình |
| TC-BOLA-05 | Hành vi của GET `/identity/api/v2/user/videos/{video_id}` với video của người khác | Chưa có trong tài liệu 02 – ghi kết quả thực tế |

---

## 4. Lưu ý khi thực thi

- Chạy theo thứ tự ở cuối tài liệu 10. TC-BOLA-03 có thể thay đổi dữ liệu nên chạy cuối.
- Nếu dùng chung video với TC-AUTHZ-01, chạy TC-BOLA-05 trước, vì TC-AUTHZ-01 xóa video.
- Dùng chung environment với SCRUM-8, chỉ thêm biến mới. Không commit token, mật khẩu hay ID thật.
- Ghi mỗi phát hiện theo đúng nhóm OWASP. Ví dụ endpoint `orders/{order_id}` có hai phát hiện riêng: thiếu xác thực (TC-AUTHZ-06A2, API2) và BOLA (TC-BOLA-02, API1).
- Thay mục "Hành vi dự kiến" bằng "Hành vi thực tế trên crAPI" sau khi chạy, giống định dạng tài liệu 03 và 06.

---

## 5. Báo cáo Sprint

### 5.1. Kết quả đạt được

- Hoàn thành nghiên cứu BOLA và phân biệt với BFLA, BOPLA, có đối chiếu với kết quả SCRUM-8.
- Thiết kế 6 test case BOLA: 4 test case phát hiện lỗ hổng, 2 test case đối chứng.
- Bộ test case không trùng với SCRUM-7/8: không thiết kế lại báo cáo thợ máy (TC-AUTHZ-07B), và bổ sung phần BOLA có token cho đơn hàng mà TC-AUTHZ-06A2 chưa kiểm thử.
- Phân tích tự động hóa: 3 test case mức Cao, 3 mức Trung bình, đề xuất cấu trúc collection dùng chung với SCRUM-8.

### 5.2. Khó khăn và cách xử lý

| Khó khăn | Ảnh hưởng | Cách xử lý |
|---|---|---|
| Không tải được đủ Docker image crAPI trên máy cá nhân (lỗi `EOF` khi tải từ Docker Hub) | Chưa tự chạy được crAPI để xác minh endpoint | Thiết kế dựa trên tài liệu 02, 03 và thử thách công khai của crAPI; đánh dấu rõ các điểm cần xác minh; nhờ thành viên đã có crAPI hỗ trợ khi thực thi |
| Task hoàn thành trễ so với hạn sprint (05/12/2026) | [Ghi ảnh hưởng thực tế] | [Ghi cách xử lý đã thống nhất với leader] |

### 5.3. Kế hoạch tiếp theo

- Bàn giao cho SCRUM-10 và hỗ trợ xác minh bốn điểm ở mục 3.
- Tiếp tục xử lý lỗi tải image để tự chạy crAPI trên máy cá nhân.
- Cập nhật tài liệu 10 khi có kết quả thực thi từ SCRUM-10.