---
id: N52-11
title: Quản lý ứng dụng, phiên bản và môi trường từ giao diện
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: M
labels: [backend, frontend, database]
depends: [N52-10]
private: false
---

## Bối cảnh

Trước đây `database/seed.sql` là nơi duy nhất tạo target và version, trong khi `database/README.md` cấm chạy seed trên production, nên bản cài mới không dùng được.

## Đã có

- Tạo ứng dụng, thêm phiên bản, đổi địa chỉ (xóa luôn tài khoản thử đã lưu), ngừng dùng; có nhật ký (`backend/src/targets/`, `frontend/src/pages/OwnApi.tsx`).
- Quyết định: ANALYST được thêm ứng dụng và phiên bản, vì vẫn cần ADMIN khác duyệt trước khi chạy. Chỉ ADMIN được ngừng dùng.
- Còn lại: đổi tên, sửa môi trường, xem lại ứng dụng đã ngừng, bỏ UUID cứng của Mobile.

## Việc cần làm

- API và màn hình tạo, sửa, ngừng dùng ứng dụng; tạo phiên bản với tên, địa chỉ và môi trường (dev, test, staging).
- Đổi địa chỉ thì phạm vi đã duyệt mất hiệu lực. Cơ chế này đã có ở trigger `require_active_scope`; cần thông báo trước cho người dùng.
- Ngừng dùng thay cho xóa, vì khóa ngoại đang là `ON DELETE RESTRICT`.
- Bỏ phụ thuộc vào UUID cứng của Mobile Backend trong `shared/suite.ts`; bộ có sẵn trở thành dữ liệu mẫu của lab.
- Ghi nhật ký mọi thay đổi.

## Tiêu chí nghiệm thu

- [x] DB trống, không seed: người dùng đi hết luồng tạo ứng dụng đến lần chạy đầu tiên mà không cần SQL.
- [x] VIEWER không tạo hoặc sửa được qua API; ANALYST không ngừng dùng được ứng dụng.
- [x] Ứng dụng đã ngừng không nhận phạm vi hoặc lượt chạy mới, nhưng kết quả cũ vẫn xem được.

## Cách kiểm thử

- Test API theo vai trò, tên trùng, địa chỉ sai, đổi địa chỉ khi đang có lượt chạy.
- E2E trên DB không seed.
