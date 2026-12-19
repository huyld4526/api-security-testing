# SCRUM-14 – TESTING ENGINE ARCHITECTURE

## 1. Tổng quan kiến trúc hệ thống

### 1.1. Mục tiêu thiết kế

Testing Engine được xây dựng nhằm tự động hóa quá trình thực thi kiểm thử API dựa trên Postman Collection. Công cụ hỗ trợ nhóm thực hiện các bài kiểm thử bảo mật API trên môi trường lab được cho phép, đồng thời thu thập và tổng hợp kết quả sau mỗi lần thực thi.

Hệ thống sử dụng kết hợp Newman CLI và Newman Library để hỗ trợ hai phương thức thực thi kiểm thử:

- **Newman CLI:** Thực thi Postman Collection thông qua dòng lệnh.
- **Newman Library:** Tích hợp khả năng thực thi Postman Collection trực tiếp vào ứng dụng Node.js.

Việc kết hợp hai phương thức này giúp Testing Engine có thể thực thi kiểm thử theo nhiều cách khác nhau, đồng thời thuận tiện cho việc tích hợp với Web Portal trong các giai đoạn phát triển tiếp theo.

### 1.2. Định hướng kiến trúc

Testing Engine được thiết kế theo hướng chia thành các thành phần độc lập. Mỗi thành phần đảm nhận một nhiệm vụ cụ thể và phối hợp với nhau thông qua luồng xử lý thống nhất.

Các thành phần chính bao gồm:

- Input Handler: Tiếp nhận và kiểm tra dữ liệu đầu vào.
- Scope Validator: Kiểm tra phạm vi API được phép kiểm thử.
- Execution Manager: Quản lý quá trình thực thi kiểm thử.
- Newman Adapter: Kết nối và điều phối Newman CLI hoặc Newman Library.
- Result Collector: Thu thập kết quả thực thi.
- Report Generator: Tổng hợp kết quả và tạo báo cáo.

### 1.3. Nguyên tắc thiết kế

- Các thành phần cần có nhiệm vụ rõ ràng và hạn chế phụ thuộc lẫn nhau.
- Hỗ trợ cả Newman CLI và Newman Library.
- Chỉ thực thi kiểm thử trên các API thuộc phạm vi được cho phép.
- Có giới hạn thời gian thực thi cho mỗi phiên kiểm thử.
- Thu thập trạng thái và kết quả của các Test Case.
- Có khả năng mở rộng để tích hợp thêm các công cụ kiểm thử bảo mật khác trong tương lai.
- Hạn chế lưu trữ hoặc hiển thị các thông tin nhạy cảm như mật khẩu, token và thông tin xác thực.

---

## 2. Sơ đồ kiến trúc tổng thể

### 2.1. Mô hình kiến trúc

Testing Engine được tổ chức theo mô hình xử lý nhiều thành phần. Dữ liệu đầu vào được tiếp nhận và kiểm tra trước khi chuyển đến bộ phận thực thi. Sau khi quá trình kiểm thử kết thúc, kết quả sẽ được thu thập, xử lý và tạo thành báo cáo.

Sơ đồ kiến trúc tổng thể:

```mermaid
flowchart TD
    A["Input Configuration"] --> B["Input Handler"]
    B --> C["Scope Validator"]
    C --> D["Execution Manager"]
    D --> E["Newman Adapter"]

    E --> F{"Runner Mode"}
    F --> G["Newman CLI"]
    F --> H["Newman Library"]

    G --> I["Target API - Lab"]
    H --> I

    I --> J["Result Collector"]
    J --> K["Report Generator"]
    K --> L["Test Result / Report"]

    C --> M["Validation Error"]
    D --> N["Execution Control"]
```

### 2.2. Mô tả hoạt động

Quá trình hoạt động của hệ thống được thực hiện theo các bước:

