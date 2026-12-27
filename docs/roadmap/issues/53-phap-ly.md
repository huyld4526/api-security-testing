---
id: N52-53
title: Điều khoản sử dụng, quyền riêng tư và kênh báo lỗ hổng
milestone: M5 Pilot và ra mắt 1.0
priority: P0
size: S
labels: [legal, docs]
depends: [N52-02, N52-03]
private: false
---

## Bối cảnh

Công cụ gửi request có chủ đích vào hệ thống người khác và lưu bằng chứng lỗ hổng. Người dùng cần biết trách nhiệm và cách dữ liệu được xử lý.

## Việc cần làm

- Chính sách sử dụng hợp pháp hiển thị khi thiết lập lần đầu.
- Mô tả dữ liệu lưu, thời hạn, nơi lưu, dữ liệu gửi cho mô hình ngôn ngữ; đối chiếu quy định bảo vệ dữ liệu cá nhân của Việt Nam với người phụ trách pháp lý.
- `SECURITY.md` với kênh báo riêng và thời hạn phản hồi.

## Tiêu chí nghiệm thu

- [ ] Người phụ trách pháp lý duyệt bằng văn bản.
- [ ] Báo thử một lỗ hổng qua kênh riêng và được phản hồi đúng hạn.

## Cách kiểm thử

- Đối chiếu từng loại dữ liệu trong DB với tài liệu.
