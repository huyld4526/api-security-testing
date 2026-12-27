---
id: N52-26
title: Bổ sung kiểm tra giới hạn tần suất, TLS, header và CORS cho mọi API
milestone: M2 Kết quả đáng tin
priority: P1
size: M
labels: [detection]
depends: [N52-14, N52-19]
private: false
---

## Bối cảnh

Danh mục có 12 loại nhưng bộ hiện tại chỉ phủ 7. `API4_RATE_LIMITING`, `TLS`, `SECURITY_HEADERS` có trong giao diện mà chưa có phép thử tự động.

## Việc cần làm

- Thêm phép thử không phá hủy cho TLS, header bảo mật, CORS và giới hạn tần suất trong hạn mức đã duyệt.
- Ẩn hoặc ghi rõ "chưa tự động" với loại chưa có phép thử.
- Đổi tên "Kiểm tra toàn diện" thành tên mô tả đúng phạm vi.

## Tiêu chí nghiệm thu

- [ ] Mỗi loại hiển thị trên giao diện đều có phép thử hoặc nhãn chưa hỗ trợ.
- [ ] Thử giới hạn tần suất không vượt số request đã duyệt.

## Cách kiểm thử

- Ứng dụng thử có và không có từng biện pháp bảo vệ.
