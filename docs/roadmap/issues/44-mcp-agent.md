---
id: N52-44
title: Kết nối trực tiếp với IDE Agent qua MCP
milestone: M4 Vào quy trình phát triển
priority: P1
size: M
labels: [ai, integration]
depends: [N52-22, N52-24, N52-40]
private: false
---

## Bối cảnh

Tính năng Copy Prompt hiện cần copy và dán. StackHawk Wingman đã chạy thẳng trong Claude Code và Cursor, ZAP cũng có tính năng tạo prompt sửa lỗi, nên riêng Copy Prompt không còn là khác biệt.

## Việc cần làm

- Máy chủ MCP chỉ đọc: danh sách vấn đề, ngữ cảnh đã che, kết quả so sánh.
- Thao tác "chạy lại phép thử này" trong phạm vi đã duyệt, cần người dùng xác nhận.
- Token riêng theo người dùng, thừa hưởng quyền dự án, ghi nhật ký.
- Dùng chung bộ che dữ liệu và bộ dựng prompt hiện có.

## Tiêu chí nghiệm thu

- [ ] Từ Claude Code hoặc Cursor: đọc vấn đề, sửa mã, chạy lại và thấy kết quả đổi mà không rời IDE.
- [ ] Agent không tự duyệt phạm vi và không đọc được dữ liệu ngoài quyền.

## Cách kiểm thử

- Test phản hồi API chứa chỉ dẫn độc hại nhắm vào agent.
