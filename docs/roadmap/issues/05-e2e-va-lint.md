---
id: N52-05
title: Test trình duyệt đầu cuối và lint trong CI
milestone: M0 Nền phát hành sạch
priority: P0
size: M
labels: [testing, ci, frontend]
depends: [N52-01]
private: false
---

## Bối cảnh

Frontend chưa có test nào và chưa có lint; với phần này CI chỉ build. Các lỗi giao diện gần đây (nút lệch trái, chữ đen trên nền tối) chỉ được phát hiện khi nhìn ảnh chụp.

## Việc cần làm

- Thêm Playwright với DB tạm và lab Mobile v1/v2 chạy trong CI.
- Phủ các luồng: đăng nhập, xin và duyệt phạm vi bằng hai tài khoản, chạy, xem kết quả, copy prompt, so sánh, xuất báo cáo, nhập báo cáo.
- Thêm ESLint (kèm quy tắc React hooks và accessibility) và kiểm tra định dạng.
- Lưu trace và ảnh chụp khi test hỏng.

## Tiêu chí nghiệm thu

- [ ] Luồng chính chạy trong CI ở mỗi PR, không phụ thuộc máy cá nhân.
- [ ] Có test cho người sai quyền ở tầng API, không chỉ kiểm tra nút bị ẩn.
- [ ] Cố tình làm hỏng một luồng thì CI đỏ.

## Cách kiểm thử

- Chạy bộ E2E 10 lần liên tiếp, không có lần nào hỏng ngẫu nhiên.
