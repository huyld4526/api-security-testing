# SCRUM-14 – PHÂN TÍCH YÊU CẦU TESTING ENGINE

**Dự án:** T6 – Automated Testing Engine – C2
**Nhóm:** N5.2 – Nhóm 15
**Mã công việc:** SCRUM-14
**Tên công việc:** Phân tích yêu cầu và thiết kế kiến trúc Testing Engine
**Phiên bản:** 1.0

---

## 1. Tổng quan

### 1.1. Giới thiệu

Trong phạm vi dự án T6 – Automated Testing Engine, Testing Engine là thành phần thực hiện kiểm thử API tự động thông qua công cụ Newman. Thành phần này có nhiệm vụ tiếp nhận cấu hình kiểm thử, thực thi các Postman Collection, theo dõi quá trình chạy, thu thập kết quả và tổng hợp báo cáo.

Testing Engine được phát triển trên nền tảng Node.js, sử dụng kết hợp Newman CLI và Newman Library nhằm đáp ứng nhu cầu thực thi kiểm thử theo nhiều phương thức khác nhau.

### 1.2. Mục đích

Việc phân tích yêu cầu Testing Engine nhằm xác định các chức năng, dữ liệu đầu vào, dữ liệu đầu ra và các yêu cầu cần thiết trong quá trình xây dựng hệ thống.

Kết quả phân tích được sử dụng làm cơ sở cho việc thiết kế kiến trúc, xây dựng cấu trúc mã nguồn và triển khai các chức năng của Testing Engine trong những công việc tiếp theo.

### 1.3. Bối cảnh dự án

Theo kiến trúc đề xuất của nhóm, hệ thống được tổ chức thành các thành phần chính:

- **Lõi quản trị Kiwi TCMS:** Quản lý nhiều ứng dụng, Test Plan, Test Case, Test Run và lịch sử Re-test.
- **Web Portal:** Cung cấp giao diện nhập thông tin mục tiêu kiểm thử, cấu hình Role, kích hoạt quá trình kiểm thử và theo dõi kết quả.
- **Multi-Engine Runner:** Thực thi các công cụ kiểm thử tự động như Newman, OWASP ZAP và Schemathesis.
- **Đối tượng kiểm thử:** Bao gồm Microservice/REST API, Web Application và Mobile Application trong môi trường lab.

Trong phạm vi Cặp 2, nhóm tập trung nghiên cứu và phát triển thành phần Multi-Engine Runner, trong đó Newman là công cụ được sử dụng để thực thi kiểm thử API tự động.

---

## 2. Mục tiêu của Testing Engine

Testing Engine được xây dựng nhằm đáp ứng các mục tiêu sau:

1. Tiếp nhận thông tin và cấu hình cho một lần thực thi kiểm thử.
2. Tiếp nhận Postman Collection và Postman Environment làm dữ liệu đầu vào.
3. Kiểm tra tính hợp lệ của dữ liệu trước khi thực thi.
4. Thực thi Postman Collection thông qua Newman CLI hoặc Newman Library.
5. Theo dõi trạng thái và tiến trình thực thi.
6. Thu thập kết quả kiểm thử của từng Request và từng Test Case.
7. Tổng hợp kết quả kiểm thử thành báo cáo.
8. Cung cấp dữ liệu kết quả cho Web Portal và các thành phần liên quan.
9. Kiểm soát phạm vi, thời gian và tài nguyên trong quá trình thực thi.
10. Tạo nền tảng để tích hợp thêm các công cụ kiểm thử khác trong tương lai.

---

## 3. Phạm vi hệ thống

### 3.1. Phạm vi thực hiện

Testing Engine tập trung vào các chức năng liên quan đến quá trình thực thi kiểm thử API tự động bằng Newman, bao gồm:

- Tiếp nhận yêu cầu kiểm thử.
- Tiếp nhận Postman Collection.
- Tiếp nhận Postman Environment.
- Kiểm tra dữ liệu đầu vào.
- Kiểm tra phạm vi mục tiêu kiểm thử.
- Khởi tạo phiên thực thi.
- Lựa chọn phương thức chạy Newman.
- Thực thi các Request và Test Script trong Collection.
- Theo dõi quá trình thực thi.
- Thu thập và xử lý kết quả.
- Tổng hợp kết quả kiểm thử.
- Tạo dữ liệu báo cáo.
- Cung cấp kết quả cho các thành phần liên quan.

