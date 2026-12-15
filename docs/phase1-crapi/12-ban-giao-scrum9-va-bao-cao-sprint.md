# BÀN GIAO SCRUM-9 VÀ BÁO CÁO SPRINT

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend
**Task Jira:** SCRUM-9 – Nghiên cứu và thiết kế Test Case BOLA
**Người thực hiện:** [Nguyễn Trường An]
**Phối hợp:** Quốc Huy (SCRUM-10 – Thực hành kiểm thử BOLA)
**Nhánh Git:** `SCRUM-9/bola-test-cases`
**Ngày cập nhật:** 15/12/2026

---

## 1. Danh sách tài liệu

| STT | Tài liệu | Nội dung | Deliverable SCRUM-9 |
|---|---|---|---|
| 1 | `09-nghien-cuu-bola-crapi.md` | Khái niệm, nguyên nhân, mức độ ảnh hưởng của BOLA; phân biệt BOLA – BFLA – BOPLA; đối tượng kiểm thử; tài khoản và dữ liệu | Tài liệu nghiên cứu BOLA; danh sách API và đối tượng |
| 2 | `10-bo-test-case-bola-crapi.md` | 7 test case TC-BOLA-01 đến 07, đồng bộ với SCRUM-10, kèm kết quả thực tế | Bộ 5–7 test case BOLA |
| 3 | `11-phan-tich-tu-dong-hoa-bola.md` | Mức tự động hóa, assertion, cấu trúc collection | Tài liệu phân tích khả năng tự động hóa |
| 4 | `12-ban-giao-scrum9-va-bao-cao-sprint.md` | Tài liệu này | Phối hợp và báo cáo sprint |
| 5 | `postman/N5.2_crAPI_BOLA.postman_collection.json` | Collection 7 test case có test script và request đối chứng | Hỗ trợ tự động hóa |

---

## 2. Quá trình phối hợp với SCRUM-10

SCRUM-10 thực thi trước khi SCRUM-9 hoàn tất (báo cáo đính kèm Jira ngày 12/12/2026). SCRUM-9 đã đồng bộ lại theo kết quả thực thi:

| Nội dung | Xử lý |
|---|---|
| Mã test case | Dùng mã BOLA-01 đến BOLA-07 của SCRUM-10, viết thành TC-BOLA-01 đến 07 |
| Tên biến Postman | Dùng tên biến của SCRUM-10 (`token_a`, `token_b`, `vehicle_uuid_b`, ...) |
| Kết quả thực tế | Lấy từ báo cáo SCRUM-10 |
| Thiết kế ban đầu chưa được thực thi | Chuyển sang phụ lục tài liệu 10, đề xuất cho sprint sau |

---

## 3. Điểm cần SCRUM-10 làm rõ

Trong quá trình đối chiếu, phát hiện một số chỗ chưa nhất quán trong báo cáo và collection của SCRUM-10:

| STT | Vấn đề | Chi tiết | Đề xuất |
|---|---|---|---|
| 1 | Chủ sở hữu report_id | Bảng tài khoản ghi report_id 6 của User A, 7 của User B. Nhưng BOLA-01 và minh chứng JSON cho thấy report 6 gắn với VIN `T6NH...`, là xe của User B | Kiểm tra lại và sửa bảng tài khoản |
| 2 | Tên request trong collection không khớp báo cáo | Collection: "BOLA-05" là xem đơn hàng (báo cáo là BOLA-04); "BOLA-04" lặp lại vehicle location; "BOLA-07" là video (báo cáo là BOLA-06); "BOLA-08" là community (báo cáo là BOLA-05) | Đổi tên request theo mã trong báo cáo, hoặc dùng collection của SCRUM-9 |
| 3 | Collection thiếu BOLA-07 | Báo cáo có kết quả `POST /identity/api/v2/user/change-email` nhưng collection không có request này | Bổ sung request |
| 4 | Mâu thuẫn ở BOLA-07 | Mục 3 đã thực thi change-email, nhưng mục 5 ghi "chưa xác định được endpoint" | Sửa mục 5 |
| 5 | Mô tả BOLA-06 khó hiểu | "Cả 2 tài khoản đều có video_id: 0 (đã upload thành công (video_id=52))" | Ghi rõ video_id của mỗi tài khoản |
| 6 | Collection không có test script | Không request nào có `pm.test()`, Newman không tự đánh giá PASS/FAIL được | Dùng test script trong collection của SCRUM-9 |
| 7 | Email thật trong báo cáo và collection | Dùng địa chỉ Gmail thật cho tài khoản test | Thay bằng `@example.com` trước khi đưa lên Git, theo quy ước của tài liệu 03 |
| 8 | Một số request GET có body | "BOLA-04" (location) và "BOLA-07" (video) gửi body với phương thức GET | Bỏ body không cần thiết |

