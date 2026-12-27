---
id: N52-10
title: Quyết định kiến trúc: runner rời, ranh giới tin cậy và mô hình triển khai
milestone: M1 Kiểm thử được API bất kỳ
priority: P0
size: S
labels: [architecture, decision]
depends: []
private: false
---

## Bối cảnh

Runner hiện là tiến trình cùng máy, đọc ghi thẳng PostgreSQL (`backend/src/runner/main.ts`) . API cần kiểm thử của khách hàng thường nằm trong mạng nội bộ của họ. Trước đây thông tin đăng nhập không đi vào Portal; nay đã đổi để người dùng tự khai báo được tài khoản thử, xem phần Đã có.

## Đã có

- Quyết định tạm cho bản chạy trên một máy: Portal nhận thông tin đăng nhập của tài khoản thử, mã hóa AES-256-GCM bằng khóa `N52_SECRET_KEY` nằm ngoài DB. API không bao giờ trả lại, chỉ runner giải mã. ADR phải quyết định giữ cách này hay chuyển bí mật sang runner khi runner tách rời (N52-13).

## Việc cần làm

- Viết ADR cho các quyết định: tự triển khai một tổ chức cho mỗi bản cài; runner đặt trong mạng của khách, chỉ mở kết nối ra ngoài tới Portal; bí mật chỉ nằm ở runner.
- Vẽ ranh giới tin cậy giữa trình duyệt, Portal, runner, API đích và mô hình ngôn ngữ.
- Ghi phương án đã loại và lý do: SaaS nhiều khách hàng, lưu mật khẩu trong Portal, agent cài trên máy từng lập trình viên.

## Tiêu chí nghiệm thu

- [ ] ADR được Tech Lead và người phụ trách bảo mật duyệt.
- [ ] Mỗi issue N52-11 đến N52-20 trỏ được tới quyết định liên quan.

## Cách kiểm thử

- Rà ADR với hai kịch bản: API trong mạng nội bộ không có đường vào, và API staging trên Internet.

## Ngoài phạm vi

SaaS nhiều khách hàng dùng chung hạ tầng. Chỉ xét lại sau 1.0 khi có nhu cầu thật.
