# SCRUM-16: Xây dựng cấu hình đầu vào, giới hạn phạm vi Lab và thời gian thực thi

## 1. Mục tiêu

Công việc SCRUM-16 tập trung xây dựng các chức năng cấu hình đầu vào cho Testing Engine, kiểm tra phạm vi thực thi của Postman Collection và giới hạn thời gian chạy kiểm thử.

Các chức năng này giúp Testing Engine chỉ thực hiện kiểm thử trong môi trường Lab đã được cấu hình, đồng thời kiểm soát thời gian thực thi để tránh quá trình chạy kéo dài ngoài dự kiến.

## 2. Nội dung thực hiện

### 2.1. Xây dựng cấu hình đầu vào

Tạo file `default.config.js` để quản lý các thông số cấu hình mặc định của Testing Engine.

Các thông số bao gồm:

- `baseUrl`: Địa chỉ API của môi trường Lab.
- `allowedHosts`: Danh sách máy chủ được phép kiểm thử.
- `allowedMethods`: Danh sách HTTP Method được phép sử dụng.
- `requestTimeout`: Thời gian chờ tối đa cho mỗi request.
- `executionTimeout`: Thời gian tối đa cho một lần thực thi Collection.
- `iterationLimit`: Số vòng lặp tối đa.

Ngoài ra, xây dựng `config.validator.js` để kiểm tra tính hợp lệ của các thông số cấu hình trước khi thực thi.

### 2.2. Kiểm tra phạm vi thực thi

Xây dựng các file:

- `scope.validator.js`: Kiểm tra phạm vi của từng request.
- `collection.validator.js`: Kiểm tra toàn bộ request trong Postman Collection, bao gồm cả request nằm trong các folder lồng nhau.

Các nội dung được kiểm tra gồm:

- HTTP Method có nằm trong danh sách cho phép hay không.
- Host của request có thuộc danh sách được phép hay không.
- Protocol có khớp với cấu hình Lab hay không.
- Port của request có khớp với cấu hình Lab hay không.

Nếu Collection chứa request không đáp ứng các điều kiện trên, Testing Engine sẽ thông báo lỗi và chặn quá trình thực thi.

### 2.3. Kiểm soát thời gian thực thi

Testing Engine sử dụng hai thông số:

- `requestTimeout`: Giới hạn thời gian chờ của từng request.
- `executionTimeout`: Giới hạn tổng thời gian thực thi Collection.

Các thông số này được truyền vào quá trình chạy Newman để kiểm soát thời gian thực thi.

## 3. Kết quả kiểm thử

### 3.1. Kiểm tra cấu hình đầu vào

Testing Engine thực hiện kiểm tra cấu hình trước khi chạy Collection.

Kết quả ghi nhận:

- Configuration is valid.
- Các thông số cấu hình đáp ứng điều kiện kiểm tra.

### 3.2. Kiểm tra giới hạn phạm vi Lab

Đã xây dựng và kiểm tra chức năng xác thực phạm vi Collection.

Các trường hợp kiểm thử bao gồm:

| STT | Trường hợp kiểm thử | Kết quả mong đợi |
|---|---|---|
| 1 | Collection chứa request hợp lệ | Hợp lệ |
| 2 | Collection chứa request ngoài phạm vi | Không hợp lệ |
| 3 | Collection sử dụng HTTP Method không được phép | Không hợp lệ |
| 4 | Collection có folder lồng nhau chứa request hợp lệ | Hợp lệ |

Các trường hợp kiểm thử đều cho kết quả đúng như mong đợi.

### 3.3. Kiểm tra thời gian thực thi

Để kiểm tra chức năng timeout, xây dựng chương trình `timeout-test-server.js` chạy trên môi trường local.

Chương trình mô phỏng API có thời gian phản hồi 5 giây. Trong quá trình kiểm thử, cấu hình `executionTimeout` được đặt tạm thời là 2000ms.

Kết quả ghi nhận:

- Newman bắt đầu thực thi Collection.
- Quá trình thực thi bị dừng do hết thời gian chờ.
- Terminal ghi nhận thông báo `callback timed out` và `ESOCKETTIMEDOUT`.

Kết quả cho thấy cơ chế giới hạn thời gian thực thi đã được kiểm tra thành công.

Sau khi hoàn thành kiểm thử timeout, cấu hình được khôi phục về giá trị ban đầu.

### 3.4. Kiểm tra thực thi sau khi khôi phục cấu hình

Sau khi khôi phục cấu hình Lab về `http://localhost:8888`, Testing Engine được chạy lại với Postman Collection mẫu.

Kết quả thực tế:

| Hạng mục | Kết quả |
|---|---|
| Configuration | Valid |
| Collection scope | Valid |
| HTTP Status | 200 OK |
| Requests executed | 1 |
| Requests failed | 0 |
| Assertions executed | 2 |
| Assertions failed | 0 |
| Total run duration | 109ms |

Quá trình thực thi hoàn tất thành công.

## 4. Minh chứng

Các hình ảnh minh chứng được lưu trong thư mục evidence/, bao gồm:

SCRUM-16_Valid_Execution1.png: Phần đầu của kết quả thực thi Testing Engine, thể hiện quá trình kiểm tra cấu hình, phạm vi Collection và kết quả request.

SCRUM-16_Valid_Execution2.png: Phần tiếp theo của cùng lần thực thi, thể hiện bảng tổng kết request, assertions và trạng thái hoàn thành.

SCRUM-16_Execution_Timeout.png: Minh chứng kiểm tra giới hạn thời gian thực thi, thể hiện kết quả Newman dừng quá trình chạy khi hết thời gian chờ.

Hai ảnh Valid_Execution1 và Valid_Execution2 là hai phần của cùng một lần thực thi, được chụp riêng để thể hiện đầy đủ kết quả trên Terminal.
## 5. Kết luận

Qua quá trình thực hiện SCRUM-16, Testing Engine đã được bổ sung chức năng kiểm tra cấu hình đầu vào, xác thực phạm vi thực thi của Postman Collection và giới hạn thời gian chạy kiểm thử thông qua Newman.

Các chức năng đã được kiểm tra trên môi trường Lab local. Kết quả thực nghiệm cho thấy Testing Engine có thể nhận diện cấu hình hợp lệ, phát hiện request nằm ngoài phạm vi cho phép và kiểm soát thời gian thực thi theo cấu hình.

Như vậy, các nội dung chính của công việc SCRUM-16 đã được triển khai và kiểm tra.