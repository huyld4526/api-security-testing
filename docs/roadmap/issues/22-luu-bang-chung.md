---
id: N52-22
title: Lưu bằng chứng request, response đã che để chứng minh phát hiện
milestone: M2 Kết quả đáng tin
priority: P0
size: L
labels: [backend, security, frontend]
depends: [N52-13, N52-21]
private: false
---

## Bối cảnh

Portal chỉ lưu mã kết quả như `HTTP 200 · ALLOWED`. Lập trình viên không tái hiện được lỗi, và tính năng Copy Prompt phải nhờ người dùng dán tay. Đã có sẵn bộ che dữ liệu `shared/redact.ts`.

## Đã có

- Lượt chạy của API tự thêm lưu dòng request đã che, vai trò gọi và tên trường bị lộ. Không lưu nội dung phản hồi.
- Còn lại: phần còn lại của issue, gồm so sánh hai phản hồi và lệnh cURL.

## Việc cần làm

- Runner che dữ liệu trước khi gửi: header xác thực, cookie, trường nhạy cảm, dữ liệu cá nhân; thay bằng nhãn ổn định.
- Giới hạn kích thước; lưu tách khỏi bảng phát hiện; mã hóa khi lưu bằng khóa ngoài DB.
- Cấu hình theo ứng dụng: chỉ mã kết quả, đã che (mặc định) hoặc không lưu. Có thời hạn tự xóa.
- Hiển thị so sánh "chủ sở hữu nhận được gì" và "người khác nhận được gì"; kèm lệnh cURL đã bỏ bí mật.
- Đưa vào Copy Prompt và báo cáo HTML.

## Tiêu chí nghiệm thu

- [ ] Lập trình viên không tham gia lượt chạy tái hiện được lỗi chỉ từ màn hình phát hiện.
- [ ] Bộ dữ liệu mồi chứa token, mật khẩu, email, số điện thoại không xuất hiện trong DB, log, báo cáo và prompt.
- [ ] Quá hạn thì bằng chứng bị xóa, phát hiện vẫn còn.

## Cách kiểm thử

- Tìm chuỗi mồi trong bản dump DB và mọi định dạng xuất.
- Test body nhị phân, nén, rất lớn, JSON lồng chuỗi.
