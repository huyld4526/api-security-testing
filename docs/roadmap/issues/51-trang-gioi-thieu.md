---
id: N52-51
title: Trang giới thiệu đúng với năng lực và có so sánh trung thực
milestone: M5 Pilot và ra mắt 1.0
priority: P0
size: S
labels: [frontend, marketing]
depends: [N52-03, N52-23]
private: false
---

## Bối cảnh

Landing hiện hướng dẫn `npm start` cho khách, hiển thị crAPI và Juice Shop dù chưa chạy được, và chưa trả lời câu hỏi chính: khi nào nên dùng N5.2 thay vì công cụ khác.

## Việc cần làm

- Viết lại thông điệp theo người mua: vấn đề, cách làm, bằng chứng đo được.
- Trang so sánh có nguồn và ngày kiểm tra; nêu cả trường hợp nên chọn Postman, ZAP hoặc StackHawk.
- Chỉ dùng số liệu từ N52-23; bỏ lệnh dành cho nhà phát triển khỏi phần đầu trang.

## Tiêu chí nghiệm thu

- [ ] Mỗi khẳng định về tính năng có đường dẫn tới tài liệu hoặc kết quả đo.
- [ ] Không còn mục nào mô tả tính năng chưa hoạt động.

## Cách kiểm thử

- Rà từng câu trên trang với bản phát hành.