---

## 4. Đối chiếu tiêu chí hoàn thành

| Tiêu chí | Trạng thái | Minh chứng |
|---|---|---|
| Hoàn thành tài liệu nghiên cứu BOLA | Đã xong | Tài liệu 09 |
| Hiểu nguyên nhân và mức độ ảnh hưởng | Đã xong | Tài liệu 09, mục 3–4 |
| Phân biệt BOLA và BFLA | Đã xong | Tài liệu 09 mục 5; tài liệu 10, TC-BOLA-06 |
| Xác định các API cần kiểm thử | Đã xong | Tài liệu 09 mục 6.1; tài liệu 10 |
| Test case đủ điều kiện, dữ liệu, các bước, kết quả mong đợi | Đã xong | Tài liệu 10 |
| Đánh giá khả năng tự động hóa | Đã xong | Tài liệu 11 |
| Phối hợp và thống nhất bộ test case với SCRUM-10 | Đã đồng bộ; chờ SCRUM-10 xác nhận mục 3 | Tài liệu 12 |
| Đính kèm tài liệu lên Jira | [Cập nhật] | Link nhánh trong SCRUM-9 |
| Báo cáo kết quả cuối Sprint | [Cập nhật] | Mục 5 |

---

## 5. Báo cáo Sprint

### 5.1. Kết quả đạt được

- Hoàn thành nghiên cứu BOLA và phân biệt với BFLA, BOPLA, có đối chiếu với kết quả SCRUM-8.
- Bộ 7 test case BOLA đồng bộ với SCRUM-10: 5 FAIL (xác nhận lỗ hổng), 1 NEED REVIEW, 1 PASS (đối chứng).
- Lỗ hổng nghiêm trọng nhất: TC-BOLA-02 (lộ vị trí GPS và thông tin cá nhân) và TC-BOLA-07 (nguy cơ chiếm tài khoản qua đổi email).
- Collection Postman có test script và request đối chứng, chạy được bằng Newman.
- Ghi nhận 8 điểm chưa nhất quán trong tài liệu SCRUM-10 để hoàn thiện.

### 5.2. Khó khăn và cách xử lý

| Khó khăn | Ảnh hưởng | Cách xử lý |
|---|---|---|
| Không tải được đủ Docker image crAPI trên máy cá nhân (lỗi `EOF` khi tải từ Docker Hub) | Không tự chạy được crAPI | Thiết kế dựa trên tài liệu 02, 03 và kết quả thực thi của SCRUM-10 |
| SCRUM-9 hoàn thành trễ so với hạn sprint (05/12/2026), SCRUM-10 đã thực thi trước | Thứ tự thiết kế – thực thi bị đảo | Đồng bộ thiết kế theo kết quả SCRUM-10, bổ sung phần còn thiếu |

### 5.3. Kế hoạch tiếp theo

- SCRUM-10 xác nhận và xử lý 8 điểm ở mục 3.
- Leader thống nhất một bộ tên biến Postman chung cho SCRUM-8 và SCRUM-10.
- Thực thi các test case trong phụ lục tài liệu 10 ở sprint sau, ưu tiên hoàn tất bước 3 của TC-BOLA-07.