1. Người dùng cung cấp Postman Collection và các thông tin cấu hình cần thiết.
2. Input Handler tiếp nhận và kiểm tra dữ liệu đầu vào.
3. Scope Validator kiểm tra các API trong Collection có thuộc phạm vi được phép kiểm thử hay không.
4. Execution Manager tiếp nhận yêu cầu và lựa chọn phương thức thực thi.
5. Newman Adapter điều phối việc thực thi thông qua Newman CLI hoặc Newman Library.
6. Kết quả thực thi được chuyển đến Result Collector.
7. Report Generator tổng hợp kết quả và tạo báo cáo.
8. Kết quả cuối cùng được lưu lại để phục vụ việc theo dõi và đánh giá.

Nếu dữ liệu đầu vào không hợp lệ hoặc phạm vi kiểm thử không đáp ứng yêu cầu, hệ thống sẽ thông báo lỗi và không bắt đầu thực thi.

---

## 3. Thiết kế các thành phần của Testing Engine

### 3.1. Input Handler

Input Handler là thành phần tiếp nhận dữ liệu cấu hình từ người dùng hoặc Web Portal.

Nhiệm vụ chính:

- Tiếp nhận Postman Collection.
- Tiếp nhận Environment nếu có.
- Tiếp nhận thông tin Target Scope.
- Tiếp nhận phương thức thực thi.
- Tiếp nhận thời gian Timeout.
- Kiểm tra các trường dữ liệu bắt buộc.
- Kiểm tra định dạng dữ liệu đầu vào.

Đầu ra của thành phần này là bộ cấu hình đã được kiểm tra cơ bản và sẵn sàng chuyển sang bước xác thực phạm vi.

### 3.2. Scope Validator

Scope Validator chịu trách nhiệm kiểm tra phạm vi API trước khi thực thi kiểm thử.

Nhiệm vụ chính:

- Xác định các URL xuất hiện trong Postman Collection.
- Đối chiếu URL với danh sách Target Scope được cung cấp.
- Kiểm tra các request có nằm ngoài phạm vi được phép hay không.
- Từ chối thực thi nếu phát hiện request không hợp lệ về phạm vi.
- Ghi nhận thông tin kiểm tra phạm vi để phục vụ việc theo dõi.

Việc kiểm tra phạm vi cần được thực hiện trước khi khởi chạy Newman. Đối với các trường hợp có chuyển hướng hoặc request được tạo động trong quá trình chạy, cần kết hợp thêm biện pháp kiểm soát ở tầng mạng hoặc môi trường lab để hạn chế truy cập ra ngoài phạm vi.

### 3.3. Execution Manager

Execution Manager là thành phần quản lý quá trình thực thi kiểm thử.

Nhiệm vụ chính:

- Tiếp nhận yêu cầu thực thi đã được xác thực.
- Xác định phương thức chạy Newman.
- Khởi tạo phiên kiểm thử.
- Truyền cấu hình đến Newman Adapter.
- Theo dõi trạng thái thực thi.
- Kiểm soát thời gian chạy.
- Tiếp nhận trạng thái hoàn thành hoặc lỗi từ bộ phận thực thi.

Mỗi phiên kiểm thử cần có một Run ID riêng để thuận tiện cho việc quản lý và truy xuất kết quả.

### 3.4. Newman Adapter

Newman Adapter là thành phần kết nối giữa Execution Manager và Newman. Thành phần này hỗ trợ hai phương thức thực thi là Newman CLI và Newman Library.

Nhiệm vụ chính:

- Nhận cấu hình thực thi từ Execution Manager.
- Lựa chọn phương thức chạy tương ứng.
- Truyền Postman Collection và Environment đến Newman.
- Khởi chạy quá trình thực thi.
- Thu thập trạng thái và kết quả từ Newman.
- Chuyển kết quả về Result Collector theo định dạng thống nhất.

Việc sử dụng Adapter giúp các thành phần khác không cần xử lý riêng biệt cách hoạt động của từng phương thức Newman.

### 3.5. Result Collector

Result Collector chịu trách nhiệm tiếp nhận và xử lý kết quả sau khi Newman thực thi.

Nhiệm vụ chính:

- Thu thập tổng số request được thực thi.
- Thu thập tổng số Assertion được thực thi.
- Ghi nhận số lượng Assertion thành công.
- Ghi nhận số lượng Assertion thất bại.
- Ghi nhận các lỗi phát sinh trong quá trình thực thi.
- Ghi nhận thời gian thực thi.
- Liên kết kết quả với Run ID tương ứng.