### 3.2. Phạm vi không thực hiện

Các chức năng sau không thuộc trọng tâm phát triển của Testing Engine trong phạm vi công việc này:

- Xây dựng giao diện Web Portal hoàn chỉnh.
- Phát triển hệ thống quản trị Kiwi TCMS.
- Phát triển công cụ OWASP ZAP.
- Phát triển công cụ Schemathesis.
- Xây dựng ứng dụng Web hoặc Mobile làm đối tượng kiểm thử.
- Quản lý toàn bộ Test Plan và Test Case của dự án.
- Thực hiện kiểm thử trên các hệ thống không thuộc phạm vi lab được cho phép.

---

## 4. Định hướng công nghệ

### 4.1. Node.js

Node.js được sử dụng làm nền tảng phát triển Testing Engine, cho phép xây dựng ứng dụng phía máy chủ và tích hợp các thư viện phục vụ quá trình thực thi kiểm thử.

### 4.2. Newman CLI

Newman CLI cho phép thực thi Postman Collection thông qua dòng lệnh.

Các chức năng dự kiến sử dụng:

- Chạy Postman Collection từ đường dẫn được cung cấp.
- Truyền thông tin Environment.
- Cấu hình các tham số thực thi.
- Theo dõi kết quả thông qua đầu ra của tiến trình.
- Thu thập mã thoát và thông tin lỗi.
- Hỗ trợ xuất báo cáo sau khi thực thi.

Newman CLI phù hợp với các trường hợp cần chạy Collection độc lập hoặc tích hợp vào quy trình tự động hóa.

### 4.3. Newman Library

Newman Library cho phép tích hợp trực tiếp chức năng thực thi Postman Collection vào ứng dụng Node.js.

Các chức năng dự kiến sử dụng:

- Khởi tạo quá trình chạy Collection từ mã nguồn Node.js.
- Truyền Collection và Environment vào quá trình thực thi.
- Theo dõi các sự kiện trong quá trình chạy.
- Thu thập kết quả của từng Request.
- Xử lý lỗi phát sinh.
- Nhận kết quả sau khi quá trình thực thi hoàn tất.

Newman Library phù hợp với việc tích hợp Testing Engine vào hệ thống có giao diện và các thành phần xử lý riêng.

### 4.4. Định hướng kết hợp Newman CLI và Newman Library

Testing Engine sử dụng kết hợp Newman CLI và Newman Library nhằm tận dụng ưu điểm của cả hai phương thức.

| Tiêu chí                | Newman CLI                              | Newman Library                          |
| ----------------------- | --------------------------------------- | --------------------------------------- |
| Phương thức sử dụng     | Dòng lệnh                               | Tích hợp trong Node.js                  |
| Thực thi Collection     | Có                                      | Có                                      |
| Truyền Environment      | Có                                      | Có                                      |
| Theo dõi quá trình chạy | Thông qua đầu ra tiến trình             | Thông qua sự kiện                       |
| Thu thập kết quả        | Thông qua kết quả tiến trình và báo cáo | Thông qua callback và sự kiện           |
| Khả năng tích hợp       | Phù hợp chạy độc lập hoặc tự động hóa   | Phù hợp tích hợp trực tiếp vào ứng dụng |

Việc lựa chọn phương thức thực thi sẽ được quản lý thông qua cấu hình của Testing Engine. Hai phương thức cần sử dụng chung quy trình kiểm tra đầu vào và quy tắc tổng hợp kết quả để bảo đảm tính nhất quán.

---

## 5. Đối tượng sử dụng và các thành phần liên quan

| Thành phần          | Chức năng và vai trò                                              |
| ------------------- | ----------------------------------------------------------------- |
| Web Portal          | Gửi yêu cầu kiểm thử, cung cấp cấu hình và hiển thị kết quả       |
| Testing Engine      | Tiếp nhận yêu cầu, quản lý quá trình thực thi và tổng hợp kết quả |
| Newman CLI          | Thực thi Postman Collection thông qua dòng lệnh                   |
| Newman Library      | Tích hợp chức năng thực thi Collection vào Node.js                |
| Postman Collection  | Chứa các Request, cấu hình và Test Script                         |
| Postman Environment | Cung cấp các biến môi trường phục vụ kiểm thử                     |
| Target API          | API thuộc phạm vi lab được phép kiểm thử                          |
| Kiwi TCMS           | Quản lý Test Plan, Test Case, Test Run và lịch sử Re-test         |

