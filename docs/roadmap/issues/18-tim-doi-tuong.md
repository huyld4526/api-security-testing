---
id: N52-18
title: Tự tìm đối tượng thuộc từng tài khoản thử
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: L
labels: [runner, detection]
depends: [N52-14, N52-15, N52-16]
private: false
---

## Bối cảnh

Kiểm tra BOLA cần biết ID nào thuộc về ai. Đây là phần tốn công nhất của mọi công cụ cùng loại, và là chỗ quyết định sản phẩm có dễ dùng hay không.

## Đã có

- Lấy ID từ thao tác danh sách cùng đường dẫn và từ trang hồ sơ của chính tài khoản; chỉ nhận ID mà tài khoản kia không thấy; cho điền tay để thay thế.
- Còn lại: phân trang, liên kết theo schema, tạo dữ liệu thử, xem bảng ID trước khi chạy, đo trên crAPI.

## Việc cần làm

- Với mỗi tài khoản, gọi các thao tác đọc danh sách trong phạm vi, lấy ID và nối với tham số đường dẫn theo tên, schema và liên kết trong đặc tả.
- Khi không có dữ liệu, tạo đối tượng thử bằng thao tác tạo đã được duyệt và ghi lại để dọn.
- Cho người dùng xem và sửa bảng "tài khoản – đối tượng" trước khi chạy.
- Chỉ gửi về Portal dạng đã che hoặc băm của ID nếu ID là dữ liệu cá nhân.

## Tiêu chí nghiệm thu

- [ ] Trên crAPI, tìm đúng ID cho ít nhất 80% thao tác đọc có tham số đường dẫn mà không cần điền tay.
- [x] Tham số không tìm được hiện rõ lý do, không âm thầm bỏ qua.
- [x] Đối tượng dùng chung hoặc công khai được nhận ra và không bị tính là của riêng một người.

## Cách kiểm thử

- So với bảng ID chuẩn của lab.
- Test phân trang, danh sách rỗng, ID dạng UUID, số và chuỗi.
