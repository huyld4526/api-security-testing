# ZAP Passive Scan REST API · MVP

API Express độc lập trong [src/zap](../src/zap/server.ts), chỉ lắng nghe tại `127.0.0.1:3102`. Backend chạy trên cùng máy có thể gửi URL của một endpoint HTTP trong lab đã được chọn trước. Phiên ZAP gửi **một GET**, yêu cầu HTTP 200 và phân tích thụ động thông điệp quan sát được. Không dò endpoint khác, không theo redirect, không chạy Active Scan. Kết quả không đánh giá toàn bộ API.

## Khởi động nhanh

Các lệnh chạy từ `engine/`, với Node.js 24, các dependency của Engine đã cài theo lockfile và Docker Linux cục bộ. Không cần khởi động Newman hoặc Backend. Image Node bên dưới chỉ phục vụ [fixture HTTP tổng hợp](../tests/fixtures/zap-lab.cjs). Chỉ ZAP chính thức thực hiện phân tích.

### PowerShell

```powershell
docker pull ghcr.io/zaproxy/zaproxy:stable
docker image inspect ghcr.io/zaproxy/zaproxy:stable --format '{{json .RepoDigests}}'
docker run --rm --network none --hostname localhost ghcr.io/zaproxy/zaproxy:stable zap.sh -version
npm.cmd run build
```

Fixture cần image `node:24.17.0-bookworm-slim` có trên máy. Nếu thiếu, tải bằng `docker pull node:24.17.0-bookworm-slim`. Mở cùng cửa sổ PowerShell trong `engine/` và chạy khối dưới đây. Dừng API bằng Ctrl+C khi hoàn tất.

```powershell
$fixture = Get-Content -LiteralPath tests/fixtures/zap-lab.cjs -Raw -Encoding utf8
$labId = docker run -d --rm --pull=never --network none --hostname localhost --add-host target-api:127.0.0.1 --cap-drop ALL --security-opt no-new-privileges --user node node:24.17.0-bookworm-slim node -e $fixture
if ($LASTEXITCODE -ne 0 -or $labId -notmatch '^[a-f0-9]{64}$') { throw 'Lab failed' }
$env:ZAP_LAB_CONTAINER_ID = $labId
$env:ZAP_LAB_URL = 'http://target-api:8080'
node dist/zap/server.js
```

Sau khi dừng API, kiểm tra dấu vết GET và gỡ đúng fixture vừa tạo trong cùng cửa sổ.

```powershell
docker logs $labId
docker rm -f -v $labId
Remove-Item Env:ZAP_LAB_CONTAINER_ID, Env:ZAP_LAB_URL
docker ps -a --filter label=n52.zap.job
```

### Git Bash

```bash
docker pull ghcr.io/zaproxy/zaproxy:stable
npm run build
lab_id=$(docker run -d --rm --pull=never --network none --hostname localhost \
  --add-host target-api:127.0.0.1 --cap-drop ALL --security-opt no-new-privileges \
  --user node node:24.17.0-bookworm-slim node -e "$(cat tests/fixtures/zap-lab.cjs)") || exit 1
ZAP_LAB_CONTAINER_ID="$lab_id" ZAP_LAB_URL=http://target-api:8080 node dist/zap/server.js
# Sau khi dừng API
docker logs "$lab_id"
docker rm -f -v "$lab_id"
```

### Chọn một lab đã được phép

- Người vận hành cấu hình `ZAP_LAB_CONTAINER_ID` bằng ID đầy đủ 64 ký tự của container lab đang chạy và `ZAP_LAB_URL` bằng URL đã duyệt, mặc định `http://target-api:8080`. Không nhận ID, địa chỉ Docker hoặc tùy chọn điều phối từ caller. Thiếu ID, health vẫn kiểm tra được ZAP nhưng scan bị từ chối.
- Container lab phải sử dụng `--network none`, đúng một ánh xạ `--add-host <tên-lab>:127.0.0.1` và phục vụ HTTP trên loopback trong container. Dùng `--hostname localhost` như fixture để tránh lỗi phân giải tên máy từng gặp tại [Z1](ZAP-RESEARCH.md). Dành riêng lab cho mục tiêu đã duyệt. Khi tạo lại container, cập nhật ID và khởi động lại API.
- URL HTTP chính tắc, tối đa 512 ký tự. Host là một tên DNS đơn viết thường, bắt đầu bằng chữ, không dùng `localhost` hay IP. Chỉ cho phép ký tự chữ, số, `-`, `_` trong từng đoạn path. Không dùng credential, query, fragment hoặc mã hóa phần trăm. So khớp chính xác origin, port và path, chấp nhận có hoặc không có dấu `/` tại gốc. Để đổi path, ví dụ `/clean` của fixture, người vận hành phải đổi URL cấu hình và khởi động lại. Không cấu hình dữ liệu nhạy cảm trong đường dẫn.
- API không có xác thực. Chỉ sử dụng trên máy lab tin cậy. Không publish cổng ZAP, không dùng host networking hoặc gắn Docker socket vào container. Backend ở container khác không thể gọi địa chỉ loopback của máy chủ theo cấu hình này.

