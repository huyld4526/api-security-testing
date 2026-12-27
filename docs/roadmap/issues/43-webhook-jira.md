---
id: N52-43
title: Webhook và tạo issue trên Jira, GitHub
milestone: M4 Vào quy trình phát triển
priority: P1
size: M
labels: [integration, backend]
depends: [N52-24]
private: false
---

## Bối cảnh

Phát hiện chỉ có giá trị khi tới đúng người sửa. Hiện chỉ xuất file hoặc copy tay.

## Việc cần làm

- Webhook ký HMAC cho các sự kiện: vấn đề mới, tái phát, đã sửa, lượt chạy lỗi.
- Tạo và liên kết issue Jira, GitHub; cập nhật khi vấn đề được sửa.
- Mặc định chỉ gửi tóm tắt và liên kết, không gửi bằng chứng.
- Gửi lại có giới hạn, có màn hình xem lần gửi hỏng.

## Tiêu chí nghiệm thu

- [ ] Một vấn đề chỉ tạo một issue dù chạy nhiều lần.
- [ ] Địa chỉ webhook nội bộ nguy hiểm bị chặn như ở N52-14.

## Cách kiểm thử

- Test máy nhận lỗi, chậm, trả sai.
