---
id: N52-35
title: Phân trang, chỉ mục và ngân sách hiệu năng
milestone: M3 Vận hành production
priority: P0
size: M
labels: [backend, database, frontend]
depends: [N52-24]
private: false
---

## Bối cảnh

Đo cục bộ với 300 báo cáo, mỗi báo cáo 200 mục: `GET /api/scans` trả toàn bộ, 118 KB, trung vị 279 ms; `GET /api/status/:id` 723 ms vì sắp xếp tràn ra đĩa. Gói JavaScript duy nhất khoảng 525 KB.

## Việc cần làm

- Phân trang theo con trỏ và bộ lọc cho lượt chạy, phát hiện, phạm vi, nhật ký.
- Lưu sẵn trạng thái mới nhất của từng phép thử thay vì tính lại toàn bộ lịch sử.
- Tách gói cho landing, cổng chính và công cụ chuyên gia.
- Chính sách giữ dữ liệu theo ứng dụng.

## Tiêu chí nghiệm thu

- [ ] Với 5.000 lượt chạy và 1 triệu phát hiện: p95 của các API đọc dưới 300 ms trên cấu hình khuyến nghị.
- [ ] JavaScript ban đầu của landing dưới 200 KB sau nén.
- [ ] Không API danh sách nào trả dữ liệu không giới hạn.

## Cách kiểm thử

- Script tạo dữ liệu lớn và đo trong CI định kỳ.

## Ghi chú

Các ngưỡng là mục tiêu đề xuất, chốt lại theo quy mô thật.
