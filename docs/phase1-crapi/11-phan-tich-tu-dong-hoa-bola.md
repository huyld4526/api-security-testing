# PHÂN TÍCH KHẢ NĂNG TỰ ĐỘNG HÓA BỘ TEST CASE BOLA

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend
**Task Jira:** SCRUM-9
**Người thực hiện:** [Nguyễn Trường An]
**Đầu vào:** `10-bo-test-case-bola-crapi.md` (7 test case, đồng bộ với SCRUM-10)
**Tham khảo:** `04-phan-tich-kha-nang-tu-dong-hoa.md`, `08-phan-tich-tu-dong-hoa-scrum8.md`, mục 5 báo cáo SCRUM-10
**Công cụ:** Postman Collection + Newman CLI

---

## 1. Tiêu chí đánh giá

| Mức | Ý nghĩa |
|---|---|
| Cao | Chạy toàn bộ bằng Newman, không cần thao tác tay, assertion xác định rõ PASS/FAIL. |
| Trung bình | Chạy tự động được, nhưng cần chuẩn bị dữ liệu bằng tay một lần hoặc có tác dụng phụ cần xử lý. |
| Thấp | Cần thao tác tay ở nhiều bước hoặc kết quả phụ thuộc phán đoán. |

---

## 2. Tổng hợp đánh giá

| Mã TC | Mức | Điểm vướng chính | Cách xử lý |
|---|---|---|---|
| TC-BOLA-01 | Cao | report_id của mỗi người phải có sẵn | Nhập `report_id_a`, `report_id_b` vào environment một lần |
| TC-BOLA-02 | Trung bình | Thêm xe cần VIN và pincode từ MailHog | Thêm xe bằng tay một lần; phần kiểm thử tự động hoàn toàn |
| TC-BOLA-03 | Trung bình | Mỗi lần chạy tạo thêm một report mới; phụ thuộc VIN của TC-BOLA-02 | Chấp nhận trên lab; chạy sau các test chỉ đọc |
| TC-BOLA-04 | Cao | Cần User A có sẵn đơn hàng | Lấy tự động qua `GET /workshop/api/shop/orders/all` |
| TC-BOLA-05 | Cao | Kiểm tra trường dữ liệu, không phải mã trạng thái | Script kiểm tra không có `email` trong từng bài viết |
| TC-BOLA-06 | Trung bình | Upload video là multipart, cần file | Upload bằng tay một lần, lưu `video_id_a` |
| TC-BOLA-07 | Trung bình | Bước xác nhận đổi email cần đọc MailHog; có tác dụng phụ lên tài khoản User B | Tự động hóa bước 1 (gửi yêu cầu); bước hoàn tất để thủ công và chạy cuối |

**Kết luận:** 3 test case mức Cao, 4 test case mức Trung bình. Không có test case nào phải chạy hoàn toàn bằng tay. Điểm vướng chung là **chuẩn bị dữ liệu** (xe, video, report), không phải phần kiểm thử.

**Điều chỉnh so với báo cáo SCRUM-10:** Báo cáo SCRUM-10 xếp TC-BOLA-07 là "Khó/Không áp dụng" với lý do chưa xác định được endpoint. Tuy nhiên mục 3 của cùng báo cáo đã thực thi thành công `POST /identity/api/v2/user/change-email`. Vì vậy tài liệu này xếp TC-BOLA-07 ở mức Trung bình.

---

## 3. Assertion đề xuất

| Mã TC | Assertion PASS (chuẩn bảo mật) |
|---|---|
| TC-BOLA-01 | 1B trả 401/403/404; phản hồi không chứa `vin_b` |
| TC-BOLA-02 | 2B trả 401/403/404; phản hồi không có trường `vehicleLocation` |
| TC-BOLA-03 | Request với `vin_b` trả 401/403 |
| TC-BOLA-04 | 4B trả 401/403/404; phản hồi không chứa email User A |
| TC-BOLA-05 | Không bài viết nào chứa trường `email` của tác giả |
| TC-BOLA-06 | 6B trả 401/403/404 |
| TC-BOLA-07 | Trả 400/401/403 |

Request đối chứng (1A, 2A, 4A, 6A) phải trả 200. Nếu request đối chứng lỗi, kết quả của request kiểm thử không có giá trị, vì lỗi có thể do dữ liệu chuẩn bị chứ không do kiểm soát quyền.

---

## 4. Cấu trúc Collection

Collection viết sẵn tại `postman/N5.2_crAPI_BOLA.postman_collection.json`, dùng tên biến của SCRUM-10:

```
N5.2_crAPI_BOLA.postman_collection.json
├── 00 - Setup
│   ├── Login User A, Login User B
│   ├── Get vehicles (A, B)          # lưu vehicle_uuid và vin
│   └── Get orders of User A         # lưu order_id_a
├── TC-BOLA-05 Community exposure
├── TC-BOLA-02 Vehicle location
├── TC-BOLA-04 Order detail
├── TC-BOLA-01 Mechanic report      # report_id nhập sẵn
├── TC-BOLA-06 Video (control)      # video_id_a nhập sẵn
├── TC-BOLA-03 Contact mechanic
└── TC-BOLA-07 Change email         # chạy cuối
```

So với collection `crAPI-Security-Testing` của SCRUM-10, collection này bổ sung:

- Test script `pm.test()` cho từng request để Newman tự đánh giá PASS/FAIL.
- Request đối chứng cho TC-BOLA-01, 02, 03, 04, 06.
- Request cho TC-BOLA-07 (collection SCRUM-10 chưa có).
- Tên request khớp với mã test case trong báo cáo.
- Không chứa email hay mật khẩu thật.

**Lệnh chạy:**

```
newman run postman/N5.2_crAPI_BOLA.postman_collection.json --env-var "user_a_password=<mật khẩu lab>" --env-var "user_b_password=<mật khẩu lab>" --env-var "report_id_a=<id>" --env-var "report_id_b=<id>" --env-var "video_id_a=<id>" --reporters cli,html --reporter-html-export bola-report.html
```

---

## 5. Khả năng tích hợp vào hệ thống kiểm thử của nhóm

- Collection chạy được bằng Newman, nên có thể được nhánh `feature/newman-engine` gọi như các collection khác.
- Test case BOLA có cấu trúc lặp lại: **hai tài khoản, một ID đối tượng, một endpoint, một request đối chứng**. Có thể chuyển thành dạng data-driven để thêm đối tượng mới mà không viết thêm request.
- Công cụ quét tự động như OWASP ZAP khó phát hiện BOLA vì không biết đối tượng nào thuộc về ai. Test case BOLA nên được viết tay và chạy bằng Newman; ZAP dùng cho các nhóm lỗi khác.