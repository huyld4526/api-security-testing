---
id: N52-25
title: Ma trận truy cập: vai trò nào gọi được thao tác nào
milestone: M2 Kết quả đáng tin
priority: P0
size: M
labels: [frontend, detection, ux]
depends: [N52-19, N52-21]
private: false
---

## Bối cảnh

Đây là điểm khác biệt nên đặt ở trung tâm sản phẩm. Người dùng Postman có thể tự viết từng phép thử, nhưng khó nhìn được toàn cảnh ai truy cập được gì.

## Việc cần làm

- Màn hình lưới: hàng là thao tác, cột là không đăng nhập, chủ sở hữu, người dùng khác, quản trị viên; mỗi ô là mong đợi và thực tế.
- Cho người dùng xác nhận hoặc sửa kỳ vọng, có phiên bản. Kỳ vọng này trở thành quy tắc để chấm.
- So sánh hai phiên bản ngay trên lưới; xuất CSV và đưa vào báo cáo.

## Tiêu chí nghiệm thu

- [ ] Ô chưa kiểm tra khác rõ với ô đạt, không chỉ bằng màu.
- [ ] Dùng được với 500 thao tác và trên màn hình 390 px.
- [ ] Sửa kỳ vọng tạo dấu vết trong nhật ký.

## Cách kiểm thử

- Test hiển thị với dữ liệu lớn, trình đọc màn hình và bàn phím.
