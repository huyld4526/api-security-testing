---
id: N52-40
title: CLI và tích hợp CI/CD với cổng chất lượng
milestone: M4 Vào quy trình phát triển
priority: P0
size: L
labels: [cli, ci, integration]
depends: [N52-13, N52-19, N52-24]
private: false
---

## Bối cảnh

Người dùng Postman có Newman và Postman CLI để chạy trong pipeline. N5.2 chỉ chạy được từ giao diện, nên không thể chặn lỗi phân quyền trước khi phát hành.

## Đã có

- `npm run client` chạy bộ sưu tập, trả mã thoát và báo cáo JUnit, không cần Portal.
- Còn lại: chạy phép thử phân quyền từ CI, là phần chính của issue này.

## Việc cần làm

- CLI: tạo lượt chạy, theo dõi, tải kết quả, trả mã thoát theo ngưỡng.
- Token API theo dự án, quyền tối thiểu, thu hồi được.
- Phạm vi duyệt trước cho CI: có thời hạn, chỉ môi trường không phải production.
- Mẫu cho GitHub Actions, GitLab CI và Jenkins.
- Chỉ làm hỏng pipeline với vấn đề mới, không tính mục đã chấp nhận.

## Tiêu chí nghiệm thu

- [ ] Thêm vào một dự án mẫu trong không quá 20 dòng cấu hình.
- [ ] PR có lỗi BOLA mới bị chặn, kèm liên kết tới phát hiện.
- [ ] Lỗi hạ tầng có mã thoát khác với lỗi bảo mật.

## Cách kiểm thử

- Chạy thật trên GitHub Actions và GitLab với Mobile v1, v2.
