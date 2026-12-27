---
id: N52-24
title: Vòng đời phát hiện: phân loại, báo nhầm, chấp nhận rủi ro
milestone: M2 Kết quả đáng tin
priority: P0
size: L
labels: [backend, frontend, database]
depends: [N52-21]
private: false
---

## Bối cảnh

Mỗi lượt chạy tạo danh sách phát hiện riêng. Không đánh dấu được báo nhầm, không gán người xử lý, nên lượt sau người dùng phải xem lại từ đầu.

## Việc cần làm

- Gộp theo dấu vân tay đã có thành một vấn đề xuyên suốt: Mới, Đã xác nhận, Đang sửa, Đã sửa, Báo nhầm, Chấp nhận rủi ro.
- Tự chuyển Đã sửa khi chạy lại đạt; tự mở lại khi tái phát.
- Báo nhầm và chấp nhận rủi ro bắt buộc có lý do, người quyết định và ngày hết hạn.
- Gán người, bình luận, lịch sử thay đổi. Bỏ hoặc dùng thật các bảng `retest_*` đang trống.

## Tiêu chí nghiệm thu

- [ ] Mục đã đánh dấu báo nhầm không làm hỏng CI ở lượt sau.
- [ ] Hết hạn chấp nhận rủi ro thì vấn đề mở lại.
- [ ] Trả lời được: vấn đề này xuất hiện từ khi nào, sửa ở phiên bản nào.

## Cách kiểm thử

- Test chuỗi FAIL, PASS, FAIL; kết quả ERROR không được tính là đã sửa.
