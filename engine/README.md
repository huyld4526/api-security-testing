# API Security Testing Engine

VNPT N5.2 · Cặp 2 · Automated Testing Engine

**[Schemathesis Engine MVP](docs/SCHEMATHESIS-API.md)** chạy riêng trên loopback cổng 3103. Một lượt dùng một GET trên fixture cô lập. Từ `engine/`, dùng `npm run build -- -p tsconfig.schemathesis.json` và chọn riêng `npm run test:suite -- schemathesis-api` hoặc `npm run test:suite -- schemathesis-docker`. Xem hướng dẫn cấu hình lab, Postman và cách phân biệt FAIL với lỗi thực thi trong tài liệu.

**[Report Contract · Cặp 2](docs/REPORT-CONTRACT.md)** mô tả adapter Newman/ZAP và JSON mẫu. Chạy `npm run test:suite -- report-contract` từ `engine/` với dependency của workspace gốc và Engine. Bộ này chạy riêng, không kích hoạt scan.

**[ZAP Passive Scan API](docs/ZAP-API.md)** chạy riêng bằng `node dist/zap/server.js` sau khi build và chọn lab. Hai bộ `npm run test:suite -- zap-api` và `npm run test:suite -- zap-docker` kiểm tra hợp đồng HTTP và Docker, chỉ chạy khi chọn tường minh. Các hướng dẫn Newman bên dưới vẫn dùng server cũ.

Engine nhận Collection và Environment qua REST trên IPv4 loopback. **V2** chạy Newman nhiều bước tới Backend HTTP/HTTPS qua TCP trong namespace Docker được duyệt. **V1** giữ nguyên GET tĩnh dưới `/api` trên mock. Mặc định cả hai đường thực thi đều đóng.

## Demo Postman với Target Ingress

Chạy bằng tài khoản thường trong Git Bash với Node.js 24, Docker Desktop Linux, Compose v2, OpenSSL và cổng 3001 trống. Trên bản clone mới, cài từ lockfile bằng `npm ci --ignore-scripts --no-audit --no-fund`. Nếu đã cài từ trước, cần cập nhật dependencies để có Acorn. Không chạy song song với hồi quy hoặc với demo cũ.

