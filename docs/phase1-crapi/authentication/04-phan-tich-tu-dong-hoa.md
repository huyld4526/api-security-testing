# PHÂN TÍCH KHẢ NĂNG TỰ ĐỘNG HÓA KIỂM THỬ AUTHENTICATION

**Chương trình:** Học kỳ Doanh nghiệp VNPT  
**Nhóm:** 15  
**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend  
**Mã công việc:** SCRUM-5  
**Môi trường:** OWASP crAPI – localhost  
**Trạng thái:** Phân tích thiết kế, chưa thực thi

## 1. Mục tiêu

- Đánh giá khả năng tự động hóa của 7 Test Case Authentication đã thiết kế.
- Xác định công cụ, dữ liệu đầu vào, điều kiện tiên quyết và tiêu chí kiểm tra.
- Xác định các bước cần thực hiện thủ công hoặc cần hỗ trợ bổ sung.
- Đề xuất quy trình kiểm thử có thể tái tạo và tích hợp vào hệ thống kiểm thử bảo mật API tự động trong các giai đoạn sau.

## 2. Phạm vi và căn cứ

Tài liệu dựa trên `03-test-case-authentication.md` và quy ước trong `Test-Case-Template.md`. Giữ nguyên mã và mục tiêu của 7 Test Case. Chỉ kiểm thử crAPI local được cấp phép, sử dụng tài khoản lab riêng. Không thực hiện trên hệ thống VNPT hoặc hệ thống bên ngoài khi chưa được phép.

SCRUM-5 phân tích và đề xuất thiết kế tự động hóa. SCRUM-6 xây dựng Postman Collection, thực thi và ghi nhận kết quả. Việc triển khai Jenkins, Jest và hệ thống tự động hóa hoàn chỉnh thuộc các giai đoạn tiếp theo.

## 3. Tiêu chí đánh giá

| Tiêu chí   | Nội dung                                                          |
| ---------- | ----------------------------------------------------------------- |
| Dữ liệu    | Có thể chuẩn bị dữ liệu kiểm thử ổn định và tái tạo               |
| Thực thi   | Có thể gửi request và quản lý chuỗi request tự động               |
| Assertion  | Có thể xác định kết quả mong đợi bằng kiểm tra máy đọc được       |
| Trạng thái | Có thể kiểm soát trạng thái tài khoản, token và môi trường        |
| Phụ thuộc  | Có cần thao tác giao diện, email hoặc chuẩn bị thủ công hay không |

Phân loại định tính:

- **Cao:** Có thể tự động hóa chuỗi request và assertion bằng công cụ API sau khi chuẩn bị dữ liệu chuẩn.
- **Có điều kiện:** Có thể tự động hóa khi đáp ứng điều kiện môi trường hoặc fixture đặc biệt.
- **Một phần:** Một số bước có thể tự động hóa nhưng còn phụ thuộc thao tác, trạng thái hoặc chính sách chưa xác định.

Không sử dụng tỷ lệ phần trăm cho từng Test Case vì chưa có số liệu thực nghiệm hoặc thang điểm định lượng đã thống nhất.

## 4. Đánh giá tổng quan

| Test Case   | Nội dung                       | Khả năng     | Công cụ đề xuất                    | Điều kiện chính                                   |
| ----------- | ------------------------------ | ------------ | ---------------------------------- | ------------------------------------------------- |
| TC-AUTHN-01 | Đăng nhập hợp lệ               | Cao          | Postman/Newman                     | Tài khoản lab hoạt động                           |
| TC-AUTHN-02 | Đăng nhập sai mật khẩu         | Cao          | Postman/Newman                     | Tài khoản đối chứng, mật khẩu sai cố định         |
| TC-AUTHN-03 | Truy cập không có JWT          | Cao          | Postman/Newman                     | API đối chứng yêu cầu xác thực                    |
| TC-AUTHN-04 | JWT chữ ký không hợp lệ        | Cao          | Postman/Newman                     | Fixture chữ ký sai đáng tin cậy                   |
| TC-AUTHN-05 | JWT hết hạn                    | Có điều kiện | Newman hoặc Jest + Axios           | JWT ký hợp lệ đã hết hạn                          |
| TC-AUTHN-06 | Giới hạn xác minh OTP thất bại | Một phần     | Postman/Newman hoặc Jest + Axios   | OTP độc lập, giới hạn thử và khôi phục trạng thái |
| TC-AUTHN-07 | Hiệu lực JWT sau Logout        | Một phần     | Postman/Newman, công cụ UI nếu cần | Chính sách Logout và thao tác đăng xuất           |

## 5. Phân tích chi tiết

### 5.1. TC-AUTHN-01 – Đăng nhập bằng thông tin hợp lệ