---

## 6. Phân tích yêu cầu chức năng

### FR-01. Tiếp nhận yêu cầu kiểm thử

Testing Engine cần có khả năng tiếp nhận yêu cầu thực thi kiểm thử từ thành phần gọi hệ thống.

Thông tin yêu cầu bao gồm:

- Tên lần chạy kiểm thử.
- Postman Collection.
- Postman Environment.
- Phạm vi mục tiêu kiểm thử.
- Phương thức thực thi Newman.
- Thời gian thực thi tối đa.
- Các thông tin cấu hình liên quan.

**Kết quả mong đợi:** Testing Engine tiếp nhận yêu cầu và chuyển sang bước kiểm tra dữ liệu đầu vào. Run ID không cần được cung cấp từ bên ngoài mà sẽ do hệ thống tạo sau khi dữ liệu đầu vào và phạm vi kiểm thử được xác nhận hợp lệ.

### FR-02. Kiểm tra dữ liệu đầu vào

Testing Engine cần kiểm tra tính hợp lệ của dữ liệu trước khi bắt đầu thực thi.

Các nội dung cần kiểm tra:

- Postman Collection có được cung cấp hay không.
- Cấu trúc Collection có hợp lệ hay không.
- Environment có hợp lệ nếu được cung cấp hay không.
- Phương thức thực thi có nằm trong danh sách hỗ trợ hay không.
- Các thông tin cấu hình có đáp ứng yêu cầu hay không.
- Phạm vi mục tiêu kiểm thử có được khai báo hay không.
- Giới hạn thời gian thực thi có hợp lệ hay không.

**Kết quả mong đợi:**

- Nếu dữ liệu hợp lệ, hệ thống cho phép tiếp tục thực thi.
- Nếu dữ liệu không hợp lệ, hệ thống từ chối thực thi và trả về thông báo lỗi tương ứng.

### FR-03. Khởi tạo phiên kiểm thử

Testing Engine cần có khả năng khởi tạo một phiên thực thi mới sau khi dữ liệu đầu vào được xác nhận hợp lệ.

Thông tin phiên kiểm thử bao gồm:

- Run ID.
- Tên phiên kiểm thử.
- Thời điểm bắt đầu.
- Phương thức thực thi.
- Cấu hình sử dụng.
- Trạng thái thực thi.
- Thời điểm kết thúc.

Các trạng thái dự kiến:

| Trạng thái | Ý nghĩa |
| ---------- | ------- |
| PENDING    | Phiên kiểm thử đang chờ thực thi |
| VALIDATING | Hệ thống đang kiểm tra dữ liệu đầu vào và phạm vi |
| RUNNING    | Đang thực thi kiểm thử |
| COMPLETED  | Phiên kiểm thử đã hoàn thành |
| FAILED     | Phiên kiểm thử không thể hoàn thành do lỗi hệ thống hoặc lỗi thực thi |
| TIMEOUT    | Phiên kiểm thử vượt quá thời gian cho phép |
| CANCELLED  | Phiên kiểm thử đã bị hủy |

### FR-04. Thực thi Postman Collection

Testing Engine cần thực thi Postman Collection thông qua Newman CLI hoặc Newman Library.

Các yêu cầu bao gồm:

- Nhận Collection và Environment.
- Khởi tạo quá trình thực thi.
- Truyền các tham số cấu hình cần thiết.
- Thực hiện các Request theo cấu trúc Collection.
- Thực thi các Test Script được định nghĩa trong Collection.
- Thu thập kết quả sau khi thực thi.
- Xử lý các lỗi phát sinh trong quá trình chạy.

### FR-05. Theo dõi quá trình thực thi

Testing Engine cần theo dõi trạng thái và tiến trình thực thi của từng phiên kiểm thử.

Các thông tin cần theo dõi:

