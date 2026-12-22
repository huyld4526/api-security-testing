# Hợp đồng thử nghiệm API thực thi Newman · Cặp 1 và Cặp 2

Giai đoạn 9 kiểm thử hợp đồng GĐ 8 với hai tiến trình tin cậy trên cùng máy, chạy với Docker Linux và Backend mock. Đây là đề xuất bàn giao cho Cặp 1. Chưa thống nhất cơ chế cấp quyền Web Portal thật.

**Chọn phiên bản theo hợp đồng.** [V2](#execution-api-v2) chạy kịch bản nhiều bước tới Backend TCP được duyệt. Các mục từ [Điểm vào](#điểm-vào) đến Error Schema mô tả `POST /api/executions` v1 tĩnh trên mock. Không gửi Scenario Grant, Target, Scope, thông tin xác thực Backend hoặc tùy chọn kích hoạt v2 tới v1.

## Điểm vào

**Ranh giới tích hợp** · Backend Portal chỉ dùng REST, theo input, output và mã lỗi dưới đây. Lệnh vận hành Local Lab, tệp duyệt Windows, socket, Docker và log phía nhận đều thuộc nội bộ Engine hoặc chủ lab. Cặp 1 không gọi CLI và không truyền quyền qua request. `POST /api/executions` vẫn chỉ hỗ trợ mock. Hồ sơ Local Lab không mở thêm target, route, trường dữ liệu hay chế độ chạy qua API.

| Thành phần | Giá trị |
|---|---|
|Thực thi| `POST /api/executions` trên `127.0.0.1`, cổng mặc định 3001, không query |
|Kiểm tra tiến trình| `GET /api/health` giữ nguyên. HTTP 200 ở đây không xác nhận Docker sẵn sàng hay quyền chạy |
|Xác thực cục bộ|Đúng một header `Authorization` theo dạng `Bearer <khóa>`. Từ chối kết nối ngoài IPv4 loopback, header Forwarded hoặc X-Forwarded-For. Không bật CORS|
|Cấu hình trên Engine| `ENGINE_LOCAL_EXECUTION_TOKEN` là 32 byte ngẫu nhiên mã hóa thành 64 chữ số hex thường. Thiếu hoặc sai định dạng thì route thực thi đóng. Server đọc lúc khởi động rồi loại biến khỏi môi trường tiến trình con |
|Dữ liệu| `Content-Type: application/json`, dùng UTF-8, không nén. Tối đa 2 MiB cho toàn bộ body. Kiểm tra thêm JSON gọn, độ sâu 64, 50.000 nút, 16 cấp thư mục và tối đa 256 request trong kế hoạch |
|Phản hồi|JSON và `Cache-Control: no-store`. Không trả trực tiếp NewmanResult, URL, header, body, lỗi gốc hay stack|

Không đưa khóa vào trình duyệt, bundle frontend, URL, log, mã nguồn hoặc Git. Chỉ backend mock của Portal mới giữ khóa. Không đặt reverse proxy, port forwarding hoặc tunnel trước listener local. Dùng dữ liệu giả. Thay khóa bằng cách cấp lại bí mật và khởi động lại sau khi hết phiên.

## Khởi động và kiểm tra từ Cặp 1

Từ thư mục Engine, chuẩn bị Node 24, dependency theo lockfile và Docker Linux như [README](../README.md). Chạy `npm run build`, `npm run docker:build` và `npm run test:network`. Không tự khởi động các container mock.

### Postman Desktop

1. Tạo khóa tạm 32 byte ngẫu nhiên dạng 64 chữ số hex thường bằng trình quản lý bí mật của máy thử. Giữ khóa trong kho cục bộ. Không sử dụng khóa, cookie hoặc tài khoản thật của hệ thống đích.
2. Nạp khóa vào terminal Git Bash bằng nhập ẩn. Chỉ cần một instance Engine. Nếu đã mở server với khóa khác, kết thúc phiên an toàn trước khi khởi động lại.

```bash
set +x
read -rs -p 'Nhập khóa cục bộ của Engine ' ENGINE_LOCAL_EXECUTION_TOKEN
printf '\n'
export ENGINE_LOCAL_EXECUTION_TOKEN PORT=3001 COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm start
unset ENGINE_LOCAL_EXECUTION_TOKEN
```

3. Tạo một request POST mới đến `http://127.0.0.1:3001/api/executions`. Dùng kết nối trực tiếp trên máy, tắt theo redirect và đặt thời gian chờ trên 150 giây cộng thời gian upload.
4. Chọn Authorization → Bearer Token và tham chiếu cùng khóa bằng kho bí mật cục bộ, ví dụ `{{vault:engine-local-token}}` nếu dùng Postman Vault. Trường Token chỉ chứa tham chiếu, không tự thêm tiền tố Bearer lần nữa. Không chia sẻ workspace chứa giá trị khóa, console hoặc ảnh chụp header.
5. Chọn Body → raw → JSON, dán [request giả lập](#ví-dụ-request-giả-lập). Mẫu dùng URL literal để Postman không thay biến trước khi gửi tới Engine. Chỉ bấm Send ở request ngoài. Không chạy trực tiếp collection bên trong.
6. Kiểm tra HTTP 200, COMPLETED, NO_TESTS, ALLOWED, backendStatusCode 403. Đợi dọn hết phiên trước khi dừng server. Xóa khóa tạm khỏi kho cục bộ khi kết thúc.

### JavaScript cho backend mock

[Ví dụ Node.js chạy được trong Git Bash](../README.md#javascript-chạy-trên-backend) dùng hai file mẫu đã kiểm thử. Khi Cặp 1 tích hợp, truyền object JSON từ backend tin cậy. Hàm dưới đây chỉ đọc trạng thái và ID để minh họa cách phân biệt hai loại phản hồi.

```js
async function executeMock(collection, environment) {
  const key = process.env.ENGINE_LOCAL_EXECUTION_TOKEN;
  if (!key) throw new Error("MISSING_LOCAL_TOKEN");
  const response = await fetch("http://127.0.0.1:3001/api/executions", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(190000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ engine: "NEWMAN", collection, environment })
  });
  const { result, error } = await response.json();
  if (!response.ok) {
    return { http: response.status, code: error?.code, id: error?.executionId ?? null };
  }
  if (!["COMPLETED", "FAILED", "INCOMPLETE"].includes(result?.status)) {
    throw new Error("INVALID_ENGINE_RESPONSE");
  }
  return { http: response.status, status: result.status, id: result.executionId };
}
```

Khi gọi hàm, bắt ngoại lệ kết nối hoặc JSON ở backend và chuyển thành thông báo cố định. Không ghi đối tượng lỗi gốc, body hoặc khóa. Để tái hiện với hai tiến trình tách biệt, chạy `npm run test:e2e` sau Docker Build. Không cần cung cấp khóa thật cho test.

## Vì sao đồng bộ

Một POST chờ một báo cáo đã lọc. Runner đã sở hữu vòng đời Docker và trả kết quả sau khi hạ phiên. Chọn đồng bộ để Cặp 1 nhận được báo cáo ngay trên kết nối hiện có. Phương án trả 202 cần thêm lưu trạng thái, liên kết người dùng với từng phiên, tra cứu, hủy, hết hạn và khôi phục khi tiến trình dừng. Chưa có các thành phần đó.

```mermaid
flowchart TD
  P[Backend Portal giả lập] --> R[Express kiểm tra loopback và khóa]
  R --> B[Giới hạn và đọc JSON]
  B --> C[Execution Controller]
  C --> S[Service kiểm tra dữ liệu và cấp UUID]
  S --> N[runNewman và preflight theo scope mock]
  N --> D[Docker Runner → Gateway → Backend mock]
  D --> F[Đối chiếu bằng chứng và hạ phiên]
  F --> M[Normalizer giữ UUID]
  N -->|Lỗi trước Docker| M
  M --> A[Sanitizer]
  A -->|Báo cáo hợp lệ| T[HTTP 200 result]
  A -->|Exception đã phân loại hoặc kết quả bị từ chối| E[HTTP 4xx hoặc 5xx error]
  R -->|Từ chối| E
  B -->|Từ chối| E
  S -->|Bận hoặc dữ liệu sai| E
  S -->|Hết thời gian chờ| E
```

- Một phiên thực thi tại một thời điểm trong instance Service của app. Không xếp hàng. Đang chạy hoặc đang dọn phiên trả 429. Không có khóa phân tán giữa nhiều tiến trình.
- Server đặt giới hạn nhận header 10 giây và nhận request 30 giây. Khoảng chờ kết quả sau khi nhận phiên là 150 giây, gồm thời gian chờ Docker. Gateway chờ mock 8 giây, Newman chờ 10 giây mỗi request và 90 giây cho lượt chạy. Client nên đặt timeout lớn hơn 150 giây cộng thời gian upload.
- HTTP 504 hoặc mất kết nối sau khi đã nhận phiên không hủy lệnh Docker. Service tiếp tục chờ Runner hoàn tất và chạy `down --volumes` trước khi nhả chỗ. Không gửi tiếp phản hồi trên socket đã đóng. Nếu dọn phiên báo lỗi, instance từ chối phiên tiếp theo. Kiểm tra đúng project Docker và xử lý tài nguyên còn lại trước khi khởi động lại.
- Không tự gửi lại POST khi mất phản hồi. ID dùng để đối chiếu một phiên, không phải khóa chống thực thi trùng. Lượt POST mới được nhận sẽ có ID mới. Chưa có nơi lưu báo cáo hay API tra cứu, trạng thái hoặc hủy.

## Request schema

Đúng ba khóa ở cấp gốc. Không nhận đường dẫn file, scope, target bổ sung, executionId, timeout hay tùy chọn Runner do client cấp.

| Trường | Kiểu và quy tắc |
|---|---|
|`engine`|Chuỗi duy nhất `NEWMAN`|
|`collection`|Object Postman. `info.name` không rỗng, `item` là mảng không rỗng. Mỗi phần tử có name và đúng một trong request hoặc item con. Cần ít nhất một request hợp lệ|
|`collection.item[].request`|Có method và url. URL dạng chuỗi hoặc object có raw và các thành phần nhất quán. Chỉ GET trong profile mock. Dùng header tĩnh thuộc Accept, Content-Type, Accept-Language, Content-Language và body raw tĩnh nếu cần. Không chạy event, script, proxy, file hoặc cơ chế auth tùy ý|
|`environment`|Object có mảng `values`, dùng `{"values":[]}` nếu không cần biến. Mỗi biến có key không rỗng và value. Environment ưu tiên hơn collection.variable. Dùng chuỗi tĩnh cho biến URL|

Scope do Engine cấp từ `src/isolation/contract.ts`, chỉ GET tới origin logic `http://127.0.0.1:30080` và path `/api` hoặc bên dưới. Không chạy Backend thật tại địa chỉ này trên host. Chỉ mock trong Docker nhận request đã qua Gateway. Mọi metadata Postman bổ sung đều không cấp thêm quyền.

### Ví dụ request giả lập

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

## Response schema

HTTP 200 trả đúng một trường `result` theo `ExecutionResult` trong `src/types/execution.types.ts`, được lọc bởi `src/sanitizers/result.sanitizer.ts`. Kích thước phần result tối đa 128 KiB khi viết gọn. Số đếm và chỉ số là số nguyên không âm. Trường null thể hiện thiếu dữ liệu.

| Trường của result | Quy tắc |
|---|---|
|`executionId`, `engine`|UUID v4 do Service cấp một lần sau khi nhận input, engine NEWMAN|
|`status`|COMPLETED, FAILED hoặc INCOMPLETE|
|`timing`|durationMs và averageResponseTimeMs là số mili giây hoặc null, không tính toàn bộ thời gian chờ HTTP|
|`summary.requests`|Object gồm total, completed, failed, incomplete, transportFailed hoặc null. Bộ đếm vận chuyển độc lập với Gateway|
|`summary.assertions`|Object gồm status, total, passed, failed, skipped hoặc null. Lô tĩnh có NO_TESTS và các số đếm bằng 0|
|`summary.scope`|Object gồm allowed, blocked, redirectBlocked, unknown hoặc null|
|`requests[]`|index từ 0, method, status, response, scope, assertions. Lô tĩnh có assertions rỗng. Khi không có báo cáo, requests có thể rỗng|
|`requests[].response`|null hoặc object gồm statusCode quan sát được và timeMs có thể null|
|`requests[].scope`|null hoặc object gồm decision thuộc ALLOWED, BLOCKED, REDIRECT_BLOCKED và backendStatusCode có thể null|
|`errors[]`|requestIndex từ 0 hoặc null nếu là lỗi tổng, code thuộc `newmanResultCodes` trong `src/normalizers/newman.normalizer.ts`|

### Ví dụ HTTP 200

Số đo thời gian và UUID dưới đây là dữ liệu minh họa.

```json
{
  "result": {
    "executionId": "5d948764-413f-4e87-9b35-c33a59968778",
    "engine": "NEWMAN",
    "status": "COMPLETED",
    "timing": { "durationMs": 25, "averageResponseTimeMs": 12 },
    "summary": {
      "requests": { "total": 1, "completed": 1, "failed": 0, "incomplete": 0, "transportFailed": 0 },
      "assertions": { "status": "NO_TESTS", "total": 0, "passed": 0, "failed": 0, "skipped": 0 },
      "scope": { "allowed": 1, "blocked": 0, "redirectBlocked": 0, "unknown": 0 }
    },
    "requests": [
      {
        "index": 0, "method": "GET", "status": "COMPLETED",
        "response": { "statusCode": 403, "timeMs": 12 },
        "scope": { "decision": "ALLOWED", "backendStatusCode": 403 },
        "assertions": []
      }
    ],
    "errors": []
  }
}
```

### Cách hiển thị tại Portal

- **COMPLETED** cho biết đã thực thi và có bằng chứng nhất quán. Ví dụ trên minh họa HTTP 403 do Backend trả. Gateway cho phép chuyển tiếp. Hiển thị NO_TESTS khi không có assertion.
- **FAILED** cho biết có lỗi đã xác nhận. Hiển thị mã trong errors và requestIndex tương ứng. Ví dụ REDIRECT_BLOCKED có thể đi với HTTP quan sát 403 và Backend 302. Lỗi vận chuyển có thể là UPSTREAM_ERROR hoặc REQUEST_TIMEOUT.
- **INCOMPLETE** cho biết bằng chứng thiếu, sai cấu trúc hoặc mâu thuẫn. Giữ nguyên null và hiển thị cảnh báo cần xác minh. Không tính là đạt, kể cả khi có request riêng lẻ COMPLETED.
- HTTP 200 của Engine biểu thị có báo cáo đã lọc. Không suy luận bảo mật từ HTTP, trạng thái thực thi hoặc một assertion. Các mã báo cáo khác gồm GATEWAY_BLOCKED, GATEWAY_UNAVAILABLE, EVIDENCE_MISMATCH, EXECUTION_TIMEOUT, SCRIPT_TIMEOUT, NEWMAN_EXECUTION_FAILED, ISOLATION_FAILED, CLEANUP_FAILED, INCOMPLETE_NEWMAN_RESULTS, INVALID_RESULT, MISSING_RESPONSE, INPUT_REJECTED, PREFLIGHT_BLOCKED và UNKNOWN_RUNNER_ERROR. Exception chặn thực thi có thể đi theo hợp đồng lỗi bên dưới.

## Error schema

Khi Engine từ chối hoặc không thể cung cấp báo cáo, phản hồi của route chỉ chứa `error.code` và `error.executionId`. ID là null trước khi cấp phiên, UUID v4 sau đó, kể cả preflight bị chặn. Không trả thêm result. Lỗi mạng hoặc timeout nhận request ở tầng Node có thể đóng kết nối trước khi Express trả JSON.

```json
{
  "error": {
    "code": "PREFLIGHT_BLOCKED",
    "executionId": "ab1b5646-2b6c-4e66-9771-b07d37680d5f"
  }
}
```

| HTTP | error.code | Hướng xử lý |
|---|---|---|
|400|INVALID_JSON, INVALID_REQUEST|Kiểm tra JSON, ba khóa gốc, kiểu object, query và giới hạn cấu trúc|
|401|UNAUTHORIZED|Kiểm tra khóa cục bộ và số lượng header Authorization|
|403|LOCAL_ONLY|Chỉ kết nối trực tiếp qua IPv4 loopback|
|403|PREFLIGHT_BLOCKED|Kiểm tra biến, method, URL và phạm vi đã duyệt. Không tự mở rộng scope|
|405|METHOD_NOT_ALLOWED|Dùng POST|
|413|PAYLOAD_TOO_LARGE|Giảm dung lượng body|
|415|UNSUPPORTED_MEDIA_TYPE|Gửi application/json không nén|
|422|INPUT_REJECTED|Kiểm tra dữ liệu Postman, tính năng tĩnh và giới hạn kế hoạch|
|429|EXECUTION_BUSY|Đang có phiên khác hoặc đang chờ cleanup. Tránh gửi lặp liên tục|
|500|RESULT_REJECTED|Sanitizer từ chối hoặc ID không khớp. Dừng xuất|
|500|INTERNAL_ERROR|Lỗi khác trong Engine. Chỉ trao đổi mã lỗi và ID khi chẩn đoán|
|502|RUNNER_FAILED|Runner gặp lỗi thực thi và không có báo cáo sử dụng được|
|503|API_DISABLED|Chưa cấu hình khóa cục bộ hợp lệ|
|503|RUNNER_UNAVAILABLE, CLEANUP_FAILED|Kiểm tra Docker, Gateway, cấu hình proxy và tình trạng dọn phiên trên host|
|504|EXECUTION_TIMEOUT|Hết thời gian Runner hoặc thời gian chờ API. Có thể vẫn đang dọn phiên|

HTTP **200** kèm `result.requests[i].response.statusCode = 504` và `REQUEST_TIMEOUT` là báo cáo có bằng chứng timeout ở request thứ i. HTTP **504** kèm `error.code = EXECUTION_TIMEOUT` là lỗi chờ execution ở cấp API. Không tự gửi lại POST trong cả hai tình huống.

## Execution API v2

**Target Ingress** dùng nguyên endpoint, header, schema input và output v2. Chỉ nguồn cấp quyền cung cấp `bindings` và `network.ingress`. Các trường này bị cấm trong HTTP body. [Mẫu import Catalog](Newman-Ingress.postman_collection.json) gửi Collection và Environment thật của demo [nhiều container](../README.md#demo-postman-với-target-ingress). Khởi động đúng chế độ `--ingress`. Token của caller và Bearer của Backend có vòng đời riêng. Chỉ Backend của Portal được giữ khóa gọi Engine.

Khi nhận `403 PREFLIGHT_BLOCKED`, kiểm tra revision, nội dung đầu vào và bản duyệt. `422 INPUT_REJECTED` có thể do cú pháp script, GET body hoặc alias không được phép. `503 RUNNER_UNAVAILABLE` có thể do thiếu nguồn bằng chứng hoặc sai cấu hình Ingress. Khi nhận báo cáo, kiểm tra thêm `evidenceStatus`. Luôn đối chiếu trạng thái trước khi quyết định có tạo execution mới hay không.

`POST http://127.0.0.1:3001/api/v2/executions` đồng bộ. Không có query. Cùng quy tắc IPv4 loopback và giới hạn body với v1. Client gửi `Content-Type: application/json` và đúng một `Authorization: Bearer <engineV2Token>`. Đây là khóa riêng của dịch vụ gọi API. Giá trị do Host cấp, không trùng khóa v1 hoặc Bearer của Target. Không sử dụng khóa trong frontend hoặc commit vào Collection.

**Dùng Postman Desktop.** Thực hiện [hướng dẫn khởi động](../README.md#chạy-thử-g12-bằng-postman-desktop). Import [Collection gọi v2](Newman-Engine-v2.postman_collection.json) rồi chọn Environment cục bộ có `engineV2Token`. Chạy từng request riêng. Bản import có hai ví dụ đầy đủ tương ứng với hai bản duyệt cố định của demo. Không chọn Runner chạy lặp toàn bộ Collection. Đặt timeout trên 150 giây.

**Input.** Tất cả trường dưới đây bắt buộc. `targetRevision`, `scopeRevision` và các ID là chuỗi. Chỉ dùng origin chuẩn, không dấu gạch chéo cuối. `collection` và `environment` là object JSON đã đọc từ bản export, không phải đường dẫn, chuỗi JSON hay file multipart. Không có trường `engine`, `subjectId`, `grant`, `policy`, `network`, `executionId` hoặc tham số runtime từ client.

Ví dụ rút gọn cho **bản duyệt riêng chỉ có một GET** dưới đây minh họa cấu trúc đầu vào. Demo yêu cầu đúng mẫu năm lượt trong tệp import. Bản rút gọn không được demo cấp quyền.

```json
{
  "projectId": "project-001",
  "targetId": "service-a",
  "targetRevision": "1",
  "baseUrl": "https://backend.test:18443",
  "scopeReference": { "scopeId": "read-one", "scopeRevision": "1" },
  "collection": {
    "info": { "name": "Read one" },
    "item": [{
      "name": "First",
      "request": { "method": "GET", "url": "{{url}}/api/{{segment}}" },
      "event": [{ "listen": "test", "script": { "exec": [
        "pm.test(\"status\", function () { pm.response.to.have.status(200); });"
      ] } }]
    }]
  },
  "environment": { "values": [{ "key": "segment", "value": "first" }] }
}
```

Trong Body raw của Postman, các dấu ngoặc của biến thuộc Collection bên trong phải tới Engine nguyên vẹn. Tệp mẫu dùng `\u007b\u007burl\u007d\u007d` để tránh Postman thay biến sớm. Trong JavaScript, dùng trực tiếp object với `{{url}}` rồi `JSON.stringify`. Engine tự gán `url` từ Target đã đối chiếu. Chỉ đưa biến nghiệp vụ được duyệt vào Environment. Xem [cú pháp G11](POSTMAN-FEATURE-MATRIX.md) và [quản trị Target](TARGET-CONTRACT.md#g12--target-tcp-đã-duyệt).

**Ví dụ Portal Backend.** Chỉ chạy trong tiến trình backend tin cậy cùng máy. `input` là object đã duyệt. Không ghi body hoặc object lỗi thô vào log.

```js
async function executeNewman(input, engineToken) {
  const response = await fetch("http://127.0.0.1:3001/api/v2/executions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + engineToken
    },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(160000),
    redirect: "error"
  });
  const data = await response.json();
  if (!response.ok) return { httpStatus: response.status, error: data.error };
  return { httpStatus: response.status, result: data.result, evidenceStatus: data.evidenceStatus };
}
```

**Output.** HTTP 200 trả `{ result, evidenceStatus }`. `result` giữ cấu trúc đã lọc của Engine. Ví dụ minh họa một lượt GET thành công, ID và số đo giả lập.

```json
{
  "evidenceStatus": "MATCH",
  "result": {
    "executionId": "e80ec66d-55a9-4b1f-89f5-8769d3ff469f",
    "engine": "NEWMAN",
    "status": "COMPLETED",
    "timing": { "durationMs": 4012, "averageResponseTimeMs": 26 },
    "summary": {
      "requests": { "total": 1, "completed": 1, "failed": 0, "incomplete": 0, "transportFailed": 0 },
      "assertions": { "status": "PASSED", "total": 1, "passed": 1, "failed": 0, "skipped": 0 },
      "scope": { "allowed": 1, "blocked": 0, "redirectBlocked": 0, "unknown": 0 }
    },
    "requests": [{
      "index": 0, "method": "GET", "status": "COMPLETED",
      "scope": { "decision": "ALLOWED", "backendStatusCode": 200 },
      "response": { "statusCode": 200, "timeMs": 26 },
      "assertions": [{ "index": 0, "status": "PASSED" }]
    }],
    "errors": []
  }
}
```

| Trường | Cách đọc |
|---|---|
| `result.status` | `COMPLETED` kết thúc đủ lượt có bằng chứng, vẫn có thể có assertion trượt. `FAILED` dừng do lỗi đã xác định. `INCOMPLETE` thiếu đối chiếu hoặc dữ liệu mâu thuẫn, không kết luận thành công |
| `result.summary.assertions` | Trạng thái tổng hợp và số lượng. Đọc từng `requests[i].assertions[j]` theo index, bắt đầu từ 0. `NO_TESTS` khi không có assertion, `null` khi thiếu dữ liệu |
| `response.statusCode` và `scope` | HTTP mà Newman nhận và quyết định Gateway. `ALLOWED` có thể đi kèm 403 của Backend. `BLOCKED` không có HTTP Backend. `REDIRECT_BLOCKED` giữ mã 3xx phía Backend, không theo Location |
| `evidenceStatus` | `MATCH` có biên nhận độc lập cho các lượt đã chuyển, kể cả một lô kết thúc sớm. `NO_REQUESTS` xác nhận không có lượt mới. `MISMATCH` có dữ liệu lệch. `UNAVAILABLE` không thể kiểm chứng. Hai trường hợp cuối luôn trả báo cáo `INCOMPLETE` nếu có báo cáo |

**Lỗi.** Dùng cùng [Error Schema](#error-schema) với v1. Ví dụ `{"error":{"code":"PREFLIGHT_BLOCKED","executionId":null}}` minh họa cấu trúc. v2 có thể trả UUID đã cấp khi từ chối trước Docker. Không gửi lại tự động.

| HTTP | Kiểm tra khi gặp lỗi |
|---|---|
| 400, 413, 415 | Kiểm tra JSON, trường được phép, origin chuẩn, kích thước 2 MiB và Content-Type |
| 401, 403 | Kiểm tra khóa bên gọi, nguồn Project, ID và revision, nội dung Collection và Environment có còn khớp bản duyệt |
| 422 | Kiểm tra hạn quyền, cặp method và path, template, số lượt, script và biến trong [ma trận](POSTMAN-FEATURE-MATRIX.md) |
| 429 | V1 và v2 dùng chung một phiên mỗi instance. Chờ cleanup |
| 500, 503 | Kiểm tra cấu hình nguồn quyền, Docker Linux, image, đúng container Target và listener, egress, khóa khác v1 và trạng thái cleanup. Không xuất dữ liệu thô khi lọc lỗi |
| 504 | Hết thời gian chờ. Không mặc định chưa có tác động ở Backend |

Engine cấp một UUID cho execution và dùng cùng giá trị làm `runId` nội bộ. Chưa có khóa idempotency, API truy vấn lại hoặc lưu báo cáo. Mỗi POST mới là yêu cầu mới. Mất kết nối hoặc timeout ngăn cấp các lượt v2 tiếp theo và giữ chỗ cho tới sau cleanup. Không thể hoàn tác một request đã chuyển đi.

## Điều kiện trước khi kết nối Portal thật

Cặp 1 và Cặp 2 cần thống nhất danh tính dịch vụ và người dùng, quyền thực thi theo dự án, ánh xạ scope đã phê duyệt phía server, quản lý và thu hồi khóa, kênh truyền được bảo vệ, giới hạn tải, timeout, cách đối chiếu phiên sau mất kết nối và chính sách lưu hoặc xóa báo cáo. Chưa sử dụng khóa mock làm cơ chế phân quyền sản xuất. Xem [nhật ký và lệnh kiểm thử](PROGRESS.md).