## Gọi từ Postman hoặc Backend

Dùng Postman Desktop, chọn **No Auth** và đặt thời hạn chờ đủ dài, ví dụ 200.000 ms. Chờ health hoàn tất trước khi gửi scan. Chỉ một lượt health hoặc scan được chạy tại một thời điểm. Trên PowerShell có thể dùng `curl.exe` cho GET hoặc `Invoke-RestMethod` cho POST.

### GET `/api/zap/health`

```bash
curl -sS http://127.0.0.1:3102/api/zap/health
```

Health kiểm tra daemon Linux cục bộ, image, digest và chạy `zap.sh -version` trong một container không mạng ngoài. Health không gửi GET tới đích và không chứng minh lab sẵn sàng.

```json
{
  "success": true, "engine": "zap", "api": true, "docker": true, "image": true,
  "reference": "ghcr.io/zaproxy/zaproxy:stable", "version": "2.17.1"
}
```

### POST `/api/zap/scan`

Trong Postman chọn **Body → raw → JSON**, đặt `Content-Type: application/json`. Gửi đúng một trường.

```json
{ "targetUrl": "http://target-api:8080" }
```

```bash
curl -sS http://127.0.0.1:3102/api/zap/scan \
  -H 'Content-Type: application/json' \
  -d '{"targetUrl":"http://target-api:8080"}'
```

```powershell
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3102/api/zap/scan' -ContentType 'application/json' -Body '{"targetUrl":"http://target-api:8080"}' | ConvertTo-Json -Depth 6
```

Kết quả quan sát với bản build và fixture mặc định ngày 27/12/2026, HTTP 200.

```json
{
  "success": true,
  "engine": "zap",
  "version": "2.17.1",
  "targetUrl": "http://target-api:8080",
  "status": "completed",
  "summary": { "high": 0, "medium": 0, "low": 1, "informational": 0 },
  "alerts": [
    {
      "pluginId": "10021",
      "alertRef": "10021",
      "name": "X-Content-Type-Options Header Missing",
      "risk": "low",
      "confidence": 2,
      "instances": 1
    }
  ]
}
```

`summary` đếm từng alert trong `site[].alerts[]` theo `riskcode`. `instances` là số lần xuất hiện của alert đó. `confidence` giữ mã số của ZAP. API chỉ xuất các trường đã chọn, không trả bản ghi HTTP, header, body, evidence, log hay báo cáo thô. `completed` xác nhận phiên xử lý thành công. Danh sách rỗng chỉ cho biết ZAP không phát hiện cảnh báo trên thông điệp đã quan sát.

## Luồng và bằng chứng bắt buộc

```mermaid
sequenceDiagram
    participant B as Backend hoặc Postman
    participant A as ZAP API cục bộ
    participant D as Docker Linux
    participant Z as ZAP Automation Framework
    participant L as Lab chỉ có loopback
    B->>A: POST /api/zap/scan
    A->>A: Kiểm tra body và URL đã duyệt
    A->>D: Xác minh daemon, digest, ID lab và mạng none
    D->>Z: Tạo container riêng trong namespace của lab
    A->>Z: Kế hoạch cố định qua stdin
    Z->>L: Một GET bằng requestor
    L-->>Z: HTTP 200
    Z->>Z: passiveScan-wait và kiểm tra thống kê
    Z-->>A: traditional-json sau khi hoàn tất
    A->>D: Xóa theo ID, xác minh không còn nhãn phiên
    A->>A: Kiểm tra JSON, đếm alert và chọn trường
    A-->>B: JSON thành công hoặc lỗi hữu hạn
```

