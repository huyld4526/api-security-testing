---
id: N52-12
title: Xác minh quyền kiểm thử và chặn nhầm môi trường production
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: M
labels: [security, legal, backend]
depends: [N52-11, N52-14]
private: false
---

## Bối cảnh

Khi mở ra ngoài loopback, công cụ có thể bị dùng để quét hệ thống không được phép. Quy trình hai người duyệt hiện có là nền tốt nhưng chưa chứng minh tổ chức sở hữu mục tiêu.

## Đã có

- API trên Internet bị từ chối trừ khi người quản lý máy chủ ghi tên miền vào `N52_ALLOWED_HOSTS`; kiểm tra cả lúc thêm và lúc chạy.
- Người thêm phải xác nhận chủ API đã đồng ý; nhật ký ghi lại. Không có lựa chọn môi trường production.
- Còn lại: xác minh bằng DNS TXT hoặc file, thời hạn xác minh, hiển thị chủ sở hữu cho người duyệt.

## Việc cần làm

- Với địa chỉ công khai: xác minh bằng bản ghi DNS TXT hoặc file `/.well-known/`. Với địa chỉ nội bộ: quản trị viên xác nhận bằng văn bản, lưu người và thời điểm.
- Mặc định từ chối môi trường đánh dấu production. Muốn mở phải có cấu hình ở máy chủ và chỉ cho phép phép thử đọc.
- Hiển thị cho người duyệt: địa chỉ, chủ sở hữu, tài khoản, số request tối đa, có thao tác ghi hay không.

## Tiêu chí nghiệm thu

- [ ] Không tạo được lượt chạy tới tên miền chưa xác minh, kể cả khi gọi thẳng API.
- [ ] Xác minh hết hạn thì phạm vi mới bị từ chối.
- [ ] Nhật ký trả lời được: ai cho phép, cho mục tiêu nào, trong thời gian nào.

## Cách kiểm thử

- Test tên miền chưa xác minh, xác minh sai, bản ghi bị gỡ.
- Thử vượt bằng cách đổi địa chỉ sau khi duyệt.
