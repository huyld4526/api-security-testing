---
id: N52-29
title: Chạy đúng sau HTTPS: tên miền, cookie Secure, CSP
milestone: M3 Vận hành production
priority: P0
size: M
labels: [security, backend]
depends: [N52-28]
private: false
---

## Bối cảnh

`app.ts` từ chối mọi Host ngoài localhost: đã thử với tên miền khác và nhận 403. Cookie phiên dùng `req.secure` nhưng ứng dụng chưa khai báo proxy tin cậy, nên sau proxy HTTPS cookie thiếu cờ `Secure`. Portal chưa có CSP và HSTS.

## Việc cần làm

- Khai báo địa chỉ công khai và proxy tin cậy bằng cấu hình; giữ kiểm tra Host và Origin theo danh sách cho phép.
- Cookie luôn `Secure` khi địa chỉ công khai là HTTPS, thêm tiền tố `__Host-`.
- Thêm CSP không dùng inline script, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, chặn nhúng khung.
- Rà các yêu cầu dài: giải thích bằng AI có thể kéo tới 280 giây và sẽ bị proxy cắt (xem N52-36).

## Tiêu chí nghiệm thu

- [ ] Đăng nhập qua tên miền staging, cookie có `Secure`, `HttpOnly`, `SameSite=Strict`.
- [ ] Host hoặc Origin lạ bị từ chối; `X-Forwarded-*` từ nguồn không tin cậy bị bỏ qua.
- [ ] Trang chạy với CSP mà không có vi phạm trong console.

## Cách kiểm thử

- Test qua proxy thật trong CI.
- Giả header chuyển tiếp từ máy khách.
