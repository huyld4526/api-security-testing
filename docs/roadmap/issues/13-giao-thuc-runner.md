---
id: N52-13
title: Runner kết nối qua HTTPS bằng token riêng, không truy cập DB
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: L
labels: [backend, runner, security]
depends: [N52-10]
private: false
---

## Bối cảnh

Runner cần `DATABASE_URL` với quyền như API và giữ advisory lock nên mỗi DB chỉ chạy được một runner. Mô hình này buộc runner ở cạnh DB và không thể đặt trong mạng của khách hàng.

## Việc cần làm

- API cho runner: đăng ký, báo còn sống, nhận việc, xin phép trước từng request hoặc theo lô ngắn, gửi kết quả, báo lỗi.
- Token riêng cho từng runner, chỉ lưu băm, thu hồi được, gắn với danh sách ứng dụng được phép.
- Nhận việc có thời hạn; quá hạn thì lượt chạy chuyển lỗi rõ ràng hoặc cho runner khác nhận, không chạy trùng.
- Giữ nguyên bảo đảm hiện có: hủy hoặc thu hồi phạm vi thì dừng lưu lượng ngay.
- Màn hình quản lý runner: trạng thái, phiên bản, lần cuối liên lạc.

## Tiêu chí nghiệm thu

- [ ] Runner chạy trên máy khác, chỉ cần địa chỉ Portal và token, không mở cổng vào.
- [ ] Hai runner chạy song song không nhận trùng việc.
- [ ] Mất mạng rồi có lại: runner tự nối lại và không gửi thêm request sau khi phạm vi bị thu hồi.
- [ ] Token bị thu hồi không nhận được việc mới.

## Cách kiểm thử

- Test hai runner tranh việc, ngắt mạng giữa lượt, thu hồi token, thu hồi phạm vi giữa lượt.
- Chạy lại bộ test cổng phạm vi hiện có trên đường mới.