Kết quả được chuẩn hóa để có thể sử dụng chung cho cả Newman CLI và Newman Library.

### 3.6. Report Generator

Report Generator chịu trách nhiệm tổng hợp dữ liệu và tạo báo cáo kiểm thử.

Nhiệm vụ chính:

- Tổng hợp kết quả từ Result Collector.
- Thống kê số lượng Passed, Failed và Errors.
- Hiển thị trạng thái của phiên kiểm thử.
- Tổng hợp thông tin thời gian thực thi.
- Xuất kết quả theo định dạng phù hợp.

Báo cáo cần thể hiện được tình trạng thực thi và kết quả của từng Test Case để hỗ trợ việc đánh giá và thực hiện kiểm thử lại khi cần thiết.

---

## 4. Thiết kế luồng thực thi kiểm thử

### 4.1. Luồng xử lý tổng quát

Một phiên kiểm thử được thực hiện theo trình tự sau:

1. Tiếp nhận yêu cầu kiểm thử.
2. Kiểm tra dữ liệu đầu vào.
3. Kiểm tra Postman Collection.
4. Xác thực Target Scope.
5. Khởi tạo Run ID.
6. Lựa chọn Newman CLI hoặc Newman Library.
7. Thực thi Collection.
8. Thu thập kết quả.
9. Tổng hợp báo cáo.
10. Lưu kết quả và kết thúc phiên kiểm thử.

### 4.2. Sơ đồ luồng thực thi

```mermaid
flowchart TD
    A["Start"] --> B["Nhận cấu hình kiểm thử"]
    B --> C["Kiểm tra dữ liệu đầu vào"]
    C --> D{"Dữ liệu hợp lệ?"}

    D -->|Không| E["Thông báo lỗi đầu vào"]
    D -->|Có| F["Kiểm tra Target Scope"]

    F --> G{"Scope hợp lệ?"}
    G -->|Không| H["Từ chối thực thi"]
    G -->|Có| I["Khởi tạo Run ID"]

    I --> J{"Chọn Runner Mode"}
    J -->|CLI| K["Thực thi Newman CLI"]
    J -->|Library| L["Thực thi Newman Library"]

    K --> M["Thu thập kết quả"]
    L --> M

    M --> N["Tổng hợp báo cáo"]
    N --> O["Lưu kết quả"]
    O --> P["End"]
```

### 4.3. Quản lý trạng thái phiên kiểm thử

Mỗi phiên kiểm thử cần được quản lý thông qua Run ID và trạng thái thực thi.

Các trạng thái dự kiến:

| Trạng thái | Mô tả |
|---|---|
| PENDING | Phiên kiểm thử đang chờ thực thi |
| VALIDATING | Hệ thống đang kiểm tra dữ liệu đầu vào và phạm vi |
| RUNNING | Đang thực thi kiểm thử |
| COMPLETED | Phiên kiểm thử đã hoàn thành |
| FAILED | Phiên kiểm thử không thể hoàn thành do lỗi hệ thống hoặc lỗi thực thi |
| TIMEOUT | Phiên kiểm thử vượt quá thời gian cho phép |
| CANCELLED | Phiên kiểm thử bị hủy |

Các trạng thái trên giúp theo dõi quá trình thực thi và phân biệt lỗi kiểm thử với lỗi của hệ thống thực thi.

---

## 5. Thiết kế tích hợp Newman CLI và Newman Library

### 5.1. Lý do lựa chọn kết hợp hai phương thức

Newman CLI và Newman Library đều hỗ trợ thực thi Postman Collection nhưng có cách sử dụng khác nhau.

Việc kết hợp hai phương thức giúp Testing Engine linh hoạt hơn trong quá trình triển khai.

- Newman CLI phù hợp với việc thực thi thông qua dòng lệnh, chạy độc lập hoặc tích hợp với các quy trình tự động hóa.
- Newman Library phù hợp với việc tích hợp trực tiếp vào ứng dụng Node.js, giúp hệ thống chủ động quản lý quá trình thực thi và nhận kết quả.