- Thời điểm bắt đầu.
- Request đang được thực thi.
- Tổng số Request.
- Số lượng Request đã thực thi.
- Tổng số Test.
- Số lượng Test thành công.
- Số lượng Test thất bại.
- Lỗi phát sinh trong quá trình chạy.
- Thời điểm kết thúc.

Thông tin này được sử dụng để theo dõi quá trình kiểm thử và cung cấp dữ liệu cho Web Portal.

### FR-06. Thu thập kết quả kiểm thử

Sau khi quá trình thực thi hoàn tất, Testing Engine cần thu thập kết quả từ Newman.

Các thông tin cần thu thập:

- Tên Postman Collection.
- Tên Request.
- Tên Test.
- Trạng thái Pass/Fail.
- HTTP Status Code.
- Thời gian phản hồi.
- Thông tin lỗi nếu có.
- Tổng số Request đã thực thi.
- Tổng số Assertion đã thực thi trong các Test Script.
- Số lượng Assertion thành công.
- Số lượng Assertion thất bại.
- Tổng thời gian thực thi.

Một Test Script có thể chứa một hoặc nhiều Assertion, do đó số lượng Assertion không nhất thiết bằng số lượng Test Script hoặc Request. Các thông tin nhạy cảm như mật khẩu, Access Token và Refresh Token không được đưa vào báo cáo dưới dạng văn bản thuần.

### FR-07. Tổng hợp kết quả kiểm thử

Testing Engine cần tổng hợp kết quả sau mỗi lần thực thi.

Các thông tin tổng hợp bao gồm:

- Tổng số Request được thực thi.
- Tổng số Assertion được thực thi.
- Số lượng Assertion thành công (Passed Assertions).
- Số lượng Assertion thất bại (Failed Assertions).
- Số lượng lỗi phát sinh trong quá trình thực thi hoặc xử lý kết quả (Errors).
- Tổng thời gian thực thi.
- Trạng thái chung của phiên kiểm thử.

Cần phân biệt kết quả của Assertion với trạng thái của toàn bộ phiên kiểm thử. Một Assertion thất bại không đồng nghĩa với việc Testing Engine gặp lỗi vận hành. Quy tắc xác định trạng thái chung của phiên kiểm thử sẽ được thống nhất trong quá trình thiết kế chi tiết.

### FR-08. Xuất báo cáo kiểm thử

Testing Engine cần hỗ trợ tạo báo cáo từ dữ liệu kết quả thu thập được.

Các định dạng báo cáo dự kiến:

- **JSON:** Lưu trữ dữ liệu kết quả có cấu trúc và phục vụ trao đổi dữ liệu giữa Testing Engine với các thành phần khác.
- **JUnit XML:** Hỗ trợ tích hợp kết quả với các hệ thống quản lý hoặc theo dõi kiểm thử.
- **HTML:** Phục vụ việc xem kết quả kiểm thử trực quan khi được tích hợp thêm công cụ tạo báo cáo phù hợp.

CLI Output là thông tin hiển thị trong quá trình thực thi bằng dòng lệnh, không được xem là một định dạng báo cáo lưu trữ chính. Báo cáo cần thể hiện được thông tin tổng quan của phiên kiểm thử và kết quả chi tiết của từng Request, Test Script hoặc Assertion phù hợp với dữ liệu Newman cung cấp.

### FR-09. Xử lý lỗi trong quá trình thực thi

Testing Engine cần phát hiện và xử lý các lỗi có thể phát sinh trong quá trình hoạt động.

Các trường hợp lỗi bao gồm:

- Collection không tồn tại hoặc không hợp lệ.
- Environment không hợp lệ.
- Không thể khởi tạo Newman.
- Không thể kết nối đến Target API.
- Request thực thi không thành công.
- Quá trình thực thi vượt quá thời gian cho phép.
- Newman phát sinh lỗi trong quá trình chạy.
- Không thể tạo hoặc lưu báo cáo.

Các lỗi cần được phân loại và ghi nhận để phục vụ việc kiểm tra, phân tích và khắc phục.

### FR-10. Kiểm soát giới hạn thực thi

Testing Engine cần tuân thủ các giới hạn được cấu hình cho từng phiên kiểm thử.

Các giới hạn bao gồm:

