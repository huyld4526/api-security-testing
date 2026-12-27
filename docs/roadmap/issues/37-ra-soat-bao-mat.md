---
id: N52-37
title: Mô hình đe dọa và kiểm thử bảo mật cho chính Portal
milestone: M3 Vận hành production
priority: P0
size: M
labels: [security]
depends: [N52-12, N52-14, N52-22, N52-29, N52-33]
private: false
---

## Bối cảnh

Mô hình đe dọa hiện có trong `docs/security/threat-model` nói về ứng dụng lab, không phải Portal. Công cụ này biết lỗ hổng của mọi API trong tổ chức và điều khiển được runner trong mạng nội bộ, nên là mục tiêu giá trị cao.

## Việc cần làm

- Lập mô hình đe dọa cho Portal, runner, bằng chứng, token và mô hình ngôn ngữ.
- Tự kiểm thử theo OWASP ASVS mức 2; dùng chính N5.2 kiểm tra API của Portal.
- Người ngoài nhóm phát triển rà soát độc lập; xử lý phát hiện.

## Tiêu chí nghiệm thu

- [ ] Không còn lỗi high hoặc critical chưa xử lý.
- [ ] Chiếm được một runner không dẫn tới đọc dữ liệu của ứng dụng khác.
- [ ] Có biên bản rà soát kèm phạm vi và phiên bản.

## Cách kiểm thử

- Kịch bản: runner bị chiếm, ANALYST xấu ý, đặc tả độc hại, phản hồi API độc hại.