Tạo khóa ngẫu nhiên riêng 32 byte, biểu diễn thành 64 ký tự hex thường. Lưu giá trị cục bộ trong biến Postman `engineV2Token` và nhập cùng giá trị khi terminal yêu cầu. Không đưa token vào lệnh, JSON, Git hoặc Environment chia sẻ.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build && npm run docker:build
```

Sau khi các lệnh trên thành công, chạy khối này trong cùng cửa sổ.

```bash
read -r -s -p "Engine v2 token " ENGINE_V2_EXECUTION_TOKEN
printf '\n'
export ENGINE_V2_EXECUTION_TOKEN
npm run demo:v2 -- --ingress
unset ENGINE_V2_EXECUTION_TOKEN
```

1. Chờ `V2_DEMO_READY`. Import [Newman-Ingress.postman_collection.json](docs/Newman-Ingress.postman_collection.json) vào Postman Desktop. Chọn Environment chứa khóa và đặt timeout trên 150 giây.
2. Gửi lần lượt **Catalog over HTTP** rồi **Catalog over HTTPS**. Cả hai dùng `POST http://127.0.0.1:3001/api/v2/executions` với Bearer kế thừa và Content-Type JSON. Giữ nguyên body raw để bảo toàn template của [Collection Catalog](tests/collections/catalog.postman_collection.json). Không chạy trực tiếp các request bên trong.
3. Kỳ vọng từng phiên có HTTP 200, `result.status = COMPLETED`, `evidenceStatus = MATCH`, `result.summary.scope.allowed = 4` và `result.summary.assertions.passed = 5`. Kịch bản đọc ID, cập nhật một bản ghi tạm, kiểm tra trạng thái qua đường dẫn phụ rồi xóa bản ghi. Khi bị ngắt, đừng tự gửi lại.
4. Nhấn Enter và chờ `V2_DEMO_STOPPED` để dọn cả hai cặp container. Nếu lỗi, đối chiếu [mã lỗi](docs/API-CONTRACT.md#execution-api-v2) và kiểm tra tài nguyên theo hướng dẫn cuối trang.

Demo dùng kịch bản và quyền tổng hợp riêng. Tất cả 49 request và 58 lời gọi `pm.test` của crAPI đều nằm ngoài demo. Xem [giới hạn tương thích](docs/POSTMAN-FEATURE-MATRIX.md#collection-qua-target-ingress) và [điều kiện cấp quyền](docs/TARGET-CONTRACT.md#target-ingress).

## Chạy thử G12 bằng Postman Desktop

Cần Node.js 24, Git Bash, Docker Desktop chạy Linux containers cục bộ, Docker Compose v2 trở lên và OpenSSL trên PATH hoặc vị trí mặc định của Git for Windows. Dùng tài khoản thường, tại thư mục `api-security-testing-engine`. Dành riêng cổng 3001. Dùng trình quản lý mật khẩu tạo một giá trị ngẫu nhiên 32 byte ở dạng **64 ký tự hex thường**. Tạo biến `engineV2Token` trong Environment riêng của Postman, chỉ lưu giá trị cục bộ. Không chia sẻ, export hoặc lưu vào Git.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm ci --ignore-scripts --no-audit --no-fund &&
npm run typecheck && npm run build && npm run docker:build
```

Khi đã có dependencies và image đúng phiên bản, chỉ cần khởi động demo bằng lệnh dưới. Nhập cùng giá trị đã lưu trong Postman khi Git Bash yêu cầu. Ký tự nhập sẽ được ẩn.

```bash
read -r -s -p "Engine v2 token " ENGINE_V2_EXECUTION_TOKEN
printf '\n'
export ENGINE_V2_EXECUTION_TOKEN
npm run demo:v2
unset ENGINE_V2_EXECUTION_TOKEN
```

1. Chờ `V2_DEMO_READY`. Demo tạo hai Backend thật, một HTTP và một HTTPS, bên trong hai container tạm không có mạng bên ngoài. Mẫu và quyền cố định chỉ áp dụng cho hai container đó. Không khởi động crAPI.
2. Import [Newman-Engine-v2.postman_collection.json](docs/Newman-Engine-v2.postman_collection.json). Chọn Environment chứa `engineV2Token` và đặt thời gian chờ Postman trên 150 giây. Giữ nguyên JSON raw. Dấu ngoặc của biến bên trong Collection đã được mã hóa Unicode để Postman không thay trước khi gửi.
3. Chạy lần lượt hai request `POST http://127.0.0.1:3001/api/v2/executions`. Không bấm Send lần nữa khi chưa có kết quả. Mỗi lần thành công cần thấy `evidenceStatus = MATCH`, `result.status = COMPLETED`, 5 lượt được phép, 4 assertion đạt và 1 assertion trượt có chủ đích tại PATCH. DELETE trả 403 từ Backend được phép.
4. Nhấn Enter trong terminal sau khi hoàn tất, chờ `V2_DEMO_STOPPED`. Demo tự dừng sau 55 phút. Không chạy đồng thời với bộ hồi quy. Nếu terminal tắt bất thường, kiểm tra tài nguyên theo hướng dẫn cleanup bên dưới.

Để dùng Backend khác, xem [điều kiện Target và nguồn cấp quyền](docs/TARGET-CONTRACT.md#g12--target-tcp-đã-duyệt) và [REST v2 cho Cặp 1](docs/API-CONTRACT.md#execution-api-v2). Không sửa mã nguồn, tạo vé Local Lab hoặc đưa hồ sơ cấp quyền vào repository. Demo chỉ dùng fixture cố định. Khi vận hành với nguồn riêng, dùng `npm start` và khai báo biến môi trường ở Host.

- [Hợp đồng HTTP, mẫu JSON, mã lỗi và hướng dẫn cho Cặp 1](docs/API-CONTRACT.md)
- [Hợp đồng Target, nguồn phê duyệt và kiểm soát TCP](docs/TARGET-CONTRACT.md)
- [Kịch bản Postman nhiều bước trên Docker mock G11](docs/POSTMAN-FEATURE-MATRIX.md)
- [Bằng chứng nghiệm thu và checklist 19 chức năng](docs/PROGRESS.md)
- [Lộ trình và đánh giá khoảng cách với crAPI](docs/ROADMAP.md)

## Kiến trúc

```mermaid
flowchart LR
  P[Postman hoặc Portal Backend] -->|REST v2| H[Host và nguồn phê duyệt]
  H -->|Từng lượt đã duyệt| N[Newman và Adapter]
  N -->|Unix socket| G[Gateway]
  G <-->|VERIFY và DECISION| H
  G -->|Unix socket sau ALLOW| C[Connector riêng]
  C -->|HTTP hoặc HTTPS qua TCP| B[Backend cô lập]
  B -. Biên nhận độc lập .-> H
  H --> S[Normalizer, Sanitizer và cleanup]
  S --> P
```

Đường dưới đây mô tả API v1.

```mermaid
flowchart TD
  P[Backend Portal mock] -->|POST /api/executions| R[Routes · khóa, loopback, giới hạn body]
  R --> C[Controller]
  C --> S[Service · input, UUID, một phiên]
  S --> V[runNewman · validation và preflight]
  V -->|Kế hoạch tĩnh| N
  subgraph Docker Linux · network none
    N[Runner Newman] -->|socket edge| G[Scope Gateway]
    G -->|socket backend| B[Backend mock]
  end
  N --> H[Host đối chiếu Runtime Enforcement]
  G --> H
  B --> H
  H --> D[Hạ phiên và volume]
  D --> M[Normalizer]
  M --> A[Sanitizer]
  A -->|Báo cáo đã lọc| C
  C -->|result hoặc error| P
```

Gateway kiểm tra kế hoạch, thứ tự và mã dùng một lần trước khi chuyển tiếp. Runner không có socket Backend. Docker chạy ba container tách biệt, không publish cổng và không có mạng IP ngoài. Host kiểm tra cấu hình thực, đối chiếu quan sát Newman, quyết định Gateway và dấu vết method, path, query tại mock. Không có chế độ dự phòng chạy trên host.

| Đường dẫn | Nhiệm vụ |
|---|---|
|`src/server.ts`, `src/app.ts`|Khởi động HTTP trên loopback và gắn route|
|`src/routes/`, `src/controllers/`, `src/services/`|Kiểm tra quyền, ánh xạ HTTP, điều phối phiên. V2 đọc bản duyệt qua `tcp-approval.ts`, lập kế hoạch và kiểm tra quyền theo từng lượt trong `runtime-session.ts`|
|`src/config/`, `src/validators/`, `src/utils/`|Scope, schema, ngân sách dữ liệu, biến, preflight|
|`src/runners/`, `src/gateways/`, `src/isolation/`|Runner, Gateway, điều phối Docker, xác minh mạng, fixture script cố định bên trong container|
|`src/types/`, `src/normalizers/`, `src/sanitizers/`|Kiểu dữ liệu, đối chiếu bằng chứng, quy tắc cho phép xuất báo cáo|
|`tests/unit/`|Kiểm tra scope, input, dữ liệu Postman, biến và collection|
|`tests/integration/`|Preflight, Gateway, API và các bộ có cả phần cục bộ lẫn Docker|
|`tests/e2e/`|REST v2 qua HTTP và HTTPS tới Backend Docker, Portal mock qua HTTP và các bộ ngoại tuyến về nguồn phê duyệt, Target, Policy, đầu vào, lập plan và đăng ký phiên|
|`tests/fixtures/`|Dữ liệu tổng hợp, nguồn phê duyệt giả, khởi động Engine kiểm thử và kiểm tra tài nguyên|
|`tests/collections/`, `tests/environments/`|Collection mock và Environment mẫu. Bản crAPI cá nhân nằm ngoài bộ dữ liệu chia sẻ|
|`tests/run.ts`, `tsconfig.tests.json`|Danh sách bộ được chạy, thống kê và typecheck riêng cho test|
|`docs/`|Hợp đồng API, tiến độ và lộ trình|
|`Dockerfile`, `compose.yaml`, `compose.tcp.yaml`, `.dockerignore`|Image theo lockfile, ràng buộc tài nguyên và danh sách file được phép đưa vào build|

Hai script thử nghiệm cũ trong `src/scripts/` nếu còn trên máy cá nhân nằm ngoài build, typecheck nghiệp vụ và danh sách npm. Không dùng glob để chạy mọi script. TypeScript giữ entrypoint `dist/server.js` và các worker trong `dist/isolation/`. Build không xóa file cũ có sẵn trong dist.

## Môi trường và cài đặt

Đã thử với Node.js 24.17.0, npm 11.13.0, Docker Engine Linux 29.1.3 và Docker Compose 5.0.1. Dùng Docker Desktop chế độ Linux hoặc daemon Linux cục bộ qua npipe hay Unix socket. Không dùng Docker host từ xa. Các lệnh dưới đây chạy bằng Git Bash từ thư mục chứa package.json.

```bash
node -v
npm -v
docker version --format '{{.Server.Os}}'
docker compose version
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck && npm run build
npm run docker:build
```

Dùng `npm ci` khi cài từ lockfile trên bản clone mới. Lệnh này thay thư mục dependency hiện có. Bước cài và build có thể cần registry hoặc cache được phép. Các bài kiểm thử chỉ dùng dữ liệu nội bộ và mock cục bộ. Image `vnpt-engine-stage5:local` được tái sử dụng. Không tự chạy `docker compose up`. Mỗi phiên tạo project riêng với `--no-build --pull never`.

Nếu host có HTTP_PROXY, HTTPS_PROXY hoặc ALL_PROXY, Runner từ chối chạy. Dùng môi trường kiểm thử cục bộ phù hợp với chính sách của đơn vị. Không chuyển tiếp cổng Engine hoặc đặt reverse proxy trước listener này.

## Khởi động và gọi API

Không đặt khóa vào Git, tham số dòng lệnh, URL, console hoặc frontend. Dùng khóa ngẫu nhiên mới cho phiên local. Tắt shell tracing trước khi nạp khóa.

```bash
set +x
export ENGINE_LOCAL_EXECUTION_TOKEN="$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
export PORT=3001
node dist/server.js &
```

Sau khi thấy `Engine listening on loopback`, dùng cùng cửa sổ Git Bash để gọi API. Dùng `fg` rồi Ctrl+C khi đã hoàn tất các phiên và `unset ENGINE_LOCAL_EXECUTION_TOKEN` khi kết thúc. Có thể thay lệnh chạy nền bằng `npm start` ở foreground nếu backend mock lấy cùng khóa từ kho bí mật cục bộ.

```bash
curl --noproxy '*' -fsS http://127.0.0.1:3001/api/health
```

### JavaScript chạy trên backend

Chạy nguyên khối trong Git Bash sau khi khởi động. Ví dụ đọc hai file mẫu, gửi một POST, không theo redirect và chỉ in trạng thái với số đếm. Endpoint trong collection là địa chỉ logic của mock và được Engine xử lý.

```bash
node --input-type=module <<'NODE'
import { readFileSync } from "node:fs";
const read = path => JSON.parse(readFileSync(path, "utf8"));
const token = process.env.ENGINE_LOCAL_EXECUTION_TOKEN;
if (!token) throw new Error("Chưa nạp khóa local");
const response = await fetch("http://127.0.0.1:3001/api/executions", {
  method: "POST",
  redirect: "error",
  signal: AbortSignal.timeout(190000),
  headers: {
    Authorization: "Bearer " + token,
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    engine: "NEWMAN",
    collection: read("tests/collections/mock.postman_collection.json"),
    environment: read("tests/environments/crAPI.postman_environment.example.json")
  })
});
const { result, error } = await response.json();
if (!response.ok || !result) {
  console.error(response.status, error?.code ?? "INVALID_RESPONSE");
  process.exitCode = 1;
} else {
  console.log(response.status, result.status, result.summary.requests?.total,
    result.summary.assertions?.status);
}
NODE
```

Mẫu này dự kiến in `200 COMPLETED 2 NO_TESTS`. Hai request có mã Backend 200 và 403, đều được Gateway cho phép. HTTP 200 của Engine cũng có thể chứa FAILED hoặc INCOMPLETE.

### Postman Desktop

Dùng workspace cục bộ không đồng bộ khóa. Nạp cùng một khóa từ kho bí mật vào Engine và trường Bearer Token của Postman theo [hướng dẫn Postman và mẫu request đơn](docs/API-CONTRACT.md#postman-desktop). Gửi POST đến Engine, không chạy trực tiếp collection đích. Ví dụ phản hồi đầy đủ ở [Response schema](docs/API-CONTRACT.md#response-schema).

Trong Body → raw → JSON có thể dùng mẫu sau. Engine nhận cả collection và environment trong một body.

```json
{
  "engine": "NEWMAN",
  "collection": {
    "info": { "name": "Mock" },
    "item": [
      { "name": "A", "request": { "method": "GET", "url": "http://127.0.0.1:30080/api/forbidden" } }
    ]
  },
  "environment": { "values": [] }
}
```

HTTP 200 trả một object `result`. Với request trên, phần `result.requests[0]` có dạng sau. Thời gian là số minh họa.

```json
{
  "index": 0, "method": "GET", "status": "COMPLETED",
  "response": { "statusCode": 403, "timeMs": 12 },
  "scope": { "decision": "ALLOWED", "backendStatusCode": 403 },
  "assertions": []
}
```

Phân biệt HTTP 403 của Backend ở trên với HTTP 403 `PREFLIGHT_BLOCKED` của Engine khi từ chối phạm vi. Lỗi API có dạng `{"error":{"code":"UNAUTHORIZED","executionId":null}}`. Xem [toàn bộ bảng mã HTTP và mã lỗi](docs/API-CONTRACT.md#error-schema).

## Kiểm thử

Không cần mở server hoặc cấp khóa cho npm test. E2E tự khởi động bản build ở cổng động và tự cấp khóa. Không chạy song song các bộ Docker vì test đối chiếu tài nguyên trước và sau từng phiên.

| Lệnh | Phạm vi |
|---|---|
|`npm test`|321 ca cục bộ gồm mốc 273, 7 Runtime Contract, 7 Local Lab, 15 ca Postman G11 và 19 ca v2. Dùng loopback, không cần Docker|
|`npm run test:suite -- target-v2`|11 ca TC-VA về quyền, DNS và REST cùng 8 ca TC-CP về tương thích, biến và bảo vệ bí mật|
|`npm run test:suite -- execution-v2`|10 ca TC-TC và 5 ca TC-IN cho Backend HTTP/HTTPS trực tiếp hoặc qua Ingress. Cần Docker Build, OpenSSL và chạy tuần tự|
|`npm run test:suite -- approval-source`|Chỉ chạy TC-TS-01–06 trong bộ nhớ, không cần HTTP, Docker hoặc khóa|
|`npm run test:suite -- target-validator`|Chỉ chạy TC-TV-01–07 ngoại tuyến với Target giả, không phân giải DNS hoặc kết nối Target|
|`npm run test:suite -- scope-policy-validator`|Chỉ chạy TC-SP-01–11 với nguồn, quyền chủ thể và đồng hồ giả trong bộ nhớ|
|`npm run test:suite -- input-integration`|Chỉ chạy TC-II-01–12 với Collection, Environment và Policy tổng hợp, không gửi request|
|`npm run test:suite -- execution-plan`|Chỉ chạy TC-EP-01–13, gồm ràng buộc Policy, thứ tự, giới hạn, tính bất biến, nguồn gốc và dữ liệu nhạy cảm giả|
|`npm run test:suite -- gateway-runtime`|TC-GR-01–10 kiểm tra đăng ký, ràng buộc phiên, quyền hiện hành, deadline, nonce và chống phát lại bằng bộ nhớ. Không cần Docker|
|`npm run test:suite -- docker-channel`|Docker Linux cục bộ, kiểm tra mạng rồi chạy 7 nhóm TC-CC trên tiến trình thử nghiệm riêng trong Gateway mock|
|`npm run test:suite -- runtime-contract`|7 kiểm tra RC-01–07 ngoại tuyến về hợp đồng v2, khóa và ràng buộc phiên. Không cần Docker|
|`npm run test:suite -- runtime-lifecycle`|Docker Linux cục bộ, kiểm tra mạng rồi chạy RL-01–06 về tiến trình, socket và dừng phiên v2|
|`npm run test:suite -- runtime-channel`|Docker Linux cục bộ, kiểm tra mạng rồi chạy HC-01–11 về kênh Host, xác minh quyền và kết thúc phiên sau READY, hạn mức và phát lại giữa hai project|
|`npm run test:suite -- runtime-request`|14 nhóm RQ kiểm tra HTTP đầu vào và đối chiếu bằng chứng độc lập trên Docker mock, gồm chặn method, Host, path và query trước VERIFY|
|`npm run test:suite -- runtime-forwarding`|23 nhóm RF trên Docker mock kiểm tra quyền từng lượt, chuyển tiếp, hủy và đối chiếu bằng chứng|
|`npm run test:suite -- gateway-integration`|RC, kiểm tra mạng, RL, HC, RQ và RF. Đối chiếu [TC-GR-11–24](docs/TARGET-CONTRACT.md#18-nghiệm-thu-gateway) theo từng ID vừa chạy|
|`npm run test:suite -- gateway-acceptance`|TC-GR-25–26 với biên nhận bị đổi và sự cố tiến trình|
|`npm run test:suite -- target-connector`|TC-CT-01–04, Connector chỉ trong Gateway mock, cần Docker|
|`npm run test:suite -- receiver-evidence`|TC-IE-01–02, kiểm tra mất bản ghi và Receiver restart trên Docker|
|`npm run test:suite -- newman-v2`|Docker mock, TC-NV-01–10 kiểm tra relay v1, [adapter Newman v2](docs/TARGET-CONTRACT.md#21-adapter-newman-v2-trên-docker-mock), assertion cố định, thu hồi quyền, deadline, redirect và bằng chứng phía nhận|
|`npm run test:suite -- postman-scenario`|TC-NS-01–15 ngoại tuyến gồm biến, quyền, query, payload, quy tắc, bằng chứng và đầu ra|
|`npm run test:suite -- newman-scenario`|TC-ND-01–09 trên Docker mock sau kiểm tra mạng. Cần build image trước|
|`npm run test:unit`|5 bộ unit|
|`npm run test:integration`|7 bộ tích hợp ở chế độ cục bộ, gồm preflight|
|`npm run test:suite -- input`|Một bộ theo tên, thay input bằng tên ở bảng dưới|
|`npm run test:suite -- execution-api --docker`|Kiểm tra mạng rồi chạy bộ chỉ định với Docker|
|`npm run test:network`|Chỉ kiểm chứng mạng, Gateway dừng và bộ đếm mock|
|`npm run test:docker`|Kiểm tra mạng, fixture cố định, 4 bộ hỗn hợp có Docker, docker-channel, runtime-lifecycle, runtime-channel, runtime-request, runtime-forwarding, gateway-acceptance, target-connector, receiver-evidence, newman-v2, lab-transport, newman-scenario và execution-v2|
|`npm run test:regression`|Hồi quy GĐ 0–8, gồm Docker, không đếm trùng phần cục bộ|
|`npm run test:e2e`|Build, kiểm chứng mạng rồi chạy riêng luồng Portal mock|
|`npm run test:all`|Build, hồi quy, E2E Portal, các bộ G10–G12 gồm cả hai bộ v2. Dùng fixture tổng hợp. Chạy `lab-owner` riêng bằng tài khoản Windows thường|
|`npm run test:crapi`|Chỉ kiểm tra tĩnh input, bảo toàn JSON và preflight của crAPI cục bộ|
|`npm run test:all -- --crapi`|Toàn bộ quy trình, chỉ đổi fixture ở ba bài tĩnh kể trên|

| Tên cho `test:suite` | Chế độ |
|---|---|
|scope, collection-cases, input, variable-resolver, postman-validation|Unit|
|approval-source, target-validator, scope-policy-validator, input-integration, execution-plan, gateway-runtime|Ngoại tuyến, chỉ dùng dữ liệu tổng hợp|
|docker-channel, runtime-lifecycle, runtime-channel, runtime-request, runtime-forwarding, gateway-integration, gateway-acceptance, target-connector, receiver-evidence, newman-v2, lab-transport, newman-scenario, execution-v2|Chỉ Docker, không thêm `--docker`. Cần `npm run docker:build` trước khi chạy|
|runtime-contract, local-lab, postman-scenario|Ngoại tuyến, fixture tổng hợp trong bộ nhớ, không tạo tiến trình Docker|
|collection, scope-gateway, newman-gateway, target-v2|Tích hợp cục bộ|
|runtime-enforcement, newman-normalizer, result-sanitizer, execution-api|Cục bộ hoặc thêm `--docker`|

Mặc định ba bài tĩnh dùng fixture tổng hợp mô phỏng số lượng 49 request, 97 event và 58 lời gọi pm.test. Kết quả này không chứng minh nội dung crAPI thật. Khi có quyền sử dụng bản cục bộ, đặt bản normalized tại `tests/collections/crAPI.normalized.json` rồi chọn `--crapi`. Thiếu file khi đã chọn sẽ báo lỗi. Chỉ đọc Environment mẫu, không dùng Environment cá nhân và không chạy script từ collection.

[Target Validator](src/validators/target.validator.ts) kiểm tra Target và tham chiếu với [nguồn phê duyệt](src/types/approval-source.types.ts). [Scope Policy Validator](src/validators/scope-policy.validator.ts) kiểm tra thêm quyền chủ thể, bản duyệt, thời gian, hạn mức và từng cặp method, path trên cùng Target. Mỗi lần đánh giá đọc lại nguồn. Chỉ các bài kiểm thử cung cấp [nguồn giả](tests/fixtures/mock-approval-source.ts) và bằng chứng quyền giả. Cả hai kết quả `valid: true` đều chỉ có ý nghĩa ngoại tuyến. Execution API giữ nguyên. Xem [đầu vào, ví dụ và mã lỗi](docs/TARGET-CONTRACT.md).

[Input Integration](src/validators/input-integration.validator.ts) kiểm tra Collection, Environment và ScopeReference với Policy do Engine cung cấp riêng. Dành `url` cho origin của Policy. Không gán `url_mail` khi chỉ có một Target. Cấm khai báo lại hai biến này trong dữ liệu Postman của GĐ 10.5. Sau khi thay biến tĩnh, mọi request phải cùng origin và khớp chính xác từng cặp method, path. Lớp này chỉ trả quyết định cho cả lô. [Mẫu ngoại tuyến](docs/TARGET-CONTRACT.md#8-input-integration) dùng hợp đồng riêng. Các ví dụ gọi HTTP mock ở trên vẫn theo GĐ 8–9.

[Execution Plan](src/services/execution-plan.ts) dùng chung bước xác thực GĐ 10.5 để giữ bản sao Policy và thứ tự tuyến đã xét, kể cả request lặp. [Hợp đồng GĐ 10.6](docs/TARGET-CONTRACT.md#9-execution-plan) chỉ cho URL không có query. Plan không chứa header, body hay biến Postman. Chỉ dùng trong bộ nhớ. Không gửi plan tới API hoặc dùng để chạy Newman.

[Ràng buộc phiên GĐ 10.7.1](docs/TARGET-CONTRACT.md#10-runtime-policy-contract--session-binding) chỉ nhận plan gốc của lô không có header nghiệp vụ hoặc body. Host đối chiếu Policy độc lập và mô phỏng đăng ký một lần bằng HMAC.

[Runtime Authorization GĐ 10.7.2](docs/TARGET-CONTRACT.md#11-runtime-authorization) kích hoạt phiên đã đăng ký, kiểm tra lại bản duyệt và quyền chủ thể khi xác minh từng request. Chỉ chấp nhận quyết định đúng phiên, đúng tuyến, còn thời gian và chưa dùng. GĐ 10.7.2 chỉ chạy trong cùng tiến trình.

[Docker Control Channel GĐ 10.7.3](docs/TARGET-CONTRACT.md#12-docker-control-channel-poc) thử ba lượt VERIFY và DECISION từ chối qua stdin/stdout của `docker exec -i`. Host gọi Docker CLI trực tiếp bằng Node, dùng được từ Git Bash với Docker Desktop ở chế độ Linux containers. Tiến trình PoC chạy độc lập với `gateway.js`. Chưa nối vào `runNewman` hay cấp quyền HTTP. Chỉ chạy trên host, daemon và image cục bộ được tin cậy. Không bật ghi lại stdin/stdout của phiên.

[Runtime Contract & Key Binding GĐ 10.7.4.1](docs/TARGET-CONTRACT.md#13-runtime-contract--key-binding-v2) chuẩn bị phương án B. Host dùng khóa riêng để ràng buộc Policy với challenge của HELLO. Từ đó hai đầu mô phỏng tính khóa kênh bằng seed riêng và BOOTSTRAP. Phiên mô phỏng trong bộ nhớ dừng ở đăng ký. Các luồng HTTP và API hiện tại giữ nguyên.

[Gateway Runtime Process & Lifecycle GĐ 10.7.4.2](docs/TARGET-CONTRACT.md#14-gateway-runtime-process--lifecycle) dùng chế độ nội bộ `runtime-mock` trong bộ kiểm thử. Supervisor tạo manifest rỗng để Compose kiểm tra sức khỏe. Tiến trình Docker Exec duy nhất giữ socket Unix và gửi HELLO v2. Trước READY, mọi kết nối từ Runner đều bị đóng ngay.

[Host Control Channel Integration GĐ 10.7.4.3](docs/TARGET-CONTRACT.md#15-host-control-channel-integration) kiểm tra phiên Docker thật với dữ liệu tổng hợp. Host xác minh tiến trình, gửi BOOTSTRAP, seed nhị phân riêng và REGISTER qua stdin. Sau REGISTERED, Host đọc lại quyền trước khi gửi ACTIVATE. Gateway trả READY. Host kết thúc ngay bằng ABORT có HMAC và đóng stdin. Không có quyền chuyển tiếp, kể cả sau READY. Mỗi lần thử cần project mới. Không ghi lại kênh điều khiển.

[Gateway Request Enforcement & Backend Evidence GĐ 10.7.4.4](docs/TARGET-CONTRACT.md#16-gateway-request-enforcement--backend-evidence) kiểm tra GET tổng hợp sau READY. Dù khớp kế hoạch, Gateway vẫn đóng kết nối và không chuyển tiếp. Host chỉ xác nhận kênh sạch khi đọc được bằng chứng rỗng của đúng Backend. Bộ `runtime-request` có đối chứng dương riêng trong container Backend, tách khỏi các ca kiểm tra chặn request.

[Runtime Authorization & Controlled Forwarding GĐ 10.7.4.5](docs/TARGET-CONTRACT.md#17-runtime-authorization--controlled-forwarding) chỉ chạy với fixture Docker tổng hợp. Host chọn chế độ qua ACTIVATE có chữ ký và xét quyền lại cho từng GET. Client đóng chiều ghi, vẫn nhận được phản hồi rỗng. Gateway chỉ chuyển tiếp sau khi tiêu thụ ALLOW đúng lượt. Host đối chiếu bằng chứng từ Mock Backend và phân biệt 403 của Backend với DENIED. Không thay đổi API hoặc cách Newman hiện tại gửi HTTP.

```bash
npm run typecheck && npm run build && npm run docker:build &&
npm run test:suite -- runtime-forwarding
```

[Newman v2 trên Docker mock](tests/e2e/test-newman-v2.ts) dùng một GET tĩnh mỗi lượt, không nhận Collection hoặc script của người dùng. Host chạy tuần tự, kiểm tra quyền hiện hành và đối chiếu kết quả SDK với Gateway và biên nhận Backend. Assertion cố định đòi HTTP 200. Backend trả 403 và Gateway từ chối đều làm assertion trượt, phân biệt bằng `outcome` và `backendStatusCode`. Endpoint `/api/executions` vẫn dùng v1.

[Connector mock](docs/TARGET-CONTRACT.md#19-target-connector-mock--thiết-kế-g108) chỉ dùng socket Backend cố định. Các lệnh kiểm thử bên trên không khởi động hoặc gọi crAPI.

### Newman nhiều bước trên Docker mock

[Kịch bản mẫu](tests/fixtures/postman-scenario.ts) chạy qua `runNewmanScenarioMockV2` trong project `runtime-mock`. Đây là điểm vào nội bộ. REST v2 dùng `runNewmanTcpV2` để thực thi kịch bản đã duyệt trên Target TCP. Chạy kịch bản bằng tài khoản thường, từ thư mục dự án với Docker Linux cục bộ.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run test:suite -- postman-scenario &&
npm run docker:build &&
npm run test:suite -- newman-scenario
```

Host giữ biến theo phiên và chuyển từng lượt đã phân giải cho Newman. Lượt GET đầu lấy `id`. Lượt POST phải khớp chính xác `/api/items/42?page=1`, header, Bearer giả và JSON UTF-8. Tiếp theo là PUT, PATCH và DELETE. Một assertion PATCH cố ý trượt. DELETE nhận 403 từ Backend và đạt assertion mong đợi. Ca TC-ND-01 chỉ đạt khi báo cáo ghi đúng 5 request, 4 assertion đạt và 1 trượt, cùng bằng chứng độc lập.

Xem [tập cú pháp được hỗ trợ](docs/POSTMAN-FEATURE-MATRIX.md) và [hợp đồng nội bộ](docs/TARGET-CONTRACT.md#g11--kịch-bản-postman-trên-docker-mock). Không truyền Collection cá nhân, khóa thật hoặc quyền từ client. G11 không mở kết nối tới Backend thực.

### Local Lab do chủ lab vận hành

[Quy trình và giới hạn](docs/CRAPI-LAB-APPROVAL.md) áp dụng riêng cho một GET sức khỏe của instance web tạm bằng image crAPI có trên máy. G10.10 đã xác minh HTTP 200, assertion `PASSED` và biên nhận `MATCH` cho đúng một `GET /health` qua socket Unix. Kết quả chỉ áp dụng cho handler sức khỏe của instance này. Sau khi build TypeScript và Docker có thể chạy các lệnh độc lập sau mà không cần vé.

```bash
node dist/local-lab.js config
npm run test:suite -- local-lab
npm run test:suite -- lab-transport
```

Trên Windows, chạy riêng `npm run test:suite -- lab-owner` bằng token thường. TC-LO-01–07 kiểm tra trình biên dịch .NET Framework, hợp đồng JSON, ACL, khóa tệp và lưu trữ. TC-LO-08–11 kiểm tra Windows PowerShell với tệp tạm, hai tiến trình tranh cùng một vé, lập kế hoạch, quyền hiện hành và thu hồi. Xem [giới hạn của fixture](docs/CRAPI-LAB-APPROVAL.md#kiểm-tra-windows-trước-khi-cấp-quyền). Bộ này nằm ngoài `test:all`, không cấp vé thật và không gọi crAPI.

Vé R3 đã tiêu thụ. Không chạy lại lệnh lab, cấp thêm vé hoặc dùng tài khoản quản trị chạy Engine. G10.11 dùng lại [bằng chứng R3](docs/CRAPI-LAB-APPROVAL.md#kết-quả-phiên-r3) cùng hồi quy trên mock.

Bộ TC-LL kiểm tra ngoại tuyến. TC-LT chỉ dùng đầu nhận tổng hợp trong Docker không mạng. Không cộng lặp các ca này với các tiêu chí TC-GR. Chủ lab cấp vé tách biệt, Engine không chạy ở quyền quản trị. Không thử lại sau lỗi.

Định hướng Portal là khởi động Backend, tạo Project và nhập Base URL, upload Collection và Environment, duyệt Scope, Run Test rồi xem kết quả. Backend Portal chỉ dùng [hợp đồng REST](docs/API-CONTRACT.md). Quản lý nguồn quyền, lập plan, thực thi, chuẩn hóa, lọc và cleanup thuộc Engine. API v1 dùng mock. API v2 dùng Target Docker cô lập theo cấu hình đã duyệt.

### Nghiệm thu từ bản clone có đủ file G12

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck &&
npm run docker:build &&
npm run test:all &&
npm run test:suite -- lab-owner
```

`test:all` tự chạy Build. Lệnh cuối chỉ dành cho Windows, chạy trên fixture tạm và không cấp vé. Dùng [tiến độ](docs/PROGRESS.md) để đối chiếu kết quả thực tế với các mốc sau.

- Mốc 296 gồm 227 ca hồi quy GĐ 0–8, 3 Portal E2E, 59 ca ngoại tuyến và 7 Docker Channel.
- Mốc G11 gồm 407 ca trong `test:all` và 11 TC-LO trên Windows. G12 bổ sung 11 TC-VA và 10 TC-TC. [Lượt nghiệm thu G12](docs/PROGRESS.md#cập-nhật-triển-khai-g12) đạt 428/428 trong `test:all` và 11/11 trong `lab-owner`, tổng cộng 439/439.
- [Baseline Prototype trước refactor](docs/PROGRESS.md#baseline-newman-engine-prototype-trước-refactor) đạt 452/452 sau khi sửa vòng đời socket Ingress, gồm 441/441 trong `test:all` và 11/11 trong `lab-owner`. So với G12, bộ kiểm thử bổ sung 8 TC-CP và 5 TC-IN.
- Không cộng lặp `npm test`, ma trận TC-GR, Preflight 49/49, kiểm tra mạng, assertion của fixture hay các lượt chạy chọn lọc.

Kiểm tra chỉ đọc trước và sau khi chạy. Khi không có phiên khác, cả ba danh sách phải trống.

```bash
docker ps -a --filter name=vnpt-g --format '{{.Names}} {{.Status}}'
docker volume ls --filter name=vnpt-g --format '{{.Name}}'
docker network ls --filter name=vnpt-g --format '{{.Name}}'
```

Nếu có tài nguyên còn lại, xác định nhãn project, workspace, trạng thái container và chủ phiên trước khi xử lý. Không xóa hàng loạt volume hoặc project khác. Xem [mã lỗi và cách xử lý](docs/API-CONTRACT.md#error-schema) khi gặp 401, 403, 429, 503, 504.

## Giới hạn

- V2 xác thực một danh tính dịch vụ theo cấu hình Host và xét quyền riêng từng dự án. Chưa tích hợp danh tính người dùng của Portal thật. Không mở API ra LAN hoặc Internet.
- Chỉ Connector được dùng TCP tới một listener IPv4 loopback trong namespace của đúng container Target `network_mode: none`. Chưa hỗ trợ gọi Internet, địa chỉ LAN, Docker bridge hoặc Backend chạy trực tiếp trên Windows. Không hạ xác minh TLS.
- Tối đa 2 MiB mỗi HTTP body, 256 request trong kế hoạch, một phiên mỗi instance và chờ HTTP 150 giây. Mất kết nối hoặc 504 không hủy Docker. Chưa có hàng đợi, API tra cứu hay lưu báo cáo.
- API v1 chỉ cho phép dữ liệu tĩnh. API v2 áp dụng các quy tắc có giới hạn của G11 cho Target TCP. Không cấp quyền thực thi script tùy ý. NO_TESTS biểu thị không có assertion. Kết quả không tự kết luận lỗ hổng bảo mật.
- Chưa chứng minh khả năng dọn tài nguyên khi host hoặc daemon bị tắt đột ngột. Docker, source và image thuộc miền tin cậy.
