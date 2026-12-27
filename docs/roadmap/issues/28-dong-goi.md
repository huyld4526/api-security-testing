---
id: N52-28
title: Đóng gói image và bộ triển khai production
milestone: M3 Vận hành production
priority: P0
size: L
labels: [ops, release]
depends: [N52-13]
private: false
---

## Bối cảnh

`npm start` chạy Portal bằng máy chủ phát triển của Vite (`scripts/start.mjs`), chưa có image cho API và runner, và không nơi nào phục vụ `frontend/dist`.

## Việc cần làm

- Image cho Portal (API kèm file tĩnh) và runner: nhiều tầng, chạy không phải root, chỉ đọc, ghim digest.
- Compose production: Portal, PostgreSQL, reverse proxy, runner tùy chọn; chỉ mở cổng HTTPS.
- Migration là bước riêng bằng tài khoản riêng; ứng dụng dùng tài khoản hạn chế.
- Kiểm tra cấu hình khi khởi động, báo rõ biến thiếu hoặc yếu.
- Ký image và kèm SBOM.

## Tiêu chí nghiệm thu

- [ ] Máy Linux mới cài Docker: dựng xong bằng file cấu hình và một lệnh, không cần Node.js.
- [ ] Không có tiến trình phát triển nào trong image.
- [ ] PostgreSQL không nghe trên địa chỉ mạng ngoài.

## Cách kiểm thử

- Dựng trên máy ảo sạch trong CI rồi chạy luồng E2E.
- Quét image và cổng mở.