- Phạm vi Target API được phép kiểm thử.
- Thời gian thực thi tối đa.
- Số lượng Request hoặc mức thực thi được phép.
- Tài nguyên được sử dụng trong quá trình chạy.

Việc kiểm soát giới hạn nhằm bảo đảm quá trình kiểm thử diễn ra trong phạm vi lab được cho phép.

Chi tiết cấu hình và cơ chế kiểm soát sẽ được triển khai trong SCRUM-16.

### FR-11. Cung cấp và lưu trữ kết quả

Testing Engine cần cung cấp kết quả kiểm thử theo định dạng có cấu trúc để các thành phần khác có thể tiếp nhận và xử lý.

Thông tin cần được quản lý bao gồm:

- Run ID.
- Cấu hình của phiên kiểm thử.
- Thời điểm bắt đầu và kết thúc.
- Trạng thái thực thi.
- Kết quả chi tiết từng Test.
- Báo cáo tổng hợp.
- Thông tin lỗi phát sinh.

Trong phạm vi SCRUM-14, Testing Engine tập trung chuẩn hóa và cung cấp dữ liệu kết quả theo cấu trúc thống nhất để các thành phần khác có thể tiếp nhận. Cơ chế lưu trữ tập trung và đồng bộ trực tiếp kết quả với Kiwi TCMS sẽ được xác định trong thiết kế tổng thể của hệ thống; nội dung này chưa được xem là chức năng tích hợp đã triển khai trong phạm vi tài liệu hiện tại.

---

## 7. Phân tích yêu cầu phi chức năng

### NFR-01. Khả năng mở rộng

Testing Engine cần được thiết kế theo hướng module hóa, cho phép tích hợp thêm các công cụ kiểm thử khác như OWASP ZAP và Schemathesis trong tương lai.

Việc bổ sung công cụ mới không nên ảnh hưởng đến toàn bộ cấu trúc và chức năng hiện có của hệ thống.

### NFR-02. Khả năng bảo trì

Mã nguồn cần được tổ chức thành các module có chức năng và trách nhiệm rõ ràng.

Các thành phần cần được tách biệt để thuận tiện cho việc kiểm tra, sửa lỗi, nâng cấp và phát triển thêm chức năng.

### NFR-03. Độ tin cậy

Testing Engine cần bảo đảm quá trình thực thi được quản lý và ghi nhận trạng thái rõ ràng.

Khi xảy ra lỗi, hệ thống cần ghi nhận thông tin lỗi và bảo toàn các kết quả đã thu thập được trong khả năng cho phép.

### NFR-04. Bảo mật

Testing Engine cần đáp ứng các yêu cầu bảo mật sau:

- Chỉ thực thi kiểm thử trên các mục tiêu thuộc phạm vi lab được cho phép.
- Kiểm tra dữ liệu đầu vào trước khi thực thi.
- Không lưu mật khẩu và Token trong báo cáo dưới dạng văn bản thuần.
- Không đưa thông tin xác thực hoặc dữ liệu nhạy cảm lên GitHub.
- Kiểm soát quyền truy cập vào dữ liệu cấu hình và kết quả kiểm thử.
- Hạn chế việc ghi nhận các thông tin nhạy cảm trong log.

### NFR-05. Khả năng theo dõi

Hệ thống cần ghi nhận thông tin log trong quá trình hoạt động.

Log cần hỗ trợ theo dõi trạng thái thực thi, xác định lỗi và phục vụ việc phân tích khi có sự cố.

### NFR-06. Khả năng tương thích

Testing Engine được phát triển trên nền tảng Node.js và sử dụng Newman CLI, Newman Library.

Các phiên bản công nghệ cần được thống nhất trong quá trình khởi tạo môi trường phát triển và triển khai.

### NFR-07. Hiệu năng

Testing Engine cần thực thi Collection trong giới hạn thời gian và tài nguyên được cấu hình.

Hiệu năng thực tế cần được đánh giá thông qua quá trình chạy thử và kiểm thử trên môi trường lab.

---

## 8. Phân tích dữ liệu đầu vào và đầu ra

### 8.1. Dữ liệu đầu vào

Testing Engine cần tiếp nhận các dữ liệu sau để thực hiện một phiên kiểm thử:

