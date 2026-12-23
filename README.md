# api-security-testing
Automated API Security Testing System for Mobile Applications – VNPT Enterprise Semester, Group 15, Topic N5.2.

## Cấu trúc repository

| Đường dẫn | Vai trò |
| --- | --- |
| `frontend/` | React, Vite, UI và client `/api` |
| `backend/src/` | API TypeScript, lưu báo cáo PostgreSQL và kết nối Kiwi XML-RPC |
| `backend/tests/`, `backend/examples/` | Kiểm thử backend và JSON mẫu |
| `database/` | Migration, seed và hướng dẫn PostgreSQL |
| `infra/kiwi/` | Dockerfile và Compose của Kiwi TCMS |

Frontend và backend là hai npm workspace, dùng chung `package-lock.json`. Chạy lệnh từ thư mục gốc.

## Chạy Portal local

Yêu cầu Node.js 24 và PostgreSQL 13+ (có thể chạy bằng Docker). Chuẩn bị database theo [hướng dẫn CSDL](database/README.md); nếu đã có `002` chỉ áp dụng `003`. Thư mục `shared/` chứa định dạng báo cáo dùng chung cho Portal và API.

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Điền `DATABASE_URL` trong `.env` gốc bằng tài khoản PostgreSQL của ứng dụng. Chạy `npm run dev:api` và `npm run dev` ở hai terminal, mở địa chỉ Vite in ra. API chỉ lắng nghe ở `127.0.0.1:8000`; Vite chuyển tiếp `/api` cùng origin. Nếu cổng này đã được dùng, đặt `N52_API_PORT` trong `.env` gốc và khởi động lại cả hai tiến trình. Không đưa dịch vụ local này ra Internet: chưa có đăng nhập hay phân quyền Portal cho triển khai công khai.

## Nhập và re-test

Portal chỉ nhận kết quả kiểm thử đã có, không gọi các target hay cấp lệnh chạy công cụ. Trong màn **Targets & reports**, chọn ứng dụng và phiên bản rồi nhập JSON theo [file minh họa](backend/examples/report.json). Đây là ví dụ hợp đồng, không phải kết quả kiểm thử thật. Các run seed được đánh dấu riêng và không đại diện cho một lần chạy thật.

- `GET /api/targets`, `GET /api/scans` và `GET /api/scans/:id`: đọc dữ liệu từ PostgreSQL.
- `POST /api/reports`: nhận JSON `{ target_version_id, checks }`. Mỗi check gồm `rule_id` ổn định, HTTP `method`, `endpoint` chuẩn hóa (chỉ path template, không query/fragment), `category`, `severity`, `result` và `status_code` tùy chọn. Tối đa 1.000 check. Không gửi request/response gốc, token, cookie, credentials hay dữ liệu người dùng.
- `run` tùy chọn gồm `source_run_id` (mã duy nhất trong từng phiên bản, nên kèm tên nguồn, ví dụ `newman:build-42`), `started_at` và `finished_at` theo ISO 8601 kèm múi giờ. Lần đầu trả 201, gửi lại cùng báo cáo theo đúng thứ tự trả 200 với cùng ID. Đổi nội dung mà dùng lại mã trả 409. Thiếu `run` thì mỗi lần nhập tạo báo cáo mới và không ghi thời gian chạy giả.
- Mỗi ca có thể thêm `evidence` gồm `actor` (`SYSTEM`, `USER_A`, `USER_B`), `expected` và `observed` là mã trong [danh mục dùng chung](shared/report.ts), không phải văn bản tự do. Xem ví dụ trong màn nhập. Các nhóm mới: `INPUT_VALIDATION`, `ERROR_HANDLING`, `TLS`, `CORS`, `LOGGING`. Việc nhận kết quả không có nghĩa đã chạy những kiểm thử đó.
- Giữ nguyên `rule_id`, method, template và category giữa các phiên bản để so sánh đúng. `ERROR`, `SKIPPED` và check thiếu một phía không được tính là đã sửa.
- `GET /api/kiwi/:id`, `POST /api/kiwi/:id/push`, `POST /api/kiwi/:id/pull`: trạng thái, gửi kết quả và đọc lại trạng thái thực thi trên Kiwi. Các POST dùng `Content-Type: application/json`.

## Kiwi TCMS

Có thể dùng Kiwi đang chạy hoặc dựng image [N5.2 Kiwi](infra/kiwi/Dockerfile) bằng `docker compose -f infra/kiwi/compose.yaml up -d --build`. Trước khi chạy Compose, thiết lập ba secret `KIWI_DB_PASSWORD`, `KIWI_DB_ROOT_PASSWORD`, `KIWI_SECRET_KEY` qua môi trường Compose. Stack dùng volume độc lập và HTTPS ở `127.0.0.1:19443`. Lần đầu chạy:

```powershell
docker compose -f infra/kiwi/compose.yaml exec web python manage.py migrate
docker compose -f infra/kiwi/compose.yaml exec web python manage.py createsuperuser
```

Tạo Classification, Product/Version, Test Plan, Build và các Test Case **CONFIRMED** trong Kiwi. Cấp quyền đọc plan/case, tạo run, thêm case và cập nhật execution cho tài khoản tích hợp. Cấu hình `KIWI_*` trong `.env`, rồi khởi động lại API.

Chứng chỉ đi kèm image có thể không khớp `localhost`. Dùng Compose override để mount chứng chỉ và khóa của hostname đã cấu hình vào `/Kiwi/ssl/localhost.crt` và `/Kiwi/ssl/localhost.key` dưới dạng chỉ đọc để chúng tồn tại khi tạo lại container. Khóa phải đọc được bởi UID `1001`; không commit khóa. Với CA nội bộ, đặt `NODE_EXTRA_CA_CERTS` trỏ tới file CA PEM trong `.env` gốc hoặc môi trường shell, rồi chạy `npm run dev:api`. Lệnh này nạp biến môi trường trước khi khởi động tiến trình API. Không tắt kiểm tra TLS.

Trong màn **Kiwi TCMS sync**, chọn báo cáo và mở bảng **Ánh xạ ca kiểm thử**. Sao chép tiêu đề tương ứng với mỗi endpoint và dùng cho ca **CONFIRMED** trong Test Plan đã cấu hình. Bảng này đọc từ PostgreSQL và dùng được ngay cả khi chưa kết nối Kiwi; không cần truy vấn SQL thủ công.

**Push** tạo hoặc dùng lại Test Run dưới plan/build đã cấu hình và ghi kết quả vào ca đã xác nhận. **Pull** đọc lại trạng thái thực thi từ Kiwi và lưu riêng trong `kiwi_execution_snapshots`; không ghi đè kết quả báo cáo gốc. Nếu sửa trạng thái trực tiếp trên Kiwi và chỉ muốn đọc lại, dùng Pull, không dùng Push.

```powershell
npm run build
npm run check:api
npm run test:api
```

Đặt `N52_TEST_DATABASE_URL` tới một database **bỏ đi** tên `n52_check` đã migrate và seed để chạy thêm kiểm thử tích hợp PostgreSQL. Test ghi dữ liệu vào database đó.
