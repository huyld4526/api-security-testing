
# Testing Engine

## 1. Giới thiệu

Testing Engine là công cụ hỗ trợ kiểm thử bảo mật API tự động cho dự án N5.2.

Hệ thống sử dụng Newman để thực thi các bộ kiểm thử API thông qua hai hình thức:
- Newman CLI.
- Newman Library.

## 2. Công nghệ sử dụng

- Node.js
- npm
- Newman 6.2.3
- JavaScript (CommonJS)

## 3. Cấu trúc thư mục

```text
Testing-Engine/
├── SCRUM-15/
├── SCRUM-16/
├── src/
│   ├── adapters/
│   ├── config/
│   ├── core/
│   ├── runners/
│   ├── utils/
│   └── index.js
├── .gitignore
├── package.json
├── package-lock.json
└── README.md
```

## 4. Cài đặt dự án

Đảm bảo máy tính đã cài Node.js và npm.

Tại thư mục Testing-Engine, chạy:

```bash
npm install
```

## 5. Khởi chạy

Chạy Testing Engine bằng lệnh:

```bash
npm start
```

Chạy kiểm tra bằng lệnh:

```bash
npm test
```

## 6. Thư viện phụ thuộc

| Thư viện | Phiên bản |
|---|---|
| Newman | 6.2.3 |
