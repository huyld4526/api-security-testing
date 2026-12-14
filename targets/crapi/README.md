# OWASP crAPI 1.1.5 — tham chiếu instance cài sẵn

Module này dùng checkout hiện có tại `C:\Users\huy91\crAPI`; không clone, cài thêm hoặc sửa source/Compose upstream. Cấu hình chạy upstream duy nhất là `C:\Users\huy91\crAPI\deploy\docker\docker-compose.yml`. `targets/crapi/docker-compose.yml` chỉ là metadata tham chiếu, không khai báo service và không dùng để khởi chạy. Root Compose cũng đánh dấu crAPI là external nên `docker compose up -d` của Cặp 3 không tạo instance crAPI thứ hai.

## Trạng thái đã khảo sát

- Version file: `1.1.5`.
- Base URL dự kiến: `http://localhost:8888` (cũng có thể dùng `http://127.0.0.1:8888`).
- Spec: [openapi-spec.json](openapi-spec.json), OpenAPI 3.0.1, 40 paths.
- Compose có thể phân tích; khai báo 10 services. Host ports cấu hình: web `8888`, `30080`, `8443`, `30443`; MailHog `8025`; chatbot `5500`.
- Runtime chưa xác minh: Docker Desktop Engine chưa kết nối được khi khảo sát, và không thấy listener trên port crAPI. Không kết luận crAPI đang hoạt động.

## Chạy và quản lý instance hiện có

Sau khi Docker Desktop hoạt động, dùng đúng Compose hiện hữu (không dùng Compose pointer trong Cặp 3):

```powershell
docker compose -f C:\Users\huy91\crAPI\deploy\docker\docker-compose.yml up -d
docker compose -f C:\Users\huy91\crAPI\deploy\docker\docker-compose.yml ps
docker compose -f C:\Users\huy91\crAPI\deploy\docker\docker-compose.yml down
```

`down` chỉ chạy khi bạn chủ động muốn dừng stack hiện hữu. Không cần chạy `up` nếu stack đã chạy. Kiểm tra runtime an toàn, chỉ đọc:

```powershell
python scripts/check_crapi_runtime.py
```

Script kiểm tra trạng thái Docker Compose, kết nối TCP port 8888 và HTTP response ở base URL. Thành công của `docker compose config` chỉ xác minh cú pháp, không chứng minh dịch vụ đang chạy.

## Import API spec vào Cặp 1 / Cặp 2

Dùng file đã được đưa vào workspace: `targets/crapi/openapi-spec.json`. Spec khai báo server `http://localhost:8888`; nếu scanner chạy trong container, `localhost` là container scanner, vì thế cần URL host-accessible mà môi trường Cặp 1/2 hỗ trợ (ví dụ `host.docker.internal:8888` trên Docker Desktop), hoặc import file rồi override base URL. Newman có thể tạo/import collection từ spec nếu pipeline hỗ trợ OpenAPI import; Schemathesis:

```powershell
uvx schemathesis run targets/crapi/openapi-spec.json --base-url http://localhost:8888
```

Trong ZAP chọn API scan, nạp `targets/crapi/openapi-spec.json`, đặt target `http://localhost:8888`. Cặp 1 có thể upload file spec và điền cùng base URL vào cấu hình target. Không gửi scan tới endpoint ngoài lab.

## Endpoint inventory

Spec có 40 paths; các nhóm chính gồm identity/auth (`/identity/api/auth/...`, `/identity/api/v2/user/...`), vehicles (`/identity/api/v2/vehicle/...`), community/coupons (`/community/api/v2/...`) và workshop/shop/mechanic (`/workshop/api/...`). Import spec để xem đầy đủ methods, parameters và schemas; kiểm tra khả năng truy cập trên version đang chạy trước benchmark.
