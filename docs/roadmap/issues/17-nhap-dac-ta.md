---
id: N52-17
title: Nhập OpenAPI YAML, Swagger 2.0 và file lớn
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: M
labels: [backend, frontend]
depends: [N52-11]
private: false
---

## Bối cảnh

`shared/readOpenApi.ts` từ chối Swagger 2.0. Đây là bước đầu tiên của người dùng mới.

## Đã có

- YAML và file tới 7 MB; file lớn chỉ nhận từ người đã đăng nhập.
- Còn lại: Swagger 2.0, bộ 10 đặc tả thật, so sánh khi nhập bản mới, vị trí lỗi trong file.

## Việc cần làm

- Đọc YAML an toàn, chuyển Swagger 2.0 sang cấu trúc nội bộ.
- Nâng giới hạn riêng cho đường nhập đặc tả, có giới hạn độ sâu và thời gian xử lý.
- Giữ thêm thông tin cần để sinh dữ liệu: ví dụ, định dạng, enum, ràng buộc. Cảnh báo nếu ví dụ chứa dữ liệu nhạy cảm (`shared/redact.ts`).
- Khi nhập bản mới, cho xem thao tác thêm, bớt và đổi.

## Tiêu chí nghiệm thu

- [ ] Nhập được ít nhất 10 đặc tả công khai thật, gồm một file trên 2 MB và một file Swagger 2.0.
- [ ] File lỗi cho thông báo tiếng Việt, chỉ ra vị trí cần sửa.
- [ ] YAML lồng tham chiếu để làm tràn bộ nhớ bị chặn.

## Cách kiểm thử

- Bộ mẫu đặc tả thật trong test.
- Test file vòng lặp `$ref`, quá sâu, sai mã hóa.
