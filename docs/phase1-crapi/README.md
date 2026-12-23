# Giai đoạn 1 (OWASP crAPI) – Kiểm thử Authorization & BFLA

**Đề tài:** N5.2 – Kiểm thử bảo mật API giữa ứng dụng di động và hệ thống Backend (Nhóm 15, UTH – VNPT NET)  
**Phạm vi tài liệu:** Nghiên cứu cơ chế Authorization, lỗ hổng BFLA (OWASP API5:2023), xác định API phân quyền trên OWASP crAPI, xây dựng bộ 7 Test Case và đánh giá khả năng tự động hóa phục vụ phối hợp/bàn giao cho **SCRUM-8**.

## Danh mục tài liệu & công cụ

1. [01-nghien-cuu-authorization-va-bfla.md](./01-nghien-cuu-authorization-va-bfla.md) — Cơ chế Authorization, phân biệt Authentication vs Authorization, phân tích kiến trúc phân quyền thực tế trên mã nguồn OWASP crAPI, và lỗ hổng BFLA (nguyên nhân, ảnh hưởng, khắc phục).
2. [02-danh-sach-api-phan-quyen-crapi.md](./02-danh-sach-api-phan-quyen-crapi.md) — Danh sách 18 API trọng điểm trên 3 microservice của crAPI kèm Role Matrix và trạng thái kiểm soát quyền thực tế.
3. [03-bo-test-case-authorization-crapi.md](./03-bo-test-case-authorization-crapi.md) — Bộ 7 Test Case (`TC-AUTHZ-01` → `TC-AUTHZ-07`) đầy đủ điều kiện, dữ liệu đầu vào, các bước thực hiện, kết quả mong đợi và hành vi thực tế trên crAPI.
4. [04-phan-tich-kha-nang-tu-dong-hoa.md](./04-phan-tich-kha-nang-tu-dong-hoa.md) — Đánh giá khả năng tự động hóa từng Test Case theo stack N5.2 (Postman/Newman, Jest + Axios / pytest, OWASP ZAP, Jenkins/Allure).
5. [05-ban-giao-scrum8-va-bao-cao-sprint.md](./05-ban-giao-scrum8-va-bao-cao-sprint.md) — Checklist Acceptance Criteria Jira, hướng dẫn bàn giao cho `SCRUM-8` và mẫu báo cáo cuối Sprint.
6. [06-ket-qua-thuc-thi-scrum8.md](./06-ket-qua-thuc-thi-scrum8.md) — **(`SCRUM-8`)** Bảng kết quả thực thi thực tế 7 Test Case (`20` requests) kèm phân loại `PASS` / `FAIL` / `NEED REVIEW` và ảnh minh chứng.
7. [07-phan-tich-lo-hong-va-khac-phuc-scrum8.md](./07-phan-tich-lo-hong-va-khac-phuc-scrum8.md) — **(`SCRUM-8`)** Phân tích chi tiết nguyên nhân gốc rễ, mức độ ảnh hưởng và đề xuất khắc phục cho các lỗ hổng phát hiện được.
8. [08-phan-tich-tu-dong-hoa-scrum8.md](./08-phan-tich-tu-dong-hoa-scrum8.md) — **(`SCRUM-8`)** Đánh giá khả năng tự động hóa từng Test Case dựa trên kết quả chạy thực tế bằng Newman CLI.
9. [evidence/request-response-log-scrum8.md](./evidence/request-response-log-scrum8.md) — **(`SCRUM-8`)** Log Request/Response chi tiết của 20 request (đã che toàn bộ JWT/mật khẩu).
10. [../../postman/N5.2_crAPI_AuthZ_BFLA.postman_collection.json](../../postman/N5.2_crAPI_AuthZ_BFLA.postman_collection.json) — Bộ Postman Collection sẵn sàng import và chạy trên lab Docker crAPI (`http://localhost:8888`).
11. [../../postman/N5.2_crAPI_Local.postman_environment.example.json](../../postman/N5.2_crAPI_Local.postman_environment.example.json) — Mẫu biến môi trường Postman cho lab cục bộ (không chứa secret thật).

## Kiểm thử BOLA (`SCRUM-9`)

- [09-nghien-cuu-bola-crapi.md](./09-nghien-cuu-bola-crapi.md)
- [10-bo-test-case-bola-crapi.md](./10-bo-test-case-bola-crapi.md)
- [11-phan-tich-tu-dong-hoa-bola.md](./11-phan-tich-tu-dong-hoa-bola.md)
- [12-ban-giao-scrum9-va-bao-cao-sprint.md](./12-ban-giao-scrum9-va-bao-cao-sprint.md)
- [Collection BOLA](../../postman/N5.2_crAPI_BOLA.postman_collection.json)

## Kiểm thử xác thực (`SCRUM-5`, `SCRUM-6`)

- [01-nghien-cuu-authentication.md](./authentication/01-nghien-cuu-authentication.md)
- [02-danh-sach-api-authentication.md](./authentication/02-danh-sach-api-authentication.md)
- [03-test-case-authentication.md](./authentication/03-test-case-authentication.md)
- [04-phan-tich-tu-dong-hoa.md](./authentication/04-phan-tich-tu-dong-hoa.md)
- [05-ket-qua-thuc-thi.xlsx](./authentication/05-ket-qua-thuc-thi.xlsx)
- [Collection xác thực](../../postman/N5.2_crAPI_Authentication.postman_collection.json): tài khoản và JWT lấy từ environment. Điền các biến `jwt_*` bằng token lab của bạn trước khi chạy.