- [API](../src/zap/app.ts) giới hạn JSON 2 KiB, chặn trường thừa, không nhận YAML. [Docker](../src/zap/docker.ts) dùng [network namespace của container](https://docs.docker.com/engine/network/) lab có mạng [none](https://docs.docker.com/engine/network/drivers/none/), kiểm tra chỉ có `lo` trong container ZAP. Giới hạn 2 CPU, RAM 1536 MiB và 256 PID. Hệ thống tệp gốc chỉ đọc, vùng tạm trong RAM có hạn mức. Không lưu log Docker của ZAP.
- [Kế hoạch và bộ đọc JSON](../src/zap/passive.ts) tạo kế hoạch AF bằng JSON tương thích YAML. [requestor](https://www.zaproxy.org/docs/desktop/addons/automation-framework/job-requestor/) yêu cầu HTTP 200. Sau [passiveScan-wait](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/automation/), hai [kiểm tra thống kê](https://www.zaproxy.org/docs/desktop/addons/automation-framework/test-stats/) buộc `stats.network.send.success == 1` và `stats.pscan.recordsToScan >= 1`. [Thống kê thứ hai](https://www.zaproxy.org/docs/internal-statistics/) là mức cao nhất của hàng đợi. Không dùng giá trị đó để đếm request hoặc alert.
- Chờ AF hoàn tất các job, kiểm tra mã thoát và dấu xác nhận các phép thử. Báo cáo [traditional-json](https://www.zaproxy.org/docs/desktop/addons/report-generation/templates/) tối đa 2 MiB. Quy định này gắn với phiên bản đã kiểm chứng. Nếu tag `stable` đổi digest, API từ chối chạy cho đến khi phiên bản mới được đối chiếu với định dạng log, thống kê và JSON.
- Hạn của AF là 90 giây, job chờ thụ động tối đa một phút, lệnh ZAP tối đa 120 giây. API đặt hạn 150 giây cho scan và 45 giây cho health. Khi hết hạn hoặc mất client, vẫn giữ chỗ để thu dọn với ngân sách riêng. `CLEANUP_FAILED` khóa các lượt sau. Kiểm tra `docker ps -a --filter label=n52.zap.job`, đối chiếu nhãn, ID và tài nguyên trước khi xử lý đúng phiên và khởi động lại. Nếu máy hoặc tiến trình Host dừng đột ngột, cần kiểm tra tài nguyên còn lại.

## Lỗi

Ví dụ khi lab không có listener.

```json
{ "success": false, "engine": "zap", "status": "failed", "error": "TARGET_UNREACHABLE" }
```

| HTTP | Mã | Cần kiểm tra |
|---|---|---|
| 400 | `INVALID_REQUEST`, `INVALID_URL` | Kiểu nội dung, kích thước, trường thừa hoặc URL sai định dạng |
| 403 | `TARGET_NOT_ALLOWED` | URL, mạng hoặc ánh xạ host khác cấu hình đã duyệt |
| 409 | `BUSY` | Chờ phiên đang chạy kết thúc |
| 502 | `TARGET_UNREACHABLE`, `TARGET_RESPONSE_INVALID` | Container đích, listener và phản hồi HTTP. Phản hồi khác 200 kể cả 302 bị từ chối |
| 502 | `CONTAINER_FAILED`, `SCAN_FAILED`, `REPORT_INVALID` | Tạo/khởi động, bằng chứng AF, tệp JSON thiếu, hỏng, quá lớn hoặc sai cấu trúc |
| 503 | `DOCKER_UNAVAILABLE`, `IMAGE_NOT_FOUND`, `IMAGE_MISMATCH` | Daemon cục bộ, tag chính thức và digest đã kiểm chứng |
| 503 | `LAB_NOT_CONFIGURED`, `CLEANUP_FAILED` | ID lab hoặc tài nguyên chưa dọn xong |
| 504 | `SCAN_TIMEOUT` | Hết thời gian xử lý |

## Kiểm thử lại

Chạy từ `engine/` với Node, Docker Linux và hai image cục bộ nói trên. Bộ Docker tự tạo và gỡ fixture riêng. Chạy tuần tự khi không có phiên ZAP khác.

```bash
npm run typecheck
npm run build
npm run test:suite -- zap-api
npm run test:suite -- zap-docker
```

| Bằng chứng ngày 27/12/2026 | Kết quả |
|---|---|
| Docker pull, khởi động và xem phiên bản | Tag đã mới nhất. ZAP 2.17.1, digest `sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c` |
| [TC-ZA-01–10](../tests/e2e/test-zap-api.ts) | 10/10. Kiểm tra HTTP, giới hạn đích, kế hoạch và dữ liệu. Mô phỏng lỗi Docker, image, tạo/chạy, báo cáo, cleanup và khóa phiên. Không tắt daemon hoặc xóa image để gây lỗi |
| [TC-ZD-01–06](../tests/e2e/test-zap-docker.ts) | 6/6 trên Docker thật. Health không chạm đích. So sánh JSON gốc với API và log nhận GET. Từ chối redirect, cổng đóng và thử timeout bằng cách rút ngắn hạn CLI trong test. Xác minh không còn container phiên. GET `/clean` đạt hai kiểm tra thống kê với 0 alert |
| Bản build ở cổng 3102 | Health và scan đều HTTP 200. Lab ghi đúng một GET ở gốc, một Low rule 10021. Sau khi gỡ lab còn 0 container ZAP. Tổng 12 container, 10 volume, 4 mạng như trước |

Chưa thao tác GUI Postman, chưa nối Backend hiện tại và chưa quét ứng dụng thật. Không có OpenAPI, đăng nhập, Active Scan, spider, tích hợp Newman hay Dashboard. Hướng dẫn này thay cho cách nhập HAR ở [thử nghiệm Z1](ZAP-RESEARCH.md) khi cần kiểm chứng trực tiếp một URL lab.