- API: `POST /identity/api/auth/login`.
- Dữ liệu: `test_email`, `test_password`; tài khoản không khóa và không yêu cầu MFA.
- Tự động hóa: gửi request, kiểm tra HTTP 200, kiểm tra trường token không rỗng, lưu token vào biến cục bộ, gọi verify và API phương tiện để xác nhận hiệu lực.
- Assertion: phản hồi không chứa mật khẩu; token sử dụng được trên API đối chứng.
- Điều kiện: xác nhận tên trường token và cấu trúc response thực tế trước khi viết script.
- Công cụ: Postman Tests và Newman; Jest + Axios là lựa chọn thay thế.
- Đánh giá: Cao. Đây là ca đối chứng cho các ca kiểm thử âm.

### 5.2. TC-AUTHN-02 – Đăng nhập bằng mật khẩu không hợp lệ

- API: `POST /identity/api/auth/login`.
- Dữ liệu: tài khoản lab tồn tại và một mật khẩu sai cố định.
- Tự động hóa: xác nhận ca đăng nhập đúng hoạt động; gửi request sai mật khẩu; kiểm tra status và body.
- Assertion: HTTP 401, không cấp JWT hoặc phiên xác thực mới. Không nhầm token cũ trong biến môi trường với token mới trong response.
- Điều kiện: tài khoản không khóa, không yêu cầu MFA; không thử mật khẩu hàng loạt.
- Công cụ: Postman/Newman.
- Đánh giá: Cao.

### 5.3. TC-AUTHN-03 – Truy cập API khi không có JWT

- API: `GET /identity/api/v2/vehicle/vehicles`.
- Dữ liệu: tài khoản có phương tiện thử nghiệm, JWT hợp lệ dùng làm đối chứng.
- Tự động hóa: gọi API có JWT để xác nhận hoạt động; gửi request độc lập không có Authorization, API Key hoặc cookie xác thực.
- Assertion: request không xác thực bị từ chối (ưu tiên 401), không trả dữ liệu phương tiện riêng tư.
- Điều kiện: không kế thừa Authorization từ collection, kiểm soát cookie và xác nhận chính sách bảo vệ API.
- Công cụ: Postman/Newman.
- Đánh giá: Cao.

### 5.4. TC-AUTHN-04 – Xác thực JWT có chữ ký không hợp lệ

- API: `POST /identity/api/auth/verify` và `GET /identity/api/v2/vehicle/vehicles`.
- Dữ liệu: JWT hợp lệ đối chứng và fixture `invalid_token` được chuẩn bị trong lab.
- Tự động hóa: gửi fixture đến verify và API phương tiện; kiểm tra hai phản hồi độc lập.
- Assertion: verify trả 401; API phương tiện từ chối và không trả dữ liệu riêng tư.
- Điều kiện: fixture phải đại diện cho lỗi chữ ký, không chỉ là chuỗi sai cú pháp; không chứa dữ liệu tài khoản thật.
- Công cụ: Postman/Newman hoặc Jest + Axios.
- Đánh giá: Cao sau khi fixture được chuẩn bị và xác nhận.

### 5.5. TC-AUTHN-05 – Xác thực JWT đã hết hạn

- API: `POST /identity/api/auth/verify` và `GET /identity/api/v2/vehicle/vehicles`.
- Dữ liệu: JWT còn hạn đối chứng và `expired_token` có chữ ký hợp lệ nhưng đã hết hạn.
- Tự động hóa: kiểm tra token đối chứng, gửi token hết hạn, kiểm tra status và dữ liệu phản hồi.
- Assertion: token hết hạn bị từ chối (ưu tiên 401), không trả dữ liệu riêng tư.
- Điều kiện: ghi nhận exp và thời gian máy chủ; có thể chuẩn bị môi trường lab riêng với thời hạn token ngắn. Không sửa exp làm mất chữ ký rồi coi đó là kiểm thử hết hạn.
- Công cụ: Newman hoặc Jest + Axios.
- Đánh giá: Có điều kiện. Nếu chưa có fixture phù hợp, ghi BLOCKED thay vì PASS hoặc FAIL.

### 5.6. TC-AUTHN-06 – Kiểm tra giới hạn xác minh OTP thất bại

