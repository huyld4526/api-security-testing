---
id: N52-45
title: Kiwi TCMS: báo lỗi cụ thể và đồng bộ lại an toàn
milestone: M4 Vào quy trình phát triển
priority: P1
size: M
labels: [integration, bug]
depends: []
private: false
---

## Bối cảnh

13 trên 35 lần đồng bộ thật thất bại, tất cả lưu cùng câu "Kiwi sync failed". `kiwi/sync.ts` dùng `catch` trống nên lý do hữu ích, ví dụ thiếu ca đã xác nhận, bị mất. Giao diện bảo người dùng xem "sync log" nhưng màn hình đó không tồn tại.

## Việc cần làm

- Phân loại lỗi: cấu hình, chứng chỉ, đăng nhập, quyền, thiếu hoặc trùng ca, hết thời gian. Lưu mã lỗi và cách xử lý, không lưu bí mật.
- Không giữ kết nối DB trong lúc gọi Kiwi.
- Chạy lại được mà không tạo Test Run trùng.
- Kiwi là tích hợp tùy chọn: ẩn khi chưa cấu hình.

## Tiêu chí nghiệm thu

- [ ] Mỗi loại lỗi có thông báo tiếng Việt và bước tiếp theo.
- [ ] Đồng bộ hai lần chỉ có một Test Run.

## Cách kiểm thử

- Test với máy chủ Kiwi giả cho từng lỗi; một lần nghiệm thu với Kiwi staging thật.