### 5.2. Thiết kế phương thức thực thi

**a. Newman CLI**

Khi người dùng lựa chọn Newman CLI, Execution Manager sẽ yêu cầu Newman Adapter khởi chạy Newman thông qua tiến trình dòng lệnh.

Quá trình thực thi được quản lý thông qua tiến trình con của Node.js.

Các thông tin cần theo dõi bao gồm:

- Trạng thái khởi chạy tiến trình.
- Kết quả thực thi.
- Mã thoát của tiến trình.
- Thời gian thực thi.
- Các thông báo lỗi phát sinh.

**b. Newman Library**

Khi người dùng lựa chọn Newman Library, Newman Adapter sẽ gọi trực tiếp thư viện Newman trong ứng dụng Node.js.

Quá trình thực thi được quản lý thông qua API của Newman.

Các thông tin cần theo dõi bao gồm:

- Trạng thái bắt đầu thực thi.
- Các sự kiện trong quá trình chạy.
- Kết quả của từng request và assertion.
- Trạng thái hoàn thành.
- Các lỗi phát sinh.

### 5.3. Chuẩn hóa kết quả thực thi

Mặc dù sử dụng hai phương thức khác nhau, kết quả trả về cần được chuẩn hóa về cùng một cấu trúc dữ liệu.

Các thông tin cơ bản bao gồm:

| STT | Trường dữ liệu | Mô tả |
|---|---|---|
| 1 | Run ID | Mã phiên kiểm thử do hệ thống tạo |
| 2 | Runner Mode | Phương thức Newman được sử dụng |
| 3 | Status | Trạng thái thực thi của phiên kiểm thử |
| 4 | Total Requests | Tổng số Request được thực thi |
| 5 | Total Assertions | Tổng số Assertion được thực thi trong các Test Script |
| 6 | Passed Assertions | Số Assertion đáp ứng điều kiện mong đợi |
| 7 | Failed Assertions | Số Assertion không đáp ứng điều kiện mong đợi |
| 8 | Errors | Số lỗi phát sinh khiến quá trình thực thi hoặc xử lý kết quả gặp vấn đề |
| 9 | Duration | Thời gian thực thi |

Việc chuẩn hóa giúp Result Collector và Report Generator xử lý kết quả thống nhất mà không phụ thuộc vào phương thức Newman được lựa chọn.

### 5.4. Nguyên tắc tích hợp

- Hai phương thức sử dụng chung cấu trúc dữ liệu đầu vào.
- Hai phương thức sử dụng chung cơ chế kiểm tra Target Scope trước khi thực thi.
- Kết quả sau khi thực thi phải được chuyển về cùng một định dạng.
- Lỗi phát sinh từ từng phương thức cần được ghi nhận riêng.
- Không để việc lựa chọn Newman CLI hoặc Newman Library làm thay đổi ý nghĩa của kết quả kiểm thử.

---

## 6. Thiết kế quản lý dữ liệu đầu vào

### 6.1. Các dữ liệu cần tiếp nhận

Testing Engine cần tiếp nhận các dữ liệu sau:

| STT | Dữ liệu | Mô tả | Bắt buộc |
|---|---|---|---|
| 1 | Run ID | Mã định danh phiên kiểm thử, được hệ thống tạo sau khi dữ liệu đầu vào và phạm vi hợp lệ | Hệ thống tự tạo |
| 2 | Collection | Postman Collection cần thực thi | Có |
| 3 | Environment | Cấu hình môi trường kiểm thử | Không |
| 4 | Target Scope | Phạm vi API được phép kiểm thử | Có |
| 5 | Runner Mode | Phương thức thực thi CLI hoặc Library | Có |
| 6 | Timeout | Thời gian thực thi tối đa | Có |
| 7 | Additional Config | Các cấu hình bổ sung | Không |

### 6.2. Kiểm tra dữ liệu đầu vào

Trước khi thực thi, hệ thống cần kiểm tra:

