---
id: N52-19
title: Bộ kiểm tra phân quyền tất định, sinh từ đặc tả và không cần LLM
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: L
labels: [detection, backend]
depends: [N52-15, N52-18]
private: false
---

## Bối cảnh

Phần quan trọng nhất không nên phụ thuộc vào mô hình ngôn ngữ. Khung sinh request trong `generated/plan.ts` đã tất định, có thể mở rộng.

## Đã có

- Tự sinh năm loại phép thử cho mọi thao tác GET: đọc dữ liệu người khác, không đăng nhập, token bị sửa, chức năng quản trị, lộ trường bí mật (`access/plan.ts`). Giới hạn mới: 300 route, 2000 request.
- Còn lại: token hết hạn, BOLA khi sửa, gán trường đặc quyền (cùng N52-27), chạy trên crAPI.

## Việc cần làm

- Tự sinh ca cho mọi thao tác phù hợp: BOLA đọc và sửa, BFLA, thiếu xác thực, token sai chữ ký hoặc hết hạn, lộ trường nhạy cảm, gán trường đặc quyền.
- LLM chỉ bổ sung ý tưởng cho trường hợp nghiệp vụ; hiển thị tách riêng.
- Mỗi ca có mã ổn định để so sánh giữa các lần chạy.
- Cho xem trước danh sách request và số lượng trước khi xin duyệt. Nâng giới hạn 256 request và 100 route theo kết quả đo.

## Tiêu chí nghiệm thu

- [x] Tắt LLM hoàn toàn vẫn chạy trọn luồng từ đặc tả đến kết quả.
- [ ] Chạy hai lần trên cùng phiên bản cho cùng tập ca và cùng kết luận.
- [x] Kết quả ghi rõ thao tác nào chưa kiểm tra và vì sao.

## Cách kiểm thử

- Chạy trên Mobile v1, v2 và crAPI.
- Test đặc tả thiếu thông tin xác thực, thiếu tài khoản quản trị.
