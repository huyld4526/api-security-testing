# SCRUM-15: Khởi tạo môi trường Node.js và cấu trúc dự án Testing Engine

## 1. Mục tiêu

Công việc SCRUM-15 nhằm khởi tạo môi trường phát triển cho Testing Engine sử dụng Node.js, cài đặt Newman và xây dựng cấu trúc thư mục ban đầu cho dự án.

Testing Engine được định hướng sử dụng kết hợp Newman CLI và Newman Library để hỗ trợ thực thi các API Test từ Postman Collection.

## 2. Công nghệ sử dụng

| Công nghệ | Phiên bản / Vai trò |
|---|---|
| Node.js | v26.15.1 |
| npm | 11.21.3 |
| Newman | 6.2.3 |
| Visual Studio Code | Môi trường lập trình |
| JavaScript | Ngôn ngữ phát triển |

## 3. Khởi tạo dự án

Dự án được khởi tạo bằng lệnh:

```bash
npm init -y
```

Sau đó, Newman được cài đặt thông qua npm:

```bash
npm install newman
```

Kết quả kiểm tra Newman:

```bash
npx newman -v
```

Kết quả: `6.2.3`.

## 4. Cấu trúc thư mục

Cấu trúc thư mục hiện tại của Testing Engine:

```text
Testing-Engine/
│
├── SCRUM-15/
│   └── evidence/
│       └── SCRUM-15_Newman_Execution.png
│
├── SCRUM-16/
│
├── collections/
│   └── sample-collection.json
│
├── src/
│   ├── adapters/
│   ├── config/
│   ├── core/
│   ├── runners/
│   ├── utils/
│   └── index.js
│
├── node_modules/
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

Các thư mục trong `src` được tạo để phân chia các thành phần chức năng của Testing Engine, thuận tiện cho việc phát triển và bảo trì ở những công việc tiếp theo.

## 5. Cấu hình package.json

Dự án sử dụng CommonJS và khai báo Newman trong dependencies.

Các lệnh được cấu hình:

- `npm start`: Khởi chạy Testing Engine.
- `npm test`: Thực thi chương trình kiểm thử.

## 6. Kiểm tra thực thi Newman Library

Để kiểm tra khả năng tích hợp Newman Library, nhóm đã tạo một Postman Collection mẫu tại:

`collections/sample-collection.json`

Collection thực hiện một API Request GET đến Postman Echo và có hai Assertion:

- Kiểm tra HTTP Status Code bằng 200.
- Kiểm tra Response trả về có định dạng JSON.

Chương trình được chạy bằng lệnh:

```bash
npm start
```

### Kết quả kiểm thử

| Nội dung | Kết quả |
|---|---|
| API Request | 1 |
| HTTP Status | 200 OK |
| Test Scripts | 1 |
| Assertions | 2 |
| Assertions Passed | 2 |
| Assertions Failed | 0 |

Kết quả cho thấy Newman Library có thể đọc Collection, thực thi API Request và trả về kết quả kiểm thử trên Terminal.

## 7. Minh chứng

Ảnh minh chứng kết quả thực thi Newman được lưu tại:

`SCRUM-15/evidence/SCRUM-15_Newman_Execution.png`

## 8. Kết quả đạt được

Sau khi thực hiện SCRUM-15, dự án đã hoàn thành các nội dung sau:

- Cài đặt và kiểm tra môi trường Node.js, npm.
- Khởi tạo dự án Node.js.
- Cài đặt Newman 6.2.3.
- Tạo cấu trúc thư mục ban đầu cho Testing Engine.
- Tạo file cấu hình `package.json` và `.gitignore`.
- Tạo Postman Collection mẫu.
- Tích hợp và kiểm tra thực thi Collection bằng Newman Library.