- Collection có được cung cấp hay không.
- Collection có đúng định dạng và có thể đọc được hay không.
- Environment có đúng định dạng nếu được cung cấp hay không.
- Target Scope có được khai báo hay không.
- Runner Mode có thuộc các phương thức được hỗ trợ hay không.
- Timeout có giá trị hợp lệ hay không.
- Các cấu hình bổ sung có đáp ứng yêu cầu hay không.

Nếu dữ liệu không hợp lệ, hệ thống cần trả về thông báo lỗi tương ứng và dừng quá trình xử lý.

### 6.3. Quản lý thông tin nhạy cảm

Trong quá trình kiểm thử API, Environment có thể chứa token, mật khẩu hoặc thông tin xác thực.

Do đó, hệ thống cần:

- Hạn chế hiển thị token và mật khẩu trong log.
- Không ghi trực tiếp thông tin xác thực vào báo cáo.
- Không đưa các file chứa thông tin nhạy cảm lên GitHub.
- Chỉ sử dụng tài khoản và dữ liệu được phép trong môi trường lab.

---

## 7. Thiết kế kết quả đầu ra và báo cáo

### 7.1. Dữ liệu đầu ra

Sau khi hoàn thành quá trình thực thi, Testing Engine cần tạo ra các dữ liệu sau:

| STT | Dữ liệu | Mô tả |
|---|---|---|
| 1 | Run ID | Mã định danh phiên kiểm thử |
| 2 | Status | Trạng thái thực thi |
| 3 | Runner Mode | Phương thức Newman đã sử dụng |
| 4 | Total Requests | Tổng số Request được thực thi |
| 5 | Total Assertions | Tổng số Assertion được thực thi trong các Test Script |
| 6 | Passed Assertions | Số lượng Assertion đáp ứng điều kiện mong đợi |
| 7 | Failed Assertions | Số lượng Assertion không đáp ứng điều kiện mong đợi |
| 8 | Errors | Số lượng lỗi phát sinh trong quá trình thực thi hoặc xử lý kết quả |
| 9 | Duration | Thời gian thực thi |
| 10 | Test Details | Chi tiết kết quả từng Test Case |

### 7.2. Phân loại kết quả

Kết quả kiểm thử được phân loại như sau:

- **Passed Assertion:** Assertion được thực thi và đáp ứng điều kiện mong đợi.
- **Failed Assertion:** Assertion được thực thi nhưng không đáp ứng điều kiện mong đợi.
- **Error:** Lỗi phát sinh trong quá trình thực thi hoặc xử lý khiến một phần công việc không thể hoàn thành bình thường.

Một Test Script có thể chứa một hoặc nhiều Assertion. Vì vậy, số lượng Assertion không nhất thiết bằng số lượng Test Script hoặc Request. Cần phân biệt Assertion thất bại với lỗi vận hành của Testing Engine hoặc Newman.

### 7.3. Định dạng báo cáo

Testing Engine cần hỗ trợ lưu trữ kết quả theo định dạng phù hợp để phục vụ việc xem lại và đánh giá.

Các định dạng dự kiến:

- JSON: Lưu trữ dữ liệu kết quả có cấu trúc.
- JUnit XML: Hỗ trợ tích hợp với các hệ thống quản lý kết quả kiểm thử.
- HTML: Hỗ trợ hiển thị báo cáo trực quan khi được tích hợp thêm công cụ tạo báo cáo phù hợp.

Báo cáo cần có thông tin tổng quan về phiên kiểm thử và chi tiết kết quả của từng Test Case.

### 7.4. Lưu trữ và truy xuất kết quả

Mỗi phiên kiểm thử cần được lưu trữ gắn với Run ID tương ứng.

Việc lưu trữ cần đảm bảo:

- Có thể xác định phiên kiểm thử thông qua Run ID.
- Có thể xem lại kết quả của từng phiên.
- Không ghi đè kết quả của các phiên kiểm thử trước đó.
- Thuận tiện cho việc so sánh kết quả giữa các lần kiểm thử và re-test.

---

## 8. Xử lý lỗi và kiểm soát thực thi

### 8.1. Xử lý lỗi

Trong quá trình hoạt động, Testing Engine có thể gặp nhiều loại lỗi khác nhau.

