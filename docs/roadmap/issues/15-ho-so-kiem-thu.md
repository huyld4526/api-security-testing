---
id: N52-15
title: Hồ sơ kiểm thử cho mọi ứng dụng, thay cho lab-profile.json viết tay
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: L
labels: [backend, frontend, runner]
depends: [N52-11, N52-13]
private: false
---

## Bối cảnh

Ca do AI đề xuất vẫn cần file `targets/<tên>/lab-profile.json` trong mã nguồn, chứa cả mật khẩu tài khoản lab (`generated/profile.ts`). Chỉ Mobile Backend có file này.

## Đã có

- Khai báo hai tài khoản thường và một quản trị viên từ giao diện; thao tác quản trị được gợi ý từ đường dẫn; bí mật mã hóa và chỉ ghi (`backend/src/access/`, migration 010).
- Còn lại: nút đăng nhập thử, mẫu body, phiên bản hồ sơ trong từng lượt chạy, chuyển `lab-profile.json`, thử trên crAPI.

## Việc cần làm

- Tách hồ sơ làm hai phần: phần không bí mật lưu trong DB có phiên bản; phần bí mật chỉ nằm ở runner, tham chiếu bằng tên.
- Phần không bí mật: vai trò của từng tài khoản thử, thao tác dành cho quản trị, trường nhạy cảm, mẫu body, cách đăng nhập.
- Giao diện điền dần, gợi ý sẵn từ đặc tả OpenAPI.
- Nút kiểm tra hồ sơ: runner đăng nhập thử từng tài khoản và báo kết quả, không trả token về Portal.
- Công cụ chuyển `lab-profile.json` cũ sang dạng mới rồi bỏ cách cũ.

## Tiêu chí nghiệm thu

- [ ] Tạo hồ sơ cho crAPI hoàn toàn từ giao diện, không sửa mã nguồn.
- [x] Tìm trong DB, log và phản hồi API không thấy mật khẩu hoặc token.
- [ ] Mỗi lượt chạy ghi lại phiên bản hồ sơ đã dùng.

## Cách kiểm thử

- Test thiếu tài khoản thứ hai, sai mật khẩu, hồ sơ đổi khi đang chạy.
- Chạy lại bộ AI trên Mobile v1, v2 bằng hồ sơ mới, kết quả không đổi.
