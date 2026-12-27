---
id: N52-01
title: Gộp mã về một nhánh phát hành và bật bảo vệ nhánh
milestone: M0 Nền phát hành sạch
priority: P0
size: S
labels: [release, process]
depends: []
private: false
---

## Bối cảnh

Mã mới nhất nằm ở `feature/mirror-ui`, còn nhiều thay đổi chưa commit. Nhánh này đi trước `main` và `develop` khá xa, nhiều nhánh cũ chưa dọn, chưa nhánh nào được bảo vệ. Ngoài ra còn một bản checkout cũ khác của Portal, từng khiến một lần sửa giao diện rơi nhầm chỗ.

## Việc cần làm

- Chia phần chưa commit thành các commit theo chủ đề, mở PR vào `develop`, sau đó `develop` vào `main`.
- Bật bảo vệ cho `main` và `develop`: bắt buộc PR, một người duyệt, CI xanh, cấm force push.
- Chốt quy ước đặt tên nhánh và liên kết mã Jira với issue; ghi vào `CONTRIBUTING.md`.
- Xóa nhánh đã gộp; lưu trữ hoặc xóa bản checkout cũ sau khi xác nhận không còn thay đổi riêng.

## Tiêu chí nghiệm thu

- [ ] `main` build và chạy được từ một bản clone mới theo đúng README.
- [ ] Push thẳng vào `main` bị từ chối.
- [ ] Không còn PR hoặc nhánh mồ côi không rõ chủ.

## Cách kiểm thử

- Clone mới sang thư mục trống, chạy `npm ci`, `npm run setup`, `npm start`.
- Thử push thẳng lên `main` bằng tài khoản không phải quản trị.
