---
id: N52-42
title: SARIF dùng được với GitHub code scanning và xuất JUnit
milestone: M4 Vào quy trình phát triển
priority: P1
size: S
labels: [integration]
depends: [N52-24]
private: false
---

## Bối cảnh

`backend/src/reports/export.ts` xuất SARIF nhưng không có `physicalLocation`. Chưa kiểm tra tải lên GitHub code scanning.

## Việc cần làm

- Bổ sung vị trí, ví dụ trỏ tới file đặc tả và thao tác; giữ dấu vân tay ổn định.
- Kiểm tra theo schema SARIF 2.1.0 trong test.
- Xuất JUnit XML cho các hệ thống CI.

## Tiêu chí nghiệm thu

- [ ] Tải lên GitHub code scanning thành công, chạy lại không tạo cảnh báo trùng.
- [ ] GitLab và Jenkins hiển thị được kết quả JUnit.

## Cách kiểm thử

- Tải thật lên một repo thử.
