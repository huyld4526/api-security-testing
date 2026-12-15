# PHÂN TÍCH KHẢ NĂNG TỰ ĐỘNG HÓA BỘ TEST CASE BOLA

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend
**Task Jira:** SCRUM-9
**Người thực hiện:** [Nguyễn Trường An]
**Đầu vào:** `10-bo-test-case-bola-crapi.md`
**Tham khảo:** `04-phan-tich-kha-nang-tu-dong-hoa.md`, `08-phan-tich-tu-dong-hoa-scrum8.md`
**Công cụ dự kiến:** Postman Collection + Newman CLI (cùng công cụ với SCRUM-8)

---

## 1. Tiêu chí đánh giá

| Mức | Ý nghĩa |
|---|---|
| Cao | Toàn bộ test case chạy bằng Newman, không cần thao tác tay, assertion xác định rõ PASS/FAIL. |
| Trung bình | Chạy tự động được, nhưng cần dữ liệu chuẩn bị bằng tay một lần hoặc assertion cần người đọc lại. |
| Thấp | Cần thao tác tay ở nhiều bước (giao diện, email, file) hoặc kết quả phụ thuộc phán đoán. |

Các yếu tố xét cho từng test case:

- **Chuẩn bị dữ liệu:** có tạo được bằng API trong pre-request script hay không.
- **Assertion:** kết quả kiểm tra được bằng mã trạng thái và nội dung JSON hay không.
- **Tác dụng phụ:** test có thay đổi dữ liệu, có cần khôi phục sau khi chạy hay không.
- **Phụ thuộc:** có cần dịch vụ ngoài như Mailhog hay upload file hay không.

---

## 2. Tổng hợp đánh giá

| Mã TC | Mức tự động hóa | Điểm vướng chính | Cách xử lý |
|---|---|---|---|
| TC-BOLA-01 | Trung bình | Thêm xe cần VIN và pincode từ email trong Mailhog | Chuẩn bị xe bằng tay một lần; phần kiểm thử chạy tự động |
| TC-BOLA-02 | Cao | Cần đơn hàng có sẵn | Tạo đơn bằng API trong bước setup |
| TC-BOLA-03 | Trung bình | Chưa chắc endpoint tồn tại; có tác dụng phụ | Assertion có nhánh "Không áp dụng"; khôi phục giá trị sau khi chạy |
| TC-BOLA-04 | Cao | Phải giữ đơn ở trạng thái chưa trả hàng | Kiểm tra trạng thái trước khi gửi; bỏ qua nếu sai điều kiện |
| TC-BOLA-05 | Trung bình | Upload video là multipart, Newman cần đường dẫn file | Dùng file `.mp4` nhỏ trong repo hoặc dùng lại video có sẵn |
| TC-BOLA-06 | Cao | So sánh hai phản hồi với nhau | Lưu phản hồi vào biến, so sánh trong test script |

**Kết luận:** 3 test case tự động hóa ở mức Cao, 3 test case ở mức Trung bình. Không có test case nào phải chạy hoàn toàn bằng tay. Điểm vướng lớn nhất là **chuẩn bị dữ liệu** (xe, video), không phải phần kiểm thử.

---

## 3. Phân tích chi tiết

### TC-BOLA-01 – Vị trí GPS xe

- **Chuẩn bị:** Đăng nhập A và B tự động được. Thêm xe cần mã gửi qua email; Mailhog có API đọc email, nhưng việc này làm collection phức tạp hơn. Đề xuất thêm xe bằng tay một lần cho mỗi tài khoản, vì vehicle_id không đổi giữa các lần chạy.
- **Script lấy ID:** Gọi `GET /identity/api/v2/vehicle/vehicles` bằng token B, lưu id vào biến môi trường.
- **Assertion:**
  - 1A: `pm.response.code === 200`.
  - 1B: `pm.expect([403, 404]).to.include(pm.response.code)`, và phản hồi không chứa trường tọa độ.
- **Tác dụng phụ:** Không có.

### TC-BOLA-02 – Đọc đơn hàng

- **Chuẩn bị:** Lấy product_id từ `GET /workshop/api/shop/products`, tạo đơn cho A và B bằng API mua hàng, lưu order_id. Endpoint tạo đơn cần SCRUM-10 xác nhận.
- **Assertion:** 2A trả 200; 2B trả 403 hoặc 404 và phản hồi không chứa email của User B.
- **Tác dụng phụ:** Mỗi lần chạy tạo thêm đơn mới. Chấp nhận được trên lab, hoặc chỉ tạo đơn khi biến `order_id_b` đang trống.

### TC-BOLA-03 – Sửa đơn hàng

