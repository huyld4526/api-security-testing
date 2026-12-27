---
id: N52-21
title: Kết luận BOLA dựa trên nội dung phản hồi, không chỉ mã 2xx
milestone: M2 Kết quả đáng tin
priority: P0
size: M
labels: [detection, bug]
depends: []
private: false
---

## Bối cảnh

Trong `generated/execute.ts`, hàm `judge` trả FAIL ngay khi request thử nhận mã 2xx. API trả 200 kèm dữ liệu của chính người gọi, dữ liệu công khai, danh sách rỗng hoặc thông báo lỗi trong body sẽ bị báo nhầm là lỗ hổng. StackHawk đã phải bỏ các luật một tài khoản trong HawkScan 6.6.0 vì báo nhầm mức cao, nên đây là rủi ro có thật của nhóm công cụ này.

Việc này làm được ngay, không cần chờ M1.

## Đã có

- Phép thử tự sinh so nội dung với phản hồi của chủ sở hữu, của người thử và của người không đăng nhập; mỗi kết luận có lý do. Có API mẫu chứa các bẫy báo nhầm trong `backend/tests/fixtures/shop.ts`.
- Còn lại: hàm `judge` của ca AI vẫn kết luận theo mã 2xx.

## Việc cần làm

- Lấy thêm phản hồi của chủ sở hữu làm chuẩn, rồi so với phản hồi của người thử theo trường định danh và dữ liệu riêng.
- Chỉ kết luận FAIL khi thấy dữ liệu của người khác hoặc thay đổi có hiệu lực. Nếu 2xx nhưng không đủ bằng chứng thì là Chưa rõ.
- Nhận biết đối tượng công khai bằng cách gọi khi không đăng nhập.
- Lưu mức tin cậy và lý do kết luận bằng câu dễ hiểu.

## Tiêu chí nghiệm thu

- [ ] Có test cho: 200 trả dữ liệu của mình, 200 body rỗng, 200 kèm mã lỗi, đối tượng công khai, 404 giả, 302 về trang đăng nhập.
- [x] Mobile v1 vẫn phát hiện đủ lỗi, v2 không có báo nhầm.

## Cách kiểm thử

- Bổ sung ứng dụng thử nhỏ chứa đúng các tình huống dễ báo nhầm ở trên.
