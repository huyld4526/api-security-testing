---
id: N52-20
title: Trình hướng dẫn thiết lập lần đầu
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: M
labels: [frontend, ux]
depends: [N52-11, N52-15, N52-17, N52-19]
private: false
---

## Bối cảnh

Người dùng Postman quen gửi request đầu tiên sau vài phút. Portal hiện đòi hiểu phạm vi, runner, hồ sơ, bộ kiểm thử trước khi thấy giá trị.

## Đã có

- Luồng một trang: thêm API, đưa tài liệu, khai báo tài khoản, xem phép thử, xin phép, chạy. Lỗi trong luồng hiện bằng tiếng Việt kèm cách xử lý.
- API mẫu để thử: `node backend/tests/fixtures/shop.ts 8090`.
- Còn lại: quan sát người dùng thật, kiểm tra kết nối trước khi chạy, chế độ một người.

## Việc cần làm

- Một luồng duy nhất: tạo ứng dụng, nhập đặc tả, nối runner, khai báo hai tài khoản thử, kiểm tra kết nối, xem trước, xin duyệt, chạy.
- Lưu tiến độ giữa chừng; mỗi bước báo thiếu gì và cách sửa.
- Có ứng dụng mẫu để thử trước khi dùng API thật.
- Với bản cài một người: cho phép chế độ tự duyệt trên môi trường dev, bật có chủ đích ở cấu hình máy chủ và ghi nhật ký.

## Tiêu chí nghiệm thu

- [ ] 5 người chưa từng dùng, có sẵn đặc tả và hai tài khoản thử, có kết quả đầu tiên trong 30 phút mà không cần trợ giúp.
- [ ] Mọi lỗi trong luồng hiện bằng tiếng Việt và nêu bước tiếp theo.

## Cách kiểm thử

- Quan sát người dùng thật, ghi thời gian và chỗ kẹt.
- E2E cho luồng thành công và từng bước lỗi.
