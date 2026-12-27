---
id: N52-41
title: Nhập Postman Collection và Environment
milestone: M4 Vào quy trình phát triển
priority: P0
size: M
labels: [integration, backend]
depends: [N52-15, N52-17]
private: false
---

## Bối cảnh

Nhiều nhóm có collection thay vì đặc tả OpenAPI. Nhập được collection biến Postman từ đối thủ thành nguồn đầu vào: giữ công việc đang có, thêm phần kiểm thử phân quyền.

## Đã có

- Nhập Collection và Environment vào phần Gửi request: thư mục, biến, xác thực, body, script; xuất ngược lại cho Postman. Mật khẩu, token lưu sẵn trong tệp bị bỏ và báo số lượng; biến bí mật của Environment được mã hóa (`shared/client/convert.ts`, `backend/src/client/`).
- Đưa bộ sưu tập sang phần kiểm thử phân quyền bằng một nút.
- Còn lại: xuất phát hiện bảo mật thành collection, thử với 5 collection công khai thật.

## Việc cần làm

- Đọc Collection v2.1: thư mục, biến, xác thực, body mẫu. Đọc Environment nhưng không lưu giá trị bí mật.
- Chuyển thành danh mục thao tác và mẫu body; script chỉ chạy trong vùng cách ly của trình duyệt.
- Báo rõ phần không chuyển được.
- Xuất phát hiện thành collection để tái hiện trong Postman, dùng biến thay cho bí mật.

## Tiêu chí nghiệm thu

- [ ] Nhập được 5 collection công khai thật và chạy tới kết quả.
- [x] Giá trị bí mật trong environment không xuất hiện trong DB và log.
- [ ] Collection xuất ra mở được trong Postman và tái hiện đúng phát hiện.

## Cách kiểm thử

- Test biến lồng nhau, thiếu biến, collection v2.0, script độc hại.
