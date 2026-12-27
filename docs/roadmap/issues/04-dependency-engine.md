---
id: N52-04
title: Xử lý lỗ hổng phụ thuộc của engine và thêm cổng kiểm tra
milestone: M0 Nền phát hành sạch
priority: P0
size: M
labels: [security, engine, ci]
depends: [N52-01]
private: false
---

## Bối cảnh

`npm audit` ở thư mục gốc sạch, nhưng `engine/` báo 20 lỗ hổng: 1 critical, 12 high, 7 moderate, chủ yếu qua Newman và postman-runtime. CI chưa kiểm tra phần này.

## Việc cần làm

- Phân loại từng lỗ hổng: có chạm tới được trong cách engine dùng Newman hay không.
- Nâng cấp hoặc dùng `overrides`; nếu Newman không còn bản vá thì đánh giá bỏ Newman khỏi bản phát hành và chỉ giữ bộ thực thi riêng.
- Thêm `npm audit --audit-level=high` cho gốc và engine, quét image container, bật Dependabot.

## Tiêu chí nghiệm thu

- [ ] Không còn lỗ hổng high hoặc critical trong gói phát hành, hoặc có ngoại lệ ghi lý do, người duyệt và ngày hết hạn.
- [ ] CI đỏ khi xuất hiện lỗ hổng high mới.

## Cách kiểm thử

- Chạy lại 321 test của engine và bộ Newman trên Mobile v1, v2; kết quả phải giữ nguyên 0/7 và 7/7.
