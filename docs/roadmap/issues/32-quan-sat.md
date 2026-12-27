---
id: N52-32
title: Log có cấu trúc, số đo và cảnh báo
milestone: M3 Vận hành production
priority: P0
size: M
labels: [ops]
depends: [N52-28, N52-30]
private: false
---

## Bối cảnh

Hệ thống chỉ có vài dòng `console.error`. Khi có sự cố, người vận hành không biết lượt chạy nào hỏng, hỏng ở đâu và bao nhiêu người bị ảnh hưởng.

## Việc cần làm

- Log JSON có mã yêu cầu và mã lượt chạy; đi qua bộ che dữ liệu.
- Số đo theo chuẩn Prometheus: tỷ lệ lỗi, độ trễ, hàng đợi, thời gian chạy, runner sống, dung lượng đĩa, tuổi bản sao lưu.
- Bộ cảnh báo mẫu và sổ tay xử lý cho từng cảnh báo.

## Tiêu chí nghiệm thu

- [ ] Từ một thông báo lỗi trên giao diện tìm được log tương ứng bằng mã yêu cầu.
- [ ] Mỗi cảnh báo đã được kích hoạt thử một lần.
- [ ] Chuỗi mồi nhạy cảm không xuất hiện trong log.

## Cách kiểm thử

- Gây lỗi có chủ đích cho từng cảnh báo.