- **Assertion có ba nhánh:**
  - Bước đối chứng 3A trả 404 hoặc 405 → đánh dấu **Không áp dụng**, dừng test case.
  - 3B trả 403 hoặc 404 và đơn của B không đổi → PASS.
  - Đơn của B bị thay đổi → FAIL.
- **Tác dụng phụ:** Có. Sau khi chạy, dùng token B khôi phục giá trị ban đầu, hoặc chạy test case này cuối cùng như thứ tự trong tài liệu 10.
- **Rủi ro:** Không dùng Newman để thử nhiều trường khác nhau trên đơn hàng, vì dễ làm hỏng dữ liệu lab.

### TC-BOLA-04 – Trả hàng (đối chứng)

- **Pre-request:** Dùng token B kiểm tra trạng thái đơn. Nếu đơn đã ở trạng thái trả hàng, gọi `pm.execution.skipRequest()` (Postman phiên bản mới) hoặc đánh dấu test là NEED REVIEW.
- **Assertion:** Request 4 trả 403 và trạng thái đơn không đổi.
- **Tác dụng phụ:** Nếu crAPI có lỗi, đơn của B bị trả hàng thật. Khi đó cần tạo đơn mới cho lần chạy sau.

### TC-BOLA-05 – Video (đối chứng)

- **Chuẩn bị:** Newman upload file bằng tham số `--working-dir`. Đề xuất thêm một file `.mp4` rất nhỏ (dưới 100 KB, nội dung không nhạy cảm) vào thư mục `postman/fixtures/`, hoặc dùng lại video của TC-AUTHZ-01 nếu chưa bị xóa.
- **Assertion:** 5A và 5B trả 403 hoặc 404; tên video của B không đổi.
- **Tác dụng phụ:** Nếu crAPI có lỗi, tên video bị đổi. Khôi phục bằng token B.
- **Lưu ý:** Chạy TC-BOLA-05 **trước** TC-AUTHZ-01 nếu dùng chung video, vì TC-AUTHZ-01 xóa video.

### TC-BOLA-06 – So sánh phản hồi

- **Script:** Lưu `pm.response.code` và danh sách khóa JSON của 6A vào biến; ở 6B, so sánh với giá trị đã lưu.
- **Assertion:** Hai phản hồi trong mỗi cặp có cùng mã trạng thái và cùng cấu trúc.
- **Giới hạn:** Bước dò ID liền kề chỉ thử tối đa 5 ID, không lặp vô hạn.

---

## 4. Cấu trúc Collection

Collection đã được viết sẵn tại `postman/N5.2_crAPI_BOLA.postman_collection.json` (23 request, chưa thực thi):

```
N5.2_crAPI_BOLA.postman_collection.json
├── 00 - Setup
│   ├── Login User A, Login User B
│   ├── Get vehicles (A, B)
│   └── Create order (A, B)        # chỉ chạy khi biến order trống
├── TC-BOLA-01 Vehicle location
├── TC-BOLA-02 Order read
├── TC-BOLA-06 Response comparison  # dùng mã trạng thái lưu từ 01B và 02B
├── TC-BOLA-04 Return order (control)
├── TC-BOLA-05 Video (control)      # video_id_b nhập tay hoặc dùng target_video_id
└── TC-BOLA-03 Order update        # chạy cuối
```

- Biến được khai báo trong collection, giống cách collection của SCRUM-7. Mật khẩu để `REPLACE_WITH_LAB_PASSWORD`; người thực thi điền khi chạy, không commit giá trị thật.
- Request có ghi chú `CAN XAC MINH` cần được kiểm tra trước, theo mục 3 của tài liệu 12.
- Tên test trong script bắt đầu bằng mã TC, ví dụ `TC-BOLA-01B: User A không xem được vị trí xe của User B`, để báo cáo Newman dễ đối chiếu.

**Lệnh chạy dự kiến:**

```
newman run postman/N5.2_crAPI_BOLA.postman_collection.json --env-var "user_a_password=<mật khẩu lab>" --env-var "user_b_password=<mật khẩu lab>"
```

---

## 5. Khả năng tích hợp vào hệ thống kiểm thử tự động của nhóm

- Collection chạy được bằng Newman, nên có thể được nhánh `feature/newman-engine` gọi như các collection khác.
- Test case BOLA có cấu trúc lặp lại: **hai tài khoản, một ID đối tượng, một endpoint**. Có thể chuyển thành mẫu dữ liệu (data-driven) để kiểm thử thêm đối tượng mới mà không cần viết request mới.
- Các công cụ quét tự động như OWASP ZAP khó phát hiện BOLA, vì cần hiểu "đối tượng này thuộc về ai". Vì vậy test case BOLA nên được viết tay và chạy bằng Newman, còn ZAP dùng cho các nhóm lỗi khác.