| STT | Dữ liệu           | Mô tả                                 | Bắt buộc |
| --- | ----------------- | ------------------------------------- | -------- |
| 1   | Run ID            | Mã định danh phiên kiểm thử do hệ thống tự tạo sau khi dữ liệu đầu vào và phạm vi hợp lệ | Hệ thống tự tạo |
| 2   | Collection        | Postman Collection cần thực thi       | Có       |
| 3   | Environment       | Cấu hình môi trường kiểm thử          | Không    |
| 4   | Target Scope      | Phạm vi API được phép kiểm thử        | Có       |
| 5   | Runner Mode       | Phương thức thực thi CLI hoặc Library | Có       |
| 6   | Timeout           | Thời gian thực thi tối đa             | Có       |
| 7   | Additional Config | Các cấu hình bổ sung phục vụ quá trình thực thi, nếu có | Không |

### 8.2. Dữ liệu đầu ra

Sau khi hoàn thành quá trình thực thi, Testing Engine cần tạo ra các dữ liệu sau:

| STT | Dữ liệu        | Mô tả                       |
| --- | -------------- | --------------------------- |
| 1   | Run ID | Mã định danh phiên kiểm thử do hệ thống tạo |
| 2   | Status | Trạng thái thực thi của phiên kiểm thử |
| 3   | Total Requests | Tổng số Request được thực thi |
| 4   | Total Assertions | Tổng số Assertion được thực thi trong các Test Script |
| 5   | Passed Assertions | Số lượng Assertion đáp ứng điều kiện mong đợi |
| 6   | Failed Assertions | Số lượng Assertion không đáp ứng điều kiện mong đợi |
| 7   | Errors | Số lượng lỗi phát sinh trong quá trình thực thi hoặc xử lý kết quả |
| 8   | Duration | Tổng thời gian thực thi |
| 9   | Results | Kết quả chi tiết của Request, Test Script và Assertion theo dữ liệu Newman cung cấp |
| 10  | Report | Dữ liệu báo cáo kiểm thử |
| 11  | Error Message | Thông tin lỗi nếu có |

---

## 9. Quy trình hoạt động tổng quát

Quy trình hoạt động của Testing Engine được xác định như sau:

1. Web Portal hoặc thành phần gọi gửi yêu cầu kiểm thử.
2. Testing Engine tiếp nhận yêu cầu và thông tin cấu hình.
3. Kiểm tra tính hợp lệ của dữ liệu đầu vào.
4. Kiểm tra phạm vi mục tiêu và giới hạn thực thi.
5. Khởi tạo phiên kiểm thử.
6. Lựa chọn phương thức thực thi Newman CLI hoặc Newman Library.
7. Thực thi Postman Collection.
8. Theo dõi trạng thái và tiến trình thực thi.
9. Thu thập kết quả từ Newman.
10. Tổng hợp kết quả kiểm thử.
11. Tạo báo cáo.
12. Cung cấp kết quả cho thành phần gọi.
13. Lưu trữ thông tin phiên chạy để phục vụ tra cứu và Re-test.

---

## 10. Yêu cầu về phạm vi và an toàn kiểm thử

Testing Engine được sử dụng trong môi trường lab phục vụ mục đích nghiên cứu và kiểm thử bảo mật API.

Trong quá trình thực thi, hệ thống cần tuân thủ các nguyên tắc sau:

- Chỉ kiểm thử các Target API đã được xác định và cho phép.
- Không thực thi Collection trên các hệ thống nằm ngoài phạm vi kiểm thử.
- Kiểm tra phạm vi mục tiêu trước khi bắt đầu chạy.
- Áp dụng giới hạn thời gian thực thi.
- Kiểm soát số lượng Request và tài nguyên sử dụng.
- Hạn chế lưu trữ thông tin xác thực và dữ liệu nhạy cảm.
- Ghi nhận thông tin quá trình thực thi để phục vụ kiểm tra.
- Hỗ trợ dừng hoặc hủy phiên kiểm thử khi cần thiết.

Các cơ chế cấu hình và kiểm soát cụ thể được triển khai trong công việc SCRUM-16.

---

## 11. Tiêu chí nghiệm thu

SCRUM-14 được xem là hoàn thành khi tài liệu đáp ứng các tiêu chí sau:

