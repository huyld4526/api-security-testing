---
id: N52-52
title: Pilot với ba API thật và đo giá trị
milestone: M5 Pilot và ra mắt 1.0
priority: P0
size: L
labels: [product, validation]
depends: [N52-12, N52-20, N52-22, N52-23, N52-25, N52-28, N52-29, N52-30, N52-31, N52-32, N52-37, N52-40]
private: false
---

## Bối cảnh

Đến nay sản phẩm chỉ chạy trên lab do nhóm viết. Không gì thay thế được việc dùng với API thật của người khác.

## Việc cần làm

- Chọn ba API thật có chủ sở hữu đồng ý bằng văn bản, khác nhau về xác thực và cách đặt ID; ưu tiên có một API nội bộ của VNPT NET.
- Đo: thời gian tới kết quả đầu tiên, tỷ lệ báo nhầm, số vấn đề được chủ API xác nhận, công sức thiết lập.
- Chủ API so với cách họ đang làm, gồm Postman hoặc ZAP.
- Phỏng vấn sau 2 và 4 tuần: còn dùng không, vì sao.

## Tiêu chí nghiệm thu

- [ ] Ít nhất 2 trên 3 nhóm tiếp tục dùng sau pilot.
- [ ] Precision trên phát hiện được chủ API phân loại từ 90%.
- [ ] Danh sách việc phải sửa trước 1.0 được chốt.

## Cách kiểm thử

- Biên bản cho phép, nhật ký lượt chạy và bảng phân loại của chủ API.

## Điều kiện dừng

Nếu dưới 2 nhóm muốn dùng tiếp, dừng việc ra mắt và xem lại định vị trước khi làm thêm tính năng.
