---
id: N52-36
title: Hàng đợi bền cho tác vụ AI và đo chất lượng mô hình
milestone: M3 Vận hành production
priority: P1
size: M
labels: [backend, ai]
depends: [N52-30]
private: false
---

## Bối cảnh

Lô đề xuất nằm trong bộ nhớ API, mất khi khởi động lại và chỉ chạy một lô toàn hệ thống. Giải thích phát hiện giữ kết nối tới 280 giây. Mô hình mặc định `qwen3:4b` chưa được đo chất lượng trên dữ liệu của N5.2.

## Việc cần làm

- Đưa tác vụ AI vào hàng đợi trong DB: tiến độ, hủy, chạy lại, giới hạn theo người dùng.
- Bộ đánh giá cố định để so `qwen3:4b`, `qwen3:8b` và mô hình khác: tỷ lệ hợp lệ, tỷ lệ người duyệt nhận, độ đúng của giải thích, thời gian.
- Coi nội dung từ đặc tả và phản hồi là dữ liệu không tin cậy; thử chèn chỉ dẫn.

## Tiêu chí nghiệm thu

- [ ] Khởi động lại API không làm mất lô đang chạy.
- [ ] Không yêu cầu HTTP nào chờ mô hình quá 5 giây.
- [ ] Chọn mô hình mặc định dựa trên bảng kết quả.

## Cách kiểm thử

- Test khởi động lại giữa lô, Ollama tắt, đầu ra sai định dạng.