| STT | Tiêu chí nghiệm thu              | Kết quả cần đạt                                                |
| --- | -------------------------------- | -------------------------------------------------------------- |
| 1   | Xác định mục tiêu Testing Engine | Mô tả rõ mục tiêu và vai trò                                   |
| 2   | Xác định phạm vi hệ thống        | Phân biệt rõ phạm vi thực hiện và không thực hiện              |
| 3   | Phân tích công nghệ              | Làm rõ định hướng sử dụng Newman CLI và Newman Library         |
| 4   | Phân tích yêu cầu chức năng      | Xác định đầy đủ các yêu cầu chức năng                          |
| 5   | Phân tích yêu cầu phi chức năng  | Xác định các yêu cầu về bảo mật, hiệu năng, bảo trì và mở rộng |
| 6   | Xác định dữ liệu đầu vào         | Có danh sách và mô tả dữ liệu đầu vào                          |
| 7   | Xác định dữ liệu đầu ra          | Có danh sách và mô tả dữ liệu đầu ra                           |
| 8   | Xác định quy trình hoạt động     | Mô tả được các bước hoạt động tổng quát                        |
| 9   | Xác định yêu cầu an toàn         | Có quy định về phạm vi lab và giới hạn thực thi                |
| 10  | Chuẩn bị cơ sở thiết kế          | Có cơ sở để thực hiện thiết kế kiến trúc Testing Engine        |

---

## 12. Mối liên hệ với các công việc trong Sprint

| Mã công việc | Nội dung                                                              | Mối liên hệ                                               |
| ------------ | --------------------------------------------------------------------- | --------------------------------------------------------- |
| SCRUM-11     | Nghiên cứu Newman CLI và Newman Library                               | Cung cấp kiến thức và cơ sở lựa chọn phương thức thực thi |
| SCRUM-12     | Phát triển Newman Runner                                              | Triển khai chức năng thực thi Collection                  |
| SCRUM-13     | Kiểm thử Newman Runner trên OWASP crAPI                               | Đánh giá khả năng hoạt động của Newman Runner             |
| SCRUM-14     | Phân tích yêu cầu và thiết kế kiến trúc Testing Engine                | Xác định yêu cầu và kiến trúc tổng thể                    |
| SCRUM-15     | Khởi tạo Node.js, GitHub và cấu trúc thư mục                          | Chuẩn bị môi trường và cấu trúc mã nguồn                  |
| SCRUM-16     | Xây dựng cấu hình đầu vào, giới hạn phạm vi lab và thời gian thực thi | Triển khai cơ chế cấu hình và kiểm soát quá trình chạy    |

---

## 13. Các nội dung cần thống nhất trong quá trình thiết kế

Để hoàn thiện thiết kế Testing Engine, các nội dung sau cần được thống nhất trong quá trình làm việc nhóm:

1. Cơ chế lựa chọn giữa Newman CLI và Newman Library.
2. Cấu trúc dữ liệu đầu vào cho một phiên kiểm thử.
3. Cách thức giao tiếp giữa Web Portal và Testing Engine.
4. Định dạng kết quả trả về và định dạng báo cáo.
5. Cơ chế lưu trữ kết quả kiểm thử.
6. Cơ chế đồng bộ kết quả với Kiwi TCMS.
7. Cơ chế theo dõi và hủy phiên kiểm thử.
8. Các giới hạn về thời gian, số lượng Request và tài nguyên thực thi.

Các nội dung trên cần được thống nhất với các thành viên liên quan trước khi trở thành quyết định triển khai chính thức.

---

## 14. Kết luận

Qua quá trình phân tích, Testing Engine được xác định là thành phần chịu trách nhiệm thực thi kiểm thử API tự động trong kiến trúc Multi-Engine Runner của dự án.

Testing Engine sử dụng Node.js kết hợp Newman CLI và Newman Library để tiếp nhận cấu hình, thực thi Postman Collection, theo dõi quá trình chạy, thu thập kết quả và tạo báo cáo kiểm thử.

Các yêu cầu chức năng, yêu cầu phi chức năng, dữ liệu đầu vào, dữ liệu đầu ra và quy trình hoạt động đã được xác định làm cơ sở cho giai đoạn thiết kế kiến trúc và triển khai hệ thống.


