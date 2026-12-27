---
id: N52-27
title: Kiểm thử thao tác sửa, xóa an toàn và có dọn dẹp
milestone: M2 Kết quả đáng tin
priority: P1
size: M
labels: [runner, detection]
depends: [N52-18, N52-21]
private: false
---

## Bối cảnh

`generated/plan.ts` từ chối DELETE và gửi lại chính dữ liệu của nạn nhân để tránh làm hỏng. An toàn, nhưng bỏ sót nhóm lỗi nghiêm trọng nhất: sửa và xóa dữ liệu người khác.

## Việc cần làm

- Chỉ tác động lên đối tượng do runner tạo trong chính lượt chạy.
- Phạm vi phải ghi rõ có thao tác ghi; người duyệt xác nhận riêng.
- Dọn dẹp sau lượt chạy, kể cả khi bị hủy; báo danh sách không dọn được.

## Tiêu chí nghiệm thu

- [ ] Không phép thử nào chạm vào đối tượng không do runner tạo.
- [ ] Hủy giữa chừng vẫn dọn hoặc báo rõ phần còn lại.

## Cách kiểm thử

- Đếm bản ghi trước và sau trên lab.
- Ngắt runner ngay sau bước tạo.
