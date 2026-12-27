---
id: N52-03
title: Thay tài nguyên giao diện sao chép và công bố giấy phép
milestone: M0 Nền phát hành sạch
priority: P0
size: L
labels: [frontend, legal, release]
depends: [N52-01]
private: false
---

## Bối cảnh

`frontend/public/theme/` là CSS, font và hình tải từ supertokens.com; README ghi rõ phần này thuộc bản quyền SuperTokens. Repo cũng chưa có `LICENSE`. Phát hành ở trạng thái này có rủi ro pháp lý và khách hàng doanh nghiệp không thể dùng.

## Việc cần làm

- Kiểm kê file trong `public/theme`, `public/assets` và nơi đang dùng tên class dạng băm (`_6WDmGW_…`, `OzpH2q_…`).
- Dựng bộ token màu, cỡ chữ, khoảng cách và component riêng trong `src/ui`; giữ nhận diện N5.2 (cam, xanh đen).
- Chuyển từng màn sang component mới, xóa toàn bộ file sao chép và class cũ.
- Chọn giấy phép mã nguồn; thêm `LICENSE` và `THIRD_PARTY_NOTICES` cho font, icon, thư viện.

## Tiêu chí nghiệm thu

- [ ] Không còn file nào trong repo có nguồn từ supertokens.com.
- [ ] Mọi tài nguyên bên thứ ba có nguồn và giấy phép ghi trong `THIRD_PARTY_NOTICES`.
- [ ] Các màn chính đạt WCAG 2.2 AA về tương phản và dùng được bằng bàn phím.

## Cách kiểm thử

- Tìm tên class cũ và tên file cũ trong toàn repo, kỳ vọng không có kết quả.
- So ảnh chụp trước, sau ở 1440, 1024, 390 và 320 px.
- Chạy axe trên trang chủ, kết quả và đăng nhập.

## Ngoài phạm vi

Thiết kế lại luồng sử dụng. Issue này chỉ thay phần nhìn. Nếu SuperTokens cho phép bằng văn bản thì có thể thu gọn thành việc ghi giấy phép.