Các lỗi dự kiến và hướng xử lý:

| STT | Loại lỗi | Nguyên nhân | Hướng xử lý |
|---|---|---|---|
| 1 | Input Error | Dữ liệu đầu vào không hợp lệ | Thông báo và dừng xử lý |
| 2 | Collection Error | Collection sai định dạng hoặc không thể đọc | Thông báo lỗi Collection |
| 3 | Scope Error | Request nằm ngoài phạm vi cho phép | Từ chối thực thi |
| 4 | Environment Error | Environment không hợp lệ | Thông báo và kiểm tra lại |
| 5 | Runner Error | Newman CLI hoặc Library gặp lỗi | Ghi nhận lỗi thực thi |
| 6 | Timeout Error | Vượt quá thời gian cho phép | Dừng phiên thực thi theo cơ chế tương ứng |
| 7 | Report Error | Không thể tạo hoặc lưu báo cáo | Ghi nhận lỗi và thông báo |

### 8.2. Kiểm soát thời gian thực thi

Mỗi phiên kiểm thử cần có giới hạn thời gian thực thi nhằm tránh việc quá trình chạy kéo dài không cần thiết.

Các yêu cầu:

- Người dùng có thể cấu hình thời gian Timeout.
- Execution Manager theo dõi thời gian thực thi.
- Khi vượt quá thời gian cho phép, hệ thống cần chuyển phiên sang trạng thái Timeout.
- Với Newman CLI, hệ thống có thể quản lý và kết thúc tiến trình con khi cần thiết.
- Với Newman Library, cần có cơ chế kiểm soát thời gian và xử lý việc dừng thực thi phù hợp với API của thư viện.

### 8.3. Kiểm soát phạm vi lab

Testing Engine chỉ được sử dụng để thực hiện kiểm thử trên các ứng dụng và API thuộc phạm vi được cho phép.

Các nguyên tắc kiểm soát:

- Yêu cầu khai báo Target Scope trước khi thực thi.
- Kiểm tra URL trong Collection trước khi chạy.
- Không thực thi request nằm ngoài phạm vi đã khai báo.
- Sử dụng môi trường lab được cấp phép.
- Kết hợp kiểm soát ở tầng mạng khi cần thiết để hạn chế truy cập ngoài phạm vi.
- Không sử dụng Testing Engine để thực hiện kiểm thử trái phép trên hệ thống bên ngoài.

### 8.4. Ghi nhận log

Testing Engine cần ghi nhận thông tin trong quá trình thực thi để hỗ trợ việc theo dõi và xử lý lỗi.

Các thông tin cần ghi nhận:

- Run ID.
- Thời gian bắt đầu và kết thúc.
- Runner Mode.
- Trạng thái phiên kiểm thử.
- Số lượng request và Test Case.
- Các lỗi phát sinh.
- Kết quả tổng hợp.

Các thông tin nhạy cảm như mật khẩu, token và thông tin xác thực cần được che hoặc loại bỏ trước khi ghi log.

---

## 9. Kết luận

Testing Engine được thiết kế theo hướng chia thành nhiều thành phần độc lập nhằm hỗ trợ quá trình thực thi kiểm thử API tự động bằng Postman Collection.

Việc kết hợp Newman CLI và Newman Library giúp hệ thống hỗ trợ nhiều phương thức thực thi khác nhau, đồng thời vẫn đảm bảo kết quả được chuẩn hóa và quản lý thống nhất.

Kiến trúc đề xuất tập trung vào các chức năng tiếp nhận dữ liệu, kiểm tra phạm vi, quản lý thực thi, thu thập kết quả và tạo báo cáo. Bên cạnh đó, hệ thống cũng cần đảm bảo giới hạn thời gian, xử lý lỗi và kiểm soát phạm vi lab trong quá trình kiểm thử.

Đây là cơ sở để triển khai Testing Engine trong các công việc tiếp theo, bao gồm khởi tạo môi trường Node.js, xây dựng cấu trúc thư mục và phát triển chức năng cấu hình đầu vào, giới hạn phạm vi cũng như thời gian thực thi.