- API: `POST /identity/api/auth/forget-password`, `POST /identity/api/auth/v2/check-otp`, `POST /identity/api/auth/v3/check-otp`.
- Dữ liệu: hai lượt OTP độc lập trên tài khoản lab riêng, dữ liệu theo Test Case gốc.
- Tự động hóa: gửi yêu cầu, ghi nhận phản hồi của các lần xác minh sai trong giới hạn đã thống nhất, so sánh hai phiên bản và tổng hợp kết quả.
- Assertion: OTP sai không làm đổi mật khẩu; cơ chế kiểm soát thất bại đáp ứng chính sách. Chú thích Controller mô tả v3 vô hiệu hóa OTP sau 10 lần sai, nhưng cần xác nhận thực tế.
- Phụ thuộc: xác nhận Request Model, chuẩn bị OTP độc lập, kiểm tra trạng thái tài khoản và khôi phục dữ liệu nếu cần. Không dò tìm OTP đúng, không chạy vòng lặp không giới hạn, không dùng tài khoản chung.
- Công cụ: Postman/Newman hoặc Jest + Axios; có thể nghiên cứu tích hợp nguồn email lab sau khi xác nhận giao diện hỗ trợ.
- Đánh giá: Một phần. Không kết luận v2 hoặc v3 an toàn chỉ dựa trên status code.

### 5.7. TC-AUTHN-07 – Kiểm tra hiệu lực JWT sau khi Logout

- API: Logout trên giao diện; `GET /identity/api/v2/vehicle/vehicles`; `POST /identity/api/auth/verify`.
- Dữ liệu: JWT còn hạn của tài khoản lab.
- Tự động hóa: kiểm tra API trước Logout, kiểm tra lại token cũ sau Logout và so sánh phản hồi.
- Assertion: Client kết thúc trạng thái đăng nhập; nếu chính sách yêu cầu thu hồi ngay thì token cũ phải bị từ chối.
- Phụ thuộc: thao tác Logout trên giao diện và chính sách thu hồi token. Không giả định có endpoint Logout riêng. Nếu chưa xác định chính sách, ghi NEED REVIEW cho kết quả phía Backend.
- Công cụ: Postman/Newman cho request; có thể dùng Playwright cho thao tác UI trong giai đoạn sau nếu cần.
- Đánh giá: Một phần.

## 6. Vai trò của công cụ

| Công cụ      | Vai trò                                             | Phạm vi sử dụng                                           |
| ------------ | --------------------------------------------------- | --------------------------------------------------------- |
| Postman      | Thiết kế request, biến môi trường, assertion        | SCRUM-6                                                   |
| Newman       | Chạy Postman Collection bằng CLI và xuất báo cáo    | Giai đoạn tự động hóa                                     |
| Jest + Axios | Viết kịch bản kiểm thử API bằng JavaScript          | Khi cần logic và quản lý dữ liệu linh hoạt                |
| Jenkins      | Điều phối thực thi kiểm thử, lưu báo cáo            | Giai đoạn tích hợp CI                                     |
| OWASP ZAP    | Hỗ trợ đánh giá bảo mật động trong phạm vi cho phép | Bổ sung, không thay thế assertion nghiệp vụ               |
| SonarQube    | Phân tích mã nguồn tĩnh                             | Khi có mã nguồn cần đánh giá; không thay thế kiểm thử API |
| GitHub       | Quản lý phiên bản tài liệu, collection và script    | Xuyên suốt                                                |
| Jira         | Quản lý công việc, lỗi và trạng thái xử lý          | Xuyên suốt                                                |

Ưu tiên Postman/Newman trước để tái sử dụng collection. Không bắt buộc viết lại toàn bộ Test Case bằng Jest + Axios nếu Newman đã đáp ứng yêu cầu.

## 7. Lộ trình và bàn giao

- Ưu tiên 1: TC-AUTHN-01 đến TC-AUTHN-04 bằng Postman/Newman.
- Ưu tiên 2: chuẩn bị fixture cho TC-AUTHN-05.
- Ưu tiên 3: hoàn thiện quản lý trạng thái OTP và xác minh chính sách Logout cho TC-AUTHN-06, TC-AUTHN-07.
- SCRUM-5 bàn giao tài liệu nghiên cứu, danh sách API, bộ Test Case, mẫu chung và tài liệu phân tích này.
- SCRUM-6 tạo collection, thực thi, ghi nhận kết quả, evidence và phản hồi về khả năng tự động hóa thực tế.
- Leader review kết quả, thống nhất các điều chỉnh trước khi tích hợp vào hệ thống tự động hóa nhiều ứng dụng.

## 8. Kết luận và giới hạn

Trong 7 Test Case, 4 ca có khả năng tự động hóa cao, 1 ca có điều kiện và 2 ca có khả năng tự động hóa một phần. Đây là đánh giá thiết kế, không phải tỷ lệ tự động hóa đã đạt được. Chưa chạy collection, chưa đo KPI, chưa xác nhận hành vi OTP, chính sách Logout hoặc sự tương đồng giữa mã nguồn và Docker image đang chạy. Phân loại, công cụ và thứ tự ưu tiên là đề xuất cần được nhóm thống nhất.

## 9. Tài liệu tham chiếu

- `03-test-case-authentication.md` – bộ 7 Test Case Authentication của SCRUM-5.
- `Test-Case-Template.md` – quy ước Test Case chung.
