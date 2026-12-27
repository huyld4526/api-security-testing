---
id: N52-16
title: Hỗ trợ các kiểu xác thực phổ biến
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: M
labels: [runner]
depends: [N52-15]
private: false
---

## Bối cảnh

Nhiều API dùng API key, cookie phiên hoặc OAuth 2.0.

## Đã có

- Token có sẵn, giá trị trong một header bất kỳ (API key, cookie, Basic), đăng nhập JSON với đường dẫn token tùy chọn (`access/execute.ts`).
- Còn lại: API key trong query, CSRF, OAuth 2.0 client credentials, đăng nhập dạng form, tự làm mới token.

## Việc cần làm

- Hỗ trợ: token có sẵn, API key trong header hoặc query, Basic, cookie phiên kèm CSRF token, OAuth 2.0 client credentials, đăng nhập JSON hoặc form.
- Tự lấy token mới khi hết hạn, có giới hạn số lần.
- Cho phép lấy token từ một lệnh chạy tại runner để hỗ trợ trường hợp đặc biệt.

## Tiêu chí nghiệm thu

- [ ] Mỗi kiểu có một ứng dụng thử nhỏ trong CI và chạy qua.
- [ ] Token hết hạn giữa lượt chạy không bị hiểu là "đã từ chối truy cập".
- [x] Xác thực hỏng cho kết quả Chưa rõ kèm lý do, không bao giờ là Đạt.

## Cách kiểm thử

- Test hết hạn giữa chừng, sai thông tin, máy chủ xác thực không phản hồi.

## Ngoài phạm vi

Đăng nhập có MFA, SAML và luồng cần trình duyệt.
