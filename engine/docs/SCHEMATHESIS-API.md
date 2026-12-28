# Schemathesis Engine MVP · Kiểm tra schema phản hồi

Ngày 28/12/2026 · `feature/schemathesis-engine` · nền `a8bb74b`. [Server](../schemathesis/server.ts) độc lập tại `127.0.0.1:3103`. Mỗi lượt thực hiện một ca duy nhất trên `GET /status`. Cả HTTP server tổng hợp và Schemathesis chạy bên trong container tạm chỉ có loopback.

## Chạy thử

Từ thư mục `engine/`, dùng Node.js 24, Docker Linux cục bộ và các dependency theo lockfile ở gốc monorepo và Engine. Không cần cài Python trên máy hoặc khởi động Portal. [Image do Schemathesis phát hành](https://schemathesis.readthedocs.io/en/stable/guides/docker/) đã được kiểm tra với Docker 29.1.3, Linux/amd64.

```bash
docker pull ghcr.io/schemathesis/schemathesis:stable
docker image inspect ghcr.io/schemathesis/schemathesis:stable --format '{{json .RepoDigests}}'
docker run --rm --network none ghcr.io/schemathesis/schemathesis:stable --version
```

- Phiên bản quan sát được là `4.36.5`. RepoDigest là `ghcr.io/schemathesis/schemathesis@sha256:99257264f68626e01d55a07478fc8a58f4f6a4a09d1899c1ddc5a98fb3239ba4`.
- [Bộ điều phối Docker](../schemathesis/docker.ts) kiểm tra tag, sau đó chỉ dùng digest trên với `--pull=never`. Nếu tag đã đổi, cần xác minh lại phiên bản, giao diện kiểm tra và thử nghiệm trước khi thay digest. API không tự tải image.
- Để chạy lab, người vận hành chọn rõ [cấu hình fixture](../tests/fixtures/schemathesis-lab.json) qua `SCHEMATHESIS_LAB`. Hai UUID là định danh phiên bản đích tổng hợp dành riêng cho bài thử. `INPUT_VALIDATION` và `LOW` là mapping minh họa trong danh mục lab. Schemathesis không tự phân loại mức độ bảo mật. Không dùng các giá trị này cho đích hoặc dữ liệu Portal thật.
- Theo [AGENTS.md](../AGENTS.md), cung cấp riêng một khóa cục bộ bí mật gồm 64 ký tự hex thường qua `ENGINE_LOCAL_EXECUTION_TOKEN`. Dùng cùng giá trị trong Postman. Không ghi khóa vào mã nguồn, tệp dùng chung, lệnh gọi hoặc log.

### PowerShell

```powershell
npm.cmd run build -- -p tsconfig.schemathesis.json
$env:SCHEMATHESIS_LAB = Get-Content -Raw -Encoding utf8 -LiteralPath tests/fixtures/schemathesis-lab.json
$secret = Read-Host 'Khóa Bearer dùng riêng cho lab' -AsSecureString
$env:ENGINE_LOCAL_EXECUTION_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
try {
  node dist/schemathesis/engine/schemathesis/server.js
} finally {
  Remove-Item Env:ENGINE_LOCAL_EXECUTION_TOKEN, Env:SCHEMATHESIS_LAB
  $secret.Dispose()
}
```

### Git Bash

```bash
npm run build -- -p tsconfig.schemathesis.json
read -rs -p 'Khóa Bearer dùng riêng cho lab ' ENGINE_LOCAL_EXECUTION_TOKEN
export ENGINE_LOCAL_EXECUTION_TOKEN
SCHEMATHESIS_LAB="$(cat tests/fixtures/schemathesis-lab.json)" node dist/schemathesis/engine/schemathesis/server.js
unset ENGINE_LOCAL_EXECUTION_TOKEN
```

Dừng bằng Ctrl+C sau khi phiên đã xong. [Cấu hình build riêng](../tsconfig.schemathesis.json) biên dịch cả [adapter](../report-adapters/schemathesis.ts) và [schema chung](../../shared/report.ts). Không thay entrypoint hoặc đường dẫn build Newman và ZAP.

## Gọi từ Postman Desktop

Dùng địa chỉ cục bộ, chọn **Authorization → Bearer Token** và điền biến bí mật cục bộ. Chờ từng yêu cầu trả về trước khi gửi lượt tiếp theo. Chọn timeout client khoảng 90 giây để chờ cả cleanup.

1. Gửi `GET http://127.0.0.1:3103/api/schemathesis/health`, không kèm body. API kiểm tra Docker, tag, digest và gọi `--version` trong container cô lập. Khi thành công có `api: true`, `docker: true`, `version: "4.36.5"` cùng `image`, `digest`, `labConfigured`. Chỉ chạy Run khi `labConfigured` là true. Health không gọi đích.
2. Gửi `POST http://127.0.0.1:3103/api/schemathesis/run`. Chọn **Body → raw → JSON**, dùng `Content-Type: application/json` và đúng hai trường sau.

```json
{"targetId":"fixture-valid","openapiId":"status-v1"}
```

3. Để kiểm chứng lỗi schema, giữ nguyên URL và dùng mẫu thứ hai.

```json
{"targetId":"fixture-invalid","openapiId":"status-v1"}
```

| Fixture | Body thực trả từ GET | HTTP của đích | Kết quả `report.checks[0].result` |
|---|---|---:|---|
| `fixture-valid` | `{"ok":true}` | 200 | `PASS` |
| `fixture-invalid` | `{"ok":"true"}` | 200 | `FAIL` |

Cả hai lượt trên trả HTTP 200 của API, `success: true` và `status: "completed"` khi có đủ bằng chứng và đã dọn container. Đọc kết quả kiểm tra ở `report.checks`. Dưới đây là check của fixture thứ hai trong lượt nghiệm thu.

```json
{
  "rule_id": "response_schema_conformance",
  "method": "GET",
  "endpoint": "/status",
  "category": "INPUT_VALIDATION",
  "severity": "LOW",
  "result": "FAIL",
  "status_code": 200
}
```

`report` là object theo `ReportInput`. `target_version_id` lấy từ cấu hình máy chủ. `run.engine` là `SCHEMATHESIS`, `engine_version` được đọc trong container, `source_run_id` dùng tiền tố `schemathesis:` và UUID do Host cấp cho phiên. `started_at` và `finished_at` do Host ghi khi bắt đầu tạo container và kết thúc thu dọn. Thất bại schema chỉ khẳng định phản hồi không phù hợp với OpenAPI. Không tự kết luận có lỗ hổng.

## Luồng bằng chứng và giới hạn

```mermaid
sequenceDiagram
    participant P as Postman
    participant H as API loopback
    participant D as Docker Linux
    participant S as Schemathesis
    participant F as HTTP fixture
    P->>H: POST hai ID cố định
    H->>H: Kiểm tra quyền và danh mục lab
    H->>D: Tạo container network none theo digest
    D->>S: Nạp OpenAPI status-v1 cố định
    S->>F: Một GET /status qua loopback
    F-->>S: HTTP 200 và JSON
    S->>S: response_schema_conformance
    S-->>H: ID phiên, biên nhận và kết quả check
    H->>D: Gỡ container và kiểm tra nhãn phiên
    H->>H: Đối chiếu bằng chứng và ReportInput
    H-->>P: Report hoặc mã lỗi
```

- [Mã thử cố định](../schemathesis/probe.ts) dùng [Python API của Schemathesis](https://schemathesis.readthedocs.io/en/stable/reference/python/) ngay trong image. OpenAPI 3.0.3 chỉ khai báo `fixtureStatus`, yêu cầu `ok` là boolean. Kiểm tra duy nhất là [response_schema_conformance](https://schemathesis.readthedocs.io/en/stable/reference/checks/). Không dò URL, không phát sinh ca ngẫu nhiên, không theo redirect, không tải spec hoặc tham chiếu bên ngoài.
- Đối chiếu GET phía nhận, mã HTTP, body fixture và đúng một lần chạy check. Chỉ một `JsonSchemaError` được Schemathesis báo trong `FailureGroup` mới trở thành FAIL. Bỏ qua check, sai phiên, sai operation, sai phiên bản, thiếu bằng chứng hay lỗi công cụ đều không có report. Receiver và checker ở cùng container. Đây là kiểm chứng fixture tổng hợp, chưa có bên chứng thực độc lập ngoài container.
- Một phiên tại một thời điểm. Hạn HTTP tới fixture 3 giây, tiến trình thử 30 giây, Docker start 35 giây, API 45 giây và ngân sách cleanup riêng. Chạy user `schemathesis`, một CPU, RAM 512 MiB, 64 PID, root filesystem chỉ đọc, tmpfs 32 MiB. Không mount thư mục Host, không cấp socket Docker, không publish port.
- API không nhận URL, tệp, nội dung spec, lệnh, method, path, số ca, timeout hoặc metadata tùy ý. Không gọi ứng dụng thực, không mở mạng ngoài, không lưu DB hoặc chuyển dữ liệu sang Portal, Kiwi hay KPI.

| HTTP | Mã lỗi |
|---|---|
| 400 | `INVALID_REQUEST` với ID chưa duyệt, tham số thừa, JSON lỗi hoặc vượt 1 KiB |
| 401 / 403 | `UNAUTHORIZED` hoặc `LOCAL_ONLY` |
| 409 | `BUSY` trong khi đang xử lý hoặc cleanup |
| 502 | `TOOL_ERROR` hoặc `INVALID_EVIDENCE` |
| 503 | `API_DISABLED`, `LAB_NOT_CONFIGURED`, `DOCKER_UNAVAILABLE`, `IMAGE_NOT_FOUND`, `IMAGE_MISMATCH` hoặc `CLEANUP_FAILED` |
| 504 | `TIMEOUT` |

Nếu cleanup thất bại, API khóa phiên tiếp theo. Kiểm tra bằng `docker ps -a --filter label=n52.schemathesis.job`. Đối chiếu ID và nhãn trước khi xử lý đúng tài nguyên sót và khởi động lại. Cần kiểm tra tương tự khi Host bị dừng đột ngột.

## Kiểm thử đã chạy ngày 28/12/2026

```bash
npm run typecheck
npm run build
npm run build -- -p tsconfig.schemathesis.json
npm run test:suite -- schemathesis-api
npm run test:suite -- schemathesis-docker
npm run test:suite -- report-contract
```

- [TC-SM-01–08](../tests/e2e/test-schemathesis-api.ts) đạt 8/8 với API thật trên loopback và Docker mô phỏng. Bao gồm từ chối đầu vào, thiếu quyền, sai mapping, lỗi Docker, lỗi công cụ, sai biên nhận, cleanup thất bại và giữ chỗ.
- [TC-SD-01–04](../tests/e2e/test-schemathesis-docker.ts) đạt 4/4 trên Docker thật. Kiểm tra phiên bản, hai kết quả đối chứng, xác minh đúng GET, đối chiếu ID và báo cáo, timeout với hạn CLI thử nghiệm 1.500 ms trên container đang chạy, HTTP 504 không có report và cleanup.
- [Report Contract](../tests/e2e/test-report-contract.ts) đạt 14/14. Typecheck và cả hai lệnh build đạt. Bản build chạy trên cổng 3103 đã được gọi bằng HTTP client cho health, ID sai, PASS và FAIL. Không cộng lại các lượt đó vào số ca tự động. Chưa thao tác giao diện Postman.
