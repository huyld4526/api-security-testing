---
id: N52-23
title: Bộ đo độ chính xác công khai và cổng chất lượng trong CI
milestone: M2 Kết quả đáng tin
priority: P0
size: L
labels: [detection, testing]
depends: [N52-19, N52-21]
private: false
---

## Bối cảnh

`kpi-evaluation/` chỉ có ground truth cho Mobile Backend do chính nhóm viết, và kết quả thô còn là file ví dụ. Chưa có con số nào thuyết phục được người đang cân nhắc giữa nhiều công cụ.

## Việc cần làm

- Lập ground truth có nguồn cho crAPI và ít nhất hai ứng dụng có lỗ hổng khác, kèm một ứng dụng an toàn để đo báo nhầm.
- Ghim phiên bản ứng dụng, tự chạy và chấm bằng `kpi-evaluation/scripts`.
- Đo precision, recall, số thao tác được phủ, thời gian và số request.
- Chạy một công cụ mở như ZAP hoặc Schemathesis trên cùng bộ để có mốc so sánh; công bố cách làm và giới hạn.

## Tiêu chí nghiệm thu

- [ ] Kết quả tái lập được bằng một lệnh.
- [ ] Với BOLA, BFLA và thiếu xác thực: precision từ 95%, recall từ 80% trên bộ đã công bố.
- [ ] PR làm giảm precision hoặc recall quá ngưỡng bị CI chặn.

## Cách kiểm thử

- Người không thuộc nhóm phát triển luật rà lại ground truth.

## Ghi chú

Ngưỡng trên là mục tiêu đề xuất, chưa phải số đã đo. Chốt lại sau lần đo đầu tiên.
