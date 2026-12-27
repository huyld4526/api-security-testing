---
id: N52-14
title: Cổng phạm vi hỗ trợ HTTPS, địa chỉ bất kỳ, tiền tố đường dẫn và query
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: L
labels: [runner, security]
depends: [N52-13]
private: false
---

## Bối cảnh

Trước đây `runner/gateway.ts` chỉ chấp nhận `http://` loopback với đường dẫn gốc, dùng module `http`, và từ chối mọi URL có query vì biểu thức kiểm tra đường dẫn không nhận dấu `?`. API thật gần như luôn dùng HTTPS, thường có tiền tố như `/api/v1` và tham số query.

## Đã có

- HTTPS có kiểm tra chứng chỉ, tiền tố đường dẫn, query, ghim địa chỉ DNS cho cả lượt chạy, chặn link-local và metadata, không đi theo chuyển hướng (`runner/gateway.ts`, `targets/address.ts`).
- Còn lại: danh sách tham số query theo đặc tả, giới hạn tốc độ và `Retry-After`, chặn địa chỉ của chính Portal, test chứng chỉ sai và hết hạn, nhật ký cho request bị chặn.

## Việc cần làm

- Hỗ trợ HTTPS có kiểm tra chứng chỉ, CA nội bộ khai báo ở runner; không có tùy chọn tắt kiểm tra chứng chỉ trong giao diện.
- Hỗ trợ tiền tố đường dẫn và danh sách tham số query được phép theo đặc tả.
- Phân giải tên miền một lần rồi ghim địa chỉ; chặn địa chỉ metadata của cloud, link-local và địa chỉ của chính Portal trừ khi được khai báo rõ.
- Không đi theo chuyển hướng ra ngoài phạm vi.
- Giới hạn tốc độ và số kết nối đồng thời theo phạm vi, tôn trọng `Retry-After`.

## Tiêu chí nghiệm thu

- [ ] Chạy được với một API HTTPS dùng CA nội bộ và có tiền tố.
- [x] Đổi bản ghi DNS sau khi duyệt không đưa được request tới địa chỉ khác.
- [ ] Địa chỉ `169.254.169.254`, chuyển hướng ra ngoài và route ngoài danh sách đều bị chặn, có ghi nhật ký.
- [ ] Tốc độ thực đo không vượt giới hạn đã duyệt.

## Cách kiểm thử

- Test chứng chỉ sai, hết hạn, sai tên miền; DNS đổi địa chỉ; chuyển hướng; đường dẫn mã hóa hai lần; `..`.
