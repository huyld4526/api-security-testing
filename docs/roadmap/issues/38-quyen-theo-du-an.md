---
id: N52-38
title: Phân quyền theo dự án
milestone: M3 Vận hành production
priority: P1
size: M
labels: [backend, security, frontend]
depends: [N52-11]
private: false
---

## Bối cảnh

Vai trò hiện áp dụng cho toàn hệ thống: mọi người đăng nhập đều xem được phát hiện của mọi ứng dụng. Khi nhiều nhóm dùng chung, điều này làm lộ lỗ hổng giữa các nhóm.

## Việc cần làm

- Nhóm ứng dụng vào dự án; gán vai trò theo dự án; giữ vai trò quản trị hệ thống.
- Áp quyền ở một tầng truy vấn chung, thêm Row Level Security của PostgreSQL làm lớp chặn thứ hai.
- Người duyệt phải thuộc dự án và khác người yêu cầu.

## Tiêu chí nghiệm thu

- [ ] Có test phủ mọi route: người ngoài dự án nhận 404.
- [ ] Thêm route mới mà quên kiểm tra quyền thì test đỏ.

## Cách kiểm thử

- Dùng ma trận truy cập của N52-25 trên chính API của Portal.
