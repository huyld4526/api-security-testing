# OWASP Juice Shop — trạng thái và cách tích hợp

## Khảo sát máy hiện tại

- Chưa thấy source trong workspace hoặc các thư mục phổ biến đã kiểm tra.
- Chưa xác minh được Docker image hoặc container: Docker Desktop Engine không kết nối được. Không thể kết luận image chưa có.
- Không thấy host listener trên port 3000 ở lần khảo sát.
- Version chạy thực tế: **chưa xác định**. Compose hiện cấu hình image chính thức `bkimminich/juice-shop:latest`, nhưng image chưa được inspect/pull trong lượt này.
- Service trong `infra/lab/compose.yaml` chạy ở profile `juice-shop`, nên lệnh `up` mặc định không tạo thêm instance ngoài ý muốn.

## API specification đã xác minh từ upstream

`swagger.json` là bản JSON chuyển đổi trung thực từ file chính thức `swagger.yml` trong repository OWASP Juice Shop. Đây là OpenAPI 3.0.0, version `2.0.0`, chỉ mô tả **NextGen B2B API**, không phải toàn bộ API Juice Shop. Phần path được tài liệu hóa là `POST /b2b/v2/orders` (spec có server tương đối `/b2b/v2`). Upstream server source gắn Swagger UI tại `/api-docs` và nạp document từ `swagger.yml`.

Các route ngoài B2B có thể kiểm tra qua traffic/runtime/source nhưng không được liệt kê như đã có trong spec chính thức này. Runtime docs `/api-docs` chưa được truy cập vì Docker Engine chưa hoạt động.

Nguồn upstream: [swagger.yml](https://github.com/juice-shop/juice-shop/blob/master/swagger.yml), [server.ts (Swagger UI mount)](https://github.com/juice-shop/juice-shop/blob/master/server.ts).

## Kiểm tra image/runtime trước khi chạy

Sau khi Docker Desktop hoạt động, chạy các lệnh chỉ đọc sau để xác định có image/container sẵn và port có đang bị chiếm:

```powershell
docker image ls bkimminich/juice-shop
docker ps -a --filter ancestor=bkimminich/juice-shop --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
Test-NetConnection localhost -Port 3000
```

Nếu container Juice Shop hiện có đang phục vụ port 3000, dùng URL đó và không bật service `juice-shop` của Cặp 3. Nếu cần Compose quản lý instance này, chỉ làm sau khi xác định container/project ownership và tránh instance thứ hai.

## Khởi chạy service Compose của Cặp 3

Service opt-in, mặc định không chạy cùng `npm run lab:up`. Chạy từ thư mục gốc repository. Chỉ bật sau khi xác minh không có instance khác chiếm port:

```powershell
docker compose --env-file .env -f infra/lab/compose.yaml --profile juice-shop up -d juice-shop
docker compose --env-file .env -f infra/lab/compose.yaml ps juice-shop
```

Port bind loopback mặc định `127.0.0.1:3000`, chỉnh bằng `JUICE_SHOP_PORT`; image đặt qua `JUICE_SHOP_IMAGE`. Compose hiện để `latest`; để benchmark lặp lại, thay bằng tag/version đã xác minh. Chưa pull hoặc chạy image trong lượt khảo sát này.

Truy cập UI `http://127.0.0.1:3000`; Swagger UI B2B dự kiến tại `http://127.0.0.1:3000/api-docs`. Có thể dừng riêng service này bằng `docker compose --env-file .env -f infra/lab/compose.yaml --profile juice-shop stop juice-shop` nếu đó là instance do Compose Cặp 3 tạo.

## Import cho Cặp 1 / Cặp 2

- File: `targets/juice-shop/swagger.json`.
- Base URL: `http://127.0.0.1:3000`.
- Spec server tương đối `/b2b/v2`, nên endpoint B2B là `POST http://127.0.0.1:3000/b2b/v2/orders`.
- Schemathesis: `uvx schemathesis run targets/juice-shop/swagger.json --base-url http://127.0.0.1:3000`.
- ZAP/API portal: import JSON, override base URL thành URL instance hiện có. Newman cần tạo collection từ OpenAPI subset hoặc thêm request B2B thủ công.

Spec này phù hợp cho B2B endpoint; để quét toàn bộ ứng dụng cần runtime inventory/spec đầy đủ tương ứng đúng release. Không xem kết quả scan B2B là bao phủ toàn bộ Juice Shop.
