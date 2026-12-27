---
id: N52-30
title: Runner và Portal tự phục hồi, trạng thái sức khỏe trung thực
milestone: M3 Vận hành production
priority: P0
size: M
labels: [ops, runner, backend]
depends: [N52-13]
private: false
---

## Bối cảnh

Đã tái hiện: ngắt kết nối PostgreSQL làm runner thoát hẳn (`lock.on('error')` gọi `process.exit(1)`), trong khi `/api/health` vẫn trả `ok`. Vì `start.mjs` dừng mọi tiến trình khi một tiến trình thoát, một lần chớp mạng có thể làm sập cả hệ thống.

## Việc cần làm

- Runner nối lại với thời gian chờ tăng dần; không chạy tiếp lượt mà mình không còn giữ.
- Tách kiểm tra "còn sống" và "sẵn sàng"; báo riêng DB, runner, mô hình ngôn ngữ và Kiwi.
- Chính sách khởi động lại ở container; tắt êm khi triển khai bản mới.
- Giao diện báo rõ phần nào đang hỏng.

## Tiêu chí nghiệm thu

- [ ] Khởi động lại DB giữa lượt chạy: hệ thống tự trở lại, lượt chạy có kết luận rõ ràng, không treo.
- [ ] Tắt runner thì trạng thái đổi trong vòng một phút.
- [ ] Không có request nào gửi tới mục tiêu sau khi mất quyền giữ lượt.

## Cách kiểm thử

- Test ngắt DB, ngắt mạng, `kill -9` runner ở từng giai đoạn của lượt chạy.
