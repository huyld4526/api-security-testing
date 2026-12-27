---
id: N52-31
title: Sao lưu, khôi phục và nâng cấp có diễn tập
milestone: M3 Vận hành production
priority: P0
size: M
labels: [ops, database]
depends: [N52-28]
private: false
---

## Bối cảnh

Dữ liệu hiện nằm trong một Docker volume ẩn danh và chưa có bản sao lưu nào. Chưa ai thử khôi phục. Mất volume là mất toàn bộ kết quả và nhật ký.

## Việc cần làm

- Script sao lưu mã hóa theo lịch, có thời hạn giữ và nơi lưu ngoài máy chủ.
- Hướng dẫn khôi phục từng bước; lệnh kiểm tra bản sao lưu.
- Quy trình nâng cấp: sao lưu, migration, kiểm tra, quay lui.
- Chuyển bản đang chạy sang volume có tên.

## Tiêu chí nghiệm thu

- [ ] Khôi phục sang máy trống đạt RPO và RTO đã chốt, có biên bản.
- [ ] Nâng từ bản trước lên bản mới và quay lui được trong CI.
- [ ] Sao lưu thất bại thì có cảnh báo.

## Cách kiểm thử

- Diễn tập khôi phục; so số bản ghi và mở lại báo cáo cũ.
