# Target, Approved Scope và Execution Policy

**GĐ 10 · Hợp đồng nội bộ của Engine.** Các mục 1–21 ghi nhận mô hình Target, nguồn quyền, validator, plan và từng giới hạn của các bước đã nghiệm thu. Mục 22 tách Local Lab khỏi mock và REST. Chưa nghiệm thu trên web thật. Không gửi hồ sơ, plan hay ví dụ nội bộ tới Execution API.

[API mock GĐ 8–9](API-CONTRACT.md) vẫn chỉ nhận `engine`, `collection`, `environment`. [Lộ trình](ROADMAP.md) và [tiến độ](PROGRESS.md) phân biệt các bước dự kiến với kết quả đã kiểm thử.

[Hợp đồng kịch bản G11](#g11--kịch-bản-postman-trên-docker-mock) chỉ áp dụng cho chế độ `CONTROLLED_SCENARIO` trong Docker mock. Mọi giới hạn của G10 vẫn áp dụng cho các đường thực thi cũ.

[Target TCP G12](#g12--target-tcp-đã-duyệt) sử dụng `CONTROLLED_TCP` riêng. Chỉ mở cho Backend Docker cô lập đã xác minh. [API v2](API-CONTRACT.md#execution-api-v2) tiếp nhận tham chiếu cùng đầu vào đã duyệt.

## 1. Ai quyết định điều gì?

| Bên | Dữ liệu và trách nhiệm | Giới hạn |
|---|---|---|
| Portal · Cặp 1 | Quản lý dự án, thành viên, thông tin Target, đề nghị phạm vi, Collection và Environment. Gắn `runId` với một lần bấm Run Test | Dữ liệu do người dùng nhập chỉ là đề nghị. Biết ID hoặc gửi một bản ghi có chữ APPROVED không chứng minh quyền |
| Chủ sở hữu môi trường hoặc đơn vị được ủy quyền | Xác nhận quyền sử dụng Target, duyệt đúng phiên bản địa chỉ, các cặp method và path, thời hạn, đối tượng được thực thi. Công bố phiên bản hiện hành và thu hồi | Đây là vai trò có thẩm quyền. Cặp 1 và chủ sở hữu cần chốt hệ thống cung cấp bằng chứng. GĐ 10.2 mô phỏng nguồn này trong test |
| Engine · Cặp 2 | Xác minh danh tính và quyền chạy theo dự án, tra bản duyệt hiện hành từ nguồn tin cậy, đối chiếu tham chiếu, giới hạn phiên, cấp một `executionId` | Có thể thu hẹp hoặc từ chối. Không tự phê duyệt, ghép quyền, tin dữ liệu từ Collection hay dùng cấu hình mock khi thiếu bằng chứng |

Engine cần xác nhận đồng thời quyền chạy của chủ thể trên dự án và Target cụ thể, cùng quyền gửi từng request theo phạm vi đang có hiệu lực. Việc xác minh danh tính, quyền chủ thể và độ tin cậy của nguồn diễn ra ngoài các kiểu dữ liệu bên dưới.

```mermaid
flowchart TD
    P[Portal quản lý Target] --> A[Chủ sở hữu duyệt phiên bản]
    A --> S[Nguồn phê duyệt tin cậy]
    P --> R[Tham chiếu dự án, Target và Scope]
    R --> E[Engine đối chiếu quyền và phiên bản]
    S --> E
    E -->|Thiếu hoặc mâu thuẫn| D[Từ chối]
    E -->|Hợp lệ| X[Execution Policy của một phiên]
    X --> V[Kiểm tra từng request theo cùng quy tắc]
```

## 2. Hợp đồng dữ liệu

Các trường bắt buộc nằm trong [target.types.ts](../src/types/target.types.ts) và [execution-policy.types.ts](../src/types/execution-policy.types.ts). Kiểu `readonly` giúp tránh ghi nhầm khi biên dịch. JSON bên ngoài vẫn cần được kiểm tra nghiêm ngặt, sao chép độc lập và xác minh nguồn trước khi dùng. Ép kiểu TypeScript không cung cấp các bảo đảm đó.

### Target và tham chiếu

| Kiểu | Trường | Quy ước nội bộ đề xuất |
|---|---|---|
| `TargetReference` | `projectId`, `targetId`, `targetRevision` | Khóa của một phiên bản Target trong dự án |
| `Target` | `TargetReference` và `baseUrl` | Một origin HTTP(S) chuẩn gồm giao thức, host và cổng hiệu lực. Không có userinfo, path, dấu gạch cuối, query hoặc fragment. Tiền tố API thuộc quy tắc path |
| `ScopeReference` | `TargetReference`, `scopeId`, `scopeRevision` | Năm trường cần đối chiếu với nguồn có thẩm quyền. Không mang địa chỉ, thời hạn, danh sách quyền hoặc giới hạn |

ID và revision là chuỗi định danh không rỗng, không có khoảng trắng ở biên. So khớp chính xác, phân biệt hoa thường, không ép kiểu, không suy ra bản mới nhất bằng cách sắp xếp chuỗi. Khi địa chỉ thay đổi, phải có `targetRevision` mới và duyệt lại Scope. Không áp dụng quyền cũ cho địa chỉ mới dù giữ nguyên `targetId`.

Ví dụ bản ghi Target do Portal quản lý, chỉ dùng minh họa offline.

```json
{
  "projectId": "demo-project",
  "targetId": "demo-api",
  "targetRevision": "2",
  "baseUrl": "http://127.0.0.1:30080"
}
```

Ví dụ tham chiếu cần đối chiếu khi có yêu cầu thực thi.

```json
{
  "projectId": "demo-project",
  "targetId": "demo-api",
  "targetRevision": "2",
  "scopeId": "demo-scope",
  "scopeRevision": "7"
}
```

### Approved Scope

`ApprovedScope` chứa bản chụp Target đã được duyệt và các trường của `ScopeReference` trong cùng một bản ghi. Nguồn phê duyệt cấp `status`, `validFrom`, `expiresAt` và `routes`. Một Scope chỉ thuộc một phiên bản Target. Target mail, nếu có, cần quyết định riêng.

```json
{
  "projectId": "demo-project",
  "targetId": "demo-api",
  "targetRevision": "2",
  "baseUrl": "http://127.0.0.1:30080",
  "scopeId": "demo-scope",
  "scopeRevision": "7",
  "status": "APPROVED",
  "validFrom": "2026-12-18T08:00:00.000Z",
  "expiresAt": "2026-12-18T09:00:00.000Z",
  "routes": [
    { "method": "GET", "path": "/api/demo" },
    { "method": "POST", "path": "/api/sample" }
  ]
}
```

Mỗi `ApprovedRoute` là một cặp không thể tách rời. GĐ 10.4 so khớp path chính xác, phân biệt hoa thường. Ví dụ trên cho phép xét `GET /api/demo` và `POST /api/sample`. Từ chối `POST /api/demo`, `GET /api/sample`, `GET /api/demo/child` và cùng path ở Target khác. API mock vẫn chỉ chạy GET.

- Mô hình ban đầu dùng năm method trong [báo cáo Newman](../src/normalizers/newman.normalizer.ts) gồm GET, POST, PUT, PATCH, DELETE. Mỗi method phải được duyệt riêng và còn phải nằm trong khả năng của profile thực thi.
- Danh sách gồm ít nhất một cặp, không trùng. Dùng path tuyệt đối bắt đầu bằng một dấu `/`. Chưa hỗ trợ wildcard, mẫu động, segment tương đối, dấu phân cách mơ hồ, path mã hóa, query hoặc fragment trong mô hình ban đầu. Từ chối dữ liệu ngoài hợp đồng trước khi phép chuẩn hóa URL có thể làm mất khác biệt.
- Mọi trường ngoài schema đều bị từ chối tại biên dữ liệu của mô hình mới. Không âm thầm cắt bỏ phần chưa hỗ trợ để khớp quyền. Thay đổi route hoặc khoảng hiệu lực cần một `scopeRevision` mới.

### Vòng đời và quyết định

`ScopeRecord` biểu diễn bản duyệt hoặc bản ghi thu hồi. Ví dụ nguồn phê duyệt đánh dấu thu hồi ngay phiên bản trên. `revokedAt` ghi nhận thời điểm quyết định, không cho phép hẹn giờ để tiếp tục chạy.

```json
{
  "projectId": "demo-project",
  "targetId": "demo-api",
  "targetRevision": "2",
  "scopeId": "demo-scope",
  "scopeRevision": "7",
  "status": "REVOKED",
  "revokedAt": "2026-12-18T08:30:00.000Z"
}
```

Dùng đồng hồ tin cậy của Engine. Mốc thời gian UTC có dạng `YYYY-MM-DDTHH:mm:ss.sssZ` và phải là thời điểm thực. Hết hạn và sai phiên bản được tính từ dữ liệu hiện hành. Client không tự khai các trạng thái này.

| Tình huống | Quyết định dự kiến |
|---|---|
| Không xác minh được danh tính, quyền, nguồn, thời gian hoặc bản hiện hành duy nhất | Từ chối. Không dùng bản cũ, giá trị mặc định hay chọn một trong các bản mâu thuẫn |
| Chưa duyệt, bị từ chối, trạng thái lạ, thiếu trường hoặc thời gian không hợp lệ | Từ chối. Bản nháp của Portal nằm ngoài `ScopeRecord` |
| Có bản thu hồi cùng khóa | Từ chối ngay cả khi bản duyệt cũ còn hạn. Cấp lại cần revision mới |
| Khác dự án, Target, revision, Scope hoặc địa chỉ so với bản duyệt | Từ chối. Không tự đổi sang phiên bản mới, không ghép quyền giữa hai phiên bản |
| `validFrom >= expiresAt` hoặc `now < validFrom` | Khoảng thời gian sai hoặc chưa có hiệu lực |
| `now >= expiresAt` | Hết hạn kể từ đúng thời điểm kết thúc |
| `validFrom <= now < expiresAt`, đúng phiên bản, APPROVED và đủ quyền | Có thể lập chính sách cho phiên sau khi kiểm tra các giới hạn của Engine |
| Hết hạn, bị thu hồi, thay phiên bản hoặc mất khả năng xác minh giữa phiên | Ngừng cho phép request tiếp theo, giữ cleanup và bằng chứng đã có. Không tự chuyển sang Scope mới |

Quyết định phải được kiểm tra lại trước khi chuyển tiếp trong thiết kế runtime tương lai. Cách truyền tín hiệu thu hồi vào môi trường cô lập cần được duyệt riêng. Nếu không bảo đảm được độ mới của quyền, không mở luồng lab.

### Execution Policy

`ExecutionPolicy` là dữ liệu nội bộ do Engine lập cho **một** phiên sau khi xác minh. Ví dụ tại 08:10 UTC, trước khi nguồn ghi nhận thu hồi, dùng bản `ApprovedScope` ở trên làm trường `scope`.

| Trường | Nguồn và ví dụ giả |
|---|---|
| `runId` | Portal liên kết thao tác Run Test, ví dụ `run-demo-01`. Không tự bảo đảm chống chạy trùng |
| `executionId` | UUID v4 duy nhất do Service cấp. Runner và Normalizer dùng lại ID này |
| `subjectId` | Định danh nội bộ của chủ thể đã xác thực, ví dụ `actor-demo`. Không lấy danh tính từ Collection |
| `scope` | Bản chụp độc lập của đúng `ApprovedScope`, chỉ có một nguồn route và origin. Bản chụp không duy trì quyền sau thu hồi |
| `limits` | Engine giới hạn `maxRequests`, `requestTimeoutMs`, `executionTimeoutMs`. Ví dụ 2 request, 5.000 ms mỗi request và 15.000 ms cả lô |

Các giới hạn phải là số nguyên dương và không vượt trần tương ứng trong [plan.ts](../src/isolation/plan.ts) (256, 10.000 ms và 90.000 ms). Timeout mỗi request không vượt timeout lô. Áp dụng giới hạn chặt hơn nếu quyền chủ thể hoặc thời hạn còn lại ngắn hơn. Thời gian chờ HTTP của Service là giới hạn riêng.

Không đưa khóa, token, cookie, dữ liệu đăng nhập, mã JavaScript hoặc tham số mở mạng vào các kiểu này. Không xuất Policy hay bản duyệt vào báo cáo. Chỉ dùng kết quả qua Sanitizer hiện hành.

## 3. Tương thích và điểm cần chốt

- Giữ nguyên [TestingScope](../src/types/scope.types.ts), [profile mock](../src/isolation/contract.ts), `defaultScope`, `runNewman()` và `ExecutionResult`. Không tách các cặp thành ba danh sách của TestingScope vì có thể tạo tổ hợp quyền chưa duyệt. Quy tắc path chính xác của mô hình mới không đổi cách khớp prefix của mock.
- Kế hoạch mở rộng sẽ kiểm tra cùng một bản duyệt ở preflight và runtime, giữ giới hạn đầu vào, mã request một lần, bằng chứng phía nhận và cleanup. Việc lập Policy không cấp kết nối mạng. Các biến `url`, `url_mail` và thông tin tự khai trong HTTP không được ghi đè đích đã duyệt.
- **Cần chốt với Cặp 1 và chủ sở hữu lab** về định dạng ID, nguồn cấp và thu hồi quyền, xác thực dịch vụ và chủ thể, ràng buộc phiên bản input, cửa sổ hiệu lực, quy tắc query và path động, xử lý lặp `runId`, mất kết nối, lưu báo cáo và hợp đồng HTTP nội bộ. Chưa chốt endpoint hay mã lỗi v2.
- **Cần phê duyệt riêng** cho Target Connector, giới hạn địa chỉ và cổng, DNS, TLS, cơ chế xác nhận phía nhận và môi trường lab. Runner và Gateway vẫn cô lập. Không có Host Network hoặc fallback về host.

## 4. Đọc bản hiện hành trong thử nghiệm GĐ 10.2

[TrustedApprovalSource](../src/types/approval-source.types.ts) chỉ có `readCurrent(reference)` trả về `Promise<ApprovalLookup>`. [Bộ dữ liệu mẫu](../tests/fixtures/approved-targets.ts) có hai dự án cố ý trùng targetId, scopeId và revision. [Nguồn giả](../tests/fixtures/mock-approval-source.ts) chỉ dùng bộ nhớ của từng ca. Không cần tài khoản, DNS, HTTP, Docker hoặc đồng hồ hệ thống.

1. Bộ kiểm thử tạo nguồn từ một bản chụp gồm danh sách Target và Scope hiện hành. Chỉ bộ kiểm thử giữ `replaceSnapshot` để thay cả hai danh sách hoặc mô phỏng mất nguồn bằng `null`. Không có thao tác ghi trên interface đọc.
2. Nguồn chỉ nhận đúng năm trường chuỗi của ScopeReference. Dữ liệu có thêm `status`, `baseUrl`, `routes` hoặc trường tự khai khác bị từ chối ngay cả khi các ID đúng. Quy tắc cấu trúc và chuẩn hóa Target chi tiết thuộc 10.3.
3. Tìm Target theo cặp projectId và targetId, tìm Scope theo cùng cặp và scopeId. Kiểm tra số bản hiện hành trước khi so revision, không chọn theo thứ tự mảng hoặc lấy revision lớn nhất.
4. Đối chiếu revision của Target và Scope với nhau và với tham chiếu. Với bản duyệt, kiểm tra thêm địa chỉ Target. Sao chép sâu khi nạp, thay và trả dữ liệu, kể cả các route lồng nhau. Lần đọc mới luôn dùng bản công bố hiện tại.

| `ApprovalLookup.status` | Ý nghĩa và dữ liệu trả về |
|---|---|
| `FOUND` | Có đúng Target và ApprovedScope khớp, trả hai bản sao. Chưa xét quyền chủ thể, thời hạn hay quyền gửi request |
| `REVOKED` | Phiên bản tham chiếu đã bị thu hồi. Chỉ trả bản ghi thu hồi, không có Target hoặc route thực thi |
| `INVALID_REFERENCE` | Tham chiếu sai cấu trúc hoặc có trường ngoài hợp đồng |
| `NOT_FOUND` | Không có Target hoặc Scope tương ứng |
| `CONFLICT` | Nhiều bản cùng hiện hành, kể cả duyệt và thu hồi đồng thời, hoặc bản duyệt mâu thuẫn với Target |
| `REVISION_MISMATCH` | Tham chiếu sai phiên bản Target hoặc Scope. Không tự cấp bản mới |
| `UNAVAILABLE` | Mất nguồn. Không dùng lại kết quả đọc trước |

Năm trạng thái lỗi chỉ mang mã. Đây là trạng thái đọc nội bộ, không thay đổi mã HTTP. Bộ giả lập chỉ mô phỏng dữ liệu hiện hành do test kiểm soát. Nguồn thật phải có cơ chế xác minh danh tính bên công bố, tính toàn vẹn, độ mới và lịch sử thu hồi được phê duyệt riêng.

## 5. Target Validator ngoại tuyến · GĐ 10.3

[validateTarget](../src/validators/target.validator.ts) nhận `input: unknown` và một `TrustedApprovalSource` do bên gọi nội bộ cung cấp. Chỉ bộ kiểm thử truyền [nguồn giả](../tests/fixtures/mock-approval-source.ts). API mock không gọi hàm này. Validator không thực hiện DNS, HTTP hoặc đọc cấu hình môi trường.

Ví dụ đối số `input` ghép hai bản ghi ở mục 2, khớp dữ liệu mẫu của dự án đầu tiên.

```json
{
  "target": {
    "projectId": "demo-project",
    "targetId": "demo-api",
    "targetRevision": "2",
    "baseUrl": "http://127.0.0.1:30080"
  },
  "scopeReference": {
    "projectId": "demo-project",
    "targetId": "demo-api",
    "targetRevision": "2",
    "scopeId": "demo-scope",
    "scopeRevision": "7"
  }
}
```

1. [strictBoundedJson](../src/validators/input-limits.ts) kiểm tra trước khi đọc trường và tạo bản sao độc lập. Giới hạn mỗi phía (input và phản hồi nguồn) là 2 MiB JSON gọn, độ sâu 64 và 50.000 nút. Từ chối dữ liệu vòng, getter, proxy và thuộc tính ẩn. Zod kiểm tra đúng các khóa bắt buộc. ID và revision phân biệt hoa thường, không rỗng, không có khoảng trắng ở hai biên hoặc ký tự điều khiển C0/C1 và DEL.
2. Dùng [isStaticHttpUrl](../src/validators/postman-url.validator.ts) và giới hạn 8 KiB, sau đó yêu cầu chuỗi khớp từng ký tự với `URL.origin`. Chỉ nhận HTTP(S) chuẩn. Nếu ghi cổng, giá trị phải từ 1 đến 65535, không ghi cổng mặc định hay số 0 ở đầu. IPv4 phải đủ bốn phần thập phân. IPv6 phải ở dạng chuẩn trong ngoặc vuông. Tên host ASCII dài tối đa 253 ký tự, mỗi nhãn 1–63 ký tự gồm chữ thường, số và dấu gạch ngang ở giữa. Không nhận dấu chấm cuối. Ví dụ `https://demo.test` đúng cú pháp, `https://demo.test/` và `https://demo.test:443` không đúng dạng chuẩn đã chọn.
3. So sánh `projectId`, `targetId` và `targetRevision` giữa hai object trước khi gọi nguồn. Truyền một bản sao của năm trường tham chiếu vào `readCurrent` đúng một lần. Không chuyển địa chỉ do người gọi đề xuất cho nguồn phê duyệt.
4. Kiểm tra cấu trúc phản hồi kể cả khi có trạng thái FOUND. Đối chiếu ba trường Target ở cả hai bản nguồn, `scopeId` và `scopeRevision` của Scope, cùng `baseUrl` ở cả ba nơi. Nếu chỉ đổi địa chỉ trong ví dụ sang `http://127.0.0.1:30082` mà bản duyệt vẫn giữ cổng cũ, kết quả là `{"valid":false,"code":"BASE_URL_MISMATCH"}`.

Hàm trả `Promise<TargetValidationResult>`. Kết quả `{"valid":true}` chỉ xác nhận cấu trúc và tính nhất quán tại lần đọc. Trường hợp còn lại chỉ có `valid: false` và `code`, không phản chiếu ID, URL, bản ghi hoặc lỗi gốc.

| Mã nội bộ | Điều kiện |
|---|---|
| `INVALID_INPUT` | Sai dạng JSON, ngân sách, schema, ID hoặc origin của input |
| `REFERENCE_MISMATCH` | Target và ScopeReference khác nhau ở projectId, targetId hoặc targetRevision |
| `INVALID_SOURCE_RECORD` | Phản hồi nguồn sai cấu trúc, vượt giới hạn hoặc trạng thái lạ |
| `APPROVAL_MISMATCH` | Bản FOUND đúng cấu trúc nhưng khác định danh hay phiên bản |
| `BASE_URL_MISMATCH` | Origin không khớp giữa Target đề xuất, Target hiện hành và Scope đã duyệt |
| `INVALID_REFERENCE`, `NOT_FOUND`, `CONFLICT`, `REVISION_MISMATCH`, `REVOKED`, `UNAVAILABLE` | Giữ mã từ nguồn. Nếu đọc nguồn phát sinh exception thì trả `UNAVAILABLE` |

Chỉ kiểm tra hình dạng các trường thời gian và route trong bản duyệt. Quyền của chủ thể, thời điểm hiệu lực và quyền gửi từng request thuộc 10.4. Việc phát hiện thay đổi địa chỉ dựa trên bản hiện hành độc lập. Nếu chính nguồn thay đồng thời cả hai bản cùng revision thì cần lịch sử đáng tin cậy để phát hiện. Một lần đọc không thể chứng minh lịch sử đó.

## 6. Scope Policy Validator ngoại tuyến · GĐ 10.4

[validateScopePolicy](../src/validators/scope-policy.validator.ts) nhận hai đối số nội bộ. Hàm không tạo phiên, gọi Runner, kết nối Target hay cập nhật Gateway. Hợp đồng `ExecutionPolicy`, `ApprovedScope`, `ScopeReference` và `TrustedApprovalSource` giữ nguyên.

### Dữ liệu cần xét

`input: unknown` phải có đúng ba trường dưới đây. Đây là dữ liệu để kiểm tra một Policy do Engine dự kiến dùng. Không dùng làm HTTP body.

| Trường | Nội dung |
|---|---|
| `scopeReference` | Đúng năm trường của tham chiếu ở mục 2 |
| `policy` | `ExecutionPolicy` với `runId`, `executionId` UUID v4, `subjectId`, `scope` và `limits`. Kiểm tra định dạng không chứng minh ai cấp ID hay phiên có duy nhất hay không |
| `requests` | 1–256 phần tử dạng `{ target: Target, method, path }`. Mỗi phần tử mang đủ định danh, revision và origin để phát hiện việc trộn Target. Mỗi lần lặp một request đều tính vào hạn mức |

Ví dụ TypeScript với `target`, `scopeReference`, `scope` lần lượt là ba mẫu JSON đầu tiên ở mục 2.

```ts
const input = {
  scopeReference,
  policy: {
    runId: "run-demo-01",
    executionId: "ed34dace-14d0-4933-af85-b7e260b367bf",
    subjectId: "actor-demo",
    scope,
    limits: { maxRequests: 2, requestTimeoutMs: 5000, executionTimeoutMs: 15000 },
  },
  requests: [
    { target, method: "GET", path: "/api/demo" },
    { target, method: "POST", path: "/api/sample" },
  ],
};
```

### Bằng chứng độc lập

`context: ScopePolicyContext` do mã tin cậy của Engine cung cấp. `subjectId` trong Policy cần đối chiếu, không đủ để xác thực chủ thể. `TrustedApprovalSource` chỉ biết Target và Scope nên không thể tự xác nhận quyền của chủ thể.

- `source` cung cấp bản hiện hành qua `readCurrent(reference)`. Mỗi lần xét hợp lệ về cấu trúc và khóa Target đọc đúng một lần. [readValidatedScope](../src/validators/target.validator.ts) dùng chung bước đối chiếu của GĐ 10.3. Không gọi `validateTarget` rồi đọc nguồn lần thứ hai.
- `readSubjectGrant()` là hàm đồng bộ gắn với chủ thể đã được xác minh bên ngoài validator. Hàm không nhận ID từ input. Chỉ trả quyền chạy hiện hành của chủ thể này hoặc `null`. Bằng chứng dùng lại các trường của `ScopeReference`, `subjectId`, `validFrom`, `expiresAt` và `limits`. Mọi khóa đều bắt buộc. Quyền khớp đúng năm trường tham chiếu, kể cả hai revision. Thiếu, sai, hết hạn hoặc không đọc được đều từ chối.
- `now()` trả mili giây Unix nguyên trong miền thời gian của JavaScript. Lấy thời điểm sau khi đọc nguồn. Bài thử có thể đổi giờ giữa hai lần gọi, không cần thay đồng hồ hệ thống.

Ví dụ bằng chứng giả do **bộ kiểm thử** giữ riêng. Đặt giờ tại `2026-12-18T08:10:00.000Z`. Nguồn mock công bố bản APPROVED ở mục 2.

```json
{
  "subjectId": "actor-demo",
  "projectId": "demo-project",
  "targetId": "demo-api",
  "targetRevision": "2",
  "scopeId": "demo-scope",
  "scopeRevision": "7",
  "validFrom": "2026-01-01T00:00:00.000Z",
  "expiresAt": "2027-01-01T00:00:00.000Z",
  "limits": { "maxRequests": 256, "requestTimeoutMs": 10000, "executionTimeoutMs": 90000 }
}
```

Không lấy `context` hoặc bằng chứng từ Portal. Chỉ có [bài thử trong bộ nhớ](../tests/e2e/test-scope-policy-validator.ts) mô phỏng vai trò này. Chưa có cơ chế xác thực production, bảo đảm nguyên tử giữa hai nguồn hoặc bằng chứng về lịch sử cấp lại quyền.

### Quy tắc và kết quả

```mermaid
flowchart TD
    I[Tham chiếu, Policy và lô request] --> J[Kiểm tra JSON và schema]
    J --> T[Đối chiếu Target và tham chiếu]
    S[Nguồn phê duyệt hiện hành] -->|Một lần đọc| T
    T --> P[Đối chiếu toàn bộ Scope của Policy]
    P --> A[Kiểm tra chủ thể và quyền theo phiên bản]
    G[Bằng chứng độc lập của Engine] --> A
    A --> R[Kiểm tra mọi route và từng request]
    R --> L[Kiểm tra hai thời hạn và hạn mức]
    C[Đồng hồ Engine] --> L
    L --> V[Đạt tại thời điểm xét]
    D[Lỗi ở bất kỳ bước nào] --> F[Từ chối cả lô bằng mã cố định]
```

1. Xác minh JSON và sao chép riêng từng đầu vào, phản hồi nguồn và bằng chứng quyền theo ngân sách mục 5. Dùng schema chặt ở mọi cấp. Đối chiếu Target đầu với tham chiếu và nguồn. So khớp toàn bộ `policy.scope` với bản hiện hành kể cả thời gian và thứ tự route. Không sửa hoặc tự nâng revision.
2. Kiểm tra chủ thể, quyền gắn với đúng tham chiếu và trần do Engine quy định. Từ chối cả bản nếu bất kỳ route nào sai hoặc có cặp trùng. Hai method khác nhau có thể cùng dùng một path nếu được duyệt riêng.
3. Chỉ nhận `/` hoặc các segment tĩnh không rỗng sau `/`, gồm `A–Z`, `a–z`, `0–9` và `._~-`. Loại `.` và `..` nguyên segment, dấu gạch cuối ngoài đường dẫn gốc, dấu phân cách lặp, wildcard, biến, mã hóa, query và fragment. Origin cộng path tối đa 8 KiB UTF-8. Không chuẩn hóa path, không đổi hoa thường, không khớp tiền tố. Mỗi request phải giữ nguyên Target và khớp cả cặp method, path. Một request sai làm cả lô bị từ chối.
4. Xét cả hai cửa sổ `[validFrom, expiresAt)` theo UTC chuẩn. Hạn mức Policy không vượt quyền chủ thể, quyền không vượt trần Engine. Số request thực tế không vượt `maxRequests`. Timeout lô phải nằm trọn trong thời gian còn lại ngắn hơn của Scope và quyền chủ thể. Nếu vượt thì từ chối, không tự thay giá trị.
5. `Promise<ScopePolicyValidationResult>` chỉ trả `{"valid":true}` hoặc `{"valid":false,"code":"…"}`. Không trả bản duyệt, quyền, dữ liệu request hoặc nguyên nhân thô. Kết quả có giá trị tại lần đánh giá. Không dùng làm quyền chuyển tiếp, không lưu quyết định cho lần sau.

| Ví dụ với dữ liệu trên | Kết quả |
|---|---|
| Hai request mẫu lúc 08:10 UTC | `valid: true` |
| Đổi riêng method thành `POST /api/demo` hoặc đổi thành `GET /api/sample` | `ROUTE_DENIED` |
| Lúc 08:59:59 UTC với timeout lô 15 giây | `INVALID_LIMITS` vì chỉ còn một giây |
| Lúc 09:00 UTC ngày 18/12/2026 | `EXPIRED` |
| Nguồn thay bằng bản REVOKED ở mục 2 | `REVOKED` ngay cả khi đồng hồ đang ở 08:10 UTC |

Mã lỗi nội bộ dùng lại các mã ở mục 5, gồm `INVALID_INPUT` cho sai schema Policy, số request ngoài 1–256 hoặc khóa tự khai và `INVALID_SOURCE_RECORD` cho phản hồi sai schema. Ví dụ, method ngoài năm giá trị hỗ trợ bị từ chối ngay khi kiểm tra schema. Method hợp lệ nhưng không đi cùng path đã duyệt bị từ chối tại bước xét route. Khi có nhiều lỗi, trả mã của bước dừng đầu tiên. Các mã bổ sung dưới đây không thay đổi mã HTTP hiện hành.

| Mã | Điều kiện |
|---|---|
| `SCOPE_MISMATCH` | Bản chụp trong Policy khác bản hiện hành |
| `SUBJECT_DENIED` | Thiếu bằng chứng chủ thể hoặc bằng chứng sai, hết hiệu lực, vượt trần, không khớp tham chiếu |
| `INVALID_ROUTES` | Bản duyệt có cặp trùng hoặc path không được hỗ trợ |
| `ROUTE_DENIED` | Có request khác Target đã đối chiếu hoặc cặp method và path chưa duyệt |
| `INVALID_WINDOW` | Mốc của Scope sai dạng, ngày không tồn tại hoặc khoảng không tăng |
| `CLOCK_UNAVAILABLE` | Không đọc được thời gian hợp lệ |
| `NOT_YET_VALID`, `EXPIRED` | Scope chưa bắt đầu hoặc đã hết hiệu lực |
| `INVALID_LIMITS` | Hạn mức số của Policy sai, vượt quyền, số request vượt Policy hoặc không còn đủ thời gian |

## 7. Danh mục kiểm thử 10.2–10.4

Chạy [TC-TS-01–06](../tests/e2e/test-approval-source.ts) bằng `npm run test:suite -- approval-source`, [TC-TV-01–07](../tests/e2e/test-target-validator.ts) bằng `npm run test:suite -- target-validator` và [TC-SP-01–11](../tests/e2e/test-scope-policy-validator.ts) bằng `npm run test:suite -- scope-policy-validator`. Dùng dữ liệu giả, mốc thời gian cố định, không tra DNS hoặc gửi HTTP. Xem [tiến độ](PROGRESS.md) để phân biệt kết quả với kỳ vọng.

| Mã | Giai đoạn | Đầu vào và kết quả mong đợi |
|---|---|---|
| TC-TS-01 | 10.2 | Nguồn giả trả đúng một bản hiện hành theo dự án, Target và Scope đã đăng ký |
| TC-TS-02 | 10.2 | Hai dự án dùng trùng ID cục bộ vẫn lấy đúng bản thuộc dự án |
| TC-TS-03 | 10.2 | Nguồn không có bản, không sẵn sàng hoặc trả nhiều bản hiện hành thì không chọn bản mặc định |
| TC-TS-04 | 10.2 | Dữ liệu tự khai APPROVED từ Portal không thay thế nguồn tin cậy |
| TC-TS-05 | 10.2 | Sửa bản trả về hoặc dữ liệu phiên trước không làm đổi bản gốc hay lần đọc sau |
| TC-TS-06 | 10.2 | Sau cập nhật phiên bản hoặc thu hồi, đọc lại thấy trạng thái mới, không dùng bản cache cũ |
| TC-TV-01 | 10.3 | Target mẫu và tham chiếu đúng schema được chấp nhận ở bước kiểm tra cấu trúc |
| TC-TV-02 | 10.3 | ID hoặc revision thiếu, rỗng, sai kiểu, thừa khoảng trắng hoặc khóa ngoài hợp đồng bị từ chối |
| TC-TV-03 | 10.3 | Origin sai giao thức, host, cổng hoặc dạng chuẩn bị từ chối |
| TC-TV-04 | 10.3 | Origin có thông tin xác thực, path, query hoặc fragment bị từ chối, không phản chiếu dữ liệu |
| TC-TV-05 | 10.3 | Đổi địa chỉ nhưng giữ nguyên Target và revision không khớp bản duyệt |
| TC-TV-06 | 10.3 | Sai project, target hoặc targetRevision đều bị từ chối, kể cả khi địa chỉ giống nhau |
| TC-TV-07 | 10.3 | Dữ liệu quá giới hạn, JSON vòng hoặc getter bị từ chối an toàn, không làm đổi nguồn |
| TC-SP-01 | 10.4 | Chủ thể đúng quyền, bản hiện hành và route chính xác được chấp nhận để xét Policy |
| TC-SP-02 | 10.4 | Thiếu quyền chủ thể hoặc quyền thuộc dự án khác bị từ chối dù Scope hợp lệ |
| TC-SP-03 | 10.4 | Thiếu duyệt, trạng thái lạ, bản bị thu hồi hoặc xung đột duyệt và thu hồi đều bị từ chối |
| TC-SP-04 | 10.4 | Trước thời điểm bắt đầu bị từ chối, đúng lúc bắt đầu được xét, đúng lúc hết hạn và sau đó bị từ chối |
| TC-SP-05 | 10.4 | Thời điểm sai dạng, không tồn tại, cửa sổ rỗng hoặc đảo ngược bị từ chối |
| TC-SP-06 | 10.4 | Sai scopeId hoặc scopeRevision bị từ chối, không tự nâng hoặc hạ phiên bản |
| TC-SP-07 | 10.4 | Không ghép method của route này với path của route khác hoặc quyền Target mail |
| TC-SP-08 | 10.4 | Không khớp ngầm path con, path khác hoa thường, wildcard, path mơ hồ, query hoặc fragment |
| TC-SP-09 | 10.4 | Danh sách route rỗng, trùng, sai method hoặc trường không được phép bị từ chối cả bản |
| TC-SP-10 | 10.4 | Khi đánh giá lại sau thu hồi, đổi revision hoặc hết hạn, quyết định cũ không còn hiệu lực |
| TC-SP-11 | 10.4 | Hạn mức không dương, không nguyên, vượt trần hoặc timeout request lớn hơn timeout lô bị từ chối |

Các ca 10.4 chỉ đánh giá dữ liệu và quyết định ngoại tuyến. Kiểm chứng việc Gateway thực sự chặn chuyển tiếp, bằng chứng Backend và cleanup thuộc bước tích hợp sau.

## 8. Input Integration

[validateIntegratedInput(input, context)](../src/validators/input-integration.validator.ts) kiểm tra toàn bộ Collection trong bộ nhớ. Không đọc đường dẫn file, phân giải DNS, gọi mạng, chạy Newman hoặc tạo Execution Plan. Không gắn hàm này vào [Execution API mock](API-CONTRACT.md).

### Đầu vào nội bộ

`input: unknown` chỉ có ba khóa. Mẫu dưới đây dùng hai route và thời gian của mục 6. Biến `part` lấy giá trị `demo` từ Environment, `verb` lấy giá trị `GET` từ Collection. Engine gán `url` riêng.

```json
{
  "scopeReference": {
    "projectId": "demo-project",
    "targetId": "demo-api",
    "targetRevision": "2",
    "scopeId": "demo-scope",
    "scopeRevision": "7"
  },
  "collection": {
    "info": { "name": "Demo" },
    "variable": [
      { "key": "part", "value": "old" },
      { "key": "verb", "value": "GET" }
    ],
    "item": [
      {
        "name": "A",
        "request": { "method": "{{verb}}", "url": "{{url}}/api/{{part}}" }
      },
      {
        "name": "B",
        "request": { "method": "POST", "url": "{{url}}/api/sample" }
      }
    ]
  },
  "environment": { "values": [{ "key": "part", "value": "demo" }] }
}
```

`context: InputIntegrationContext` do Engine cấp gồm `policy` theo `ExecutionPolicy` ở mục 6, `source`, `readSubjectGrant()` và `now()`. Không đặt các giá trị này trong input. Bộ thử dùng [fixture tổng hợp](../tests/fixtures/integrated-input.ts). Thay đổi ScopeReference không tự cấp quyền. Đối chiếu định danh, phiên bản và bản chụp với nguồn có thẩm quyền vẫn bắt buộc.

### Luồng kiểm tra

```mermaid
flowchart TD
    A[Collection, Environment và ScopeReference] --> B[Ngân sách JSON và schema Postman]
    C[Policy nội bộ] --> D[Kiểm tra Policy và gán biến url]
    B --> D
    D --> E[Duyệt từng folder, kiểm tra tính năng tĩnh]
    E --> F[Thay biến trong method và URL một lượt]
    F --> G[So sánh raw, thành phần URL và origin chuẩn]
    G --> H[Xét một lô qua validateScopePolicy]
    I[Nguồn duyệt, quyền chủ thể và đồng hồ] --> H
    H --> J[Chỉ trả quyết định chung]
```

1. Dùng `strictBoundedJson` cho input và Policy. Mỗi phần tối đa 2 MiB JSON gọn, sâu 64, tối đa 50.000 nút. Từ chối vòng tham chiếu, getter, proxy và trường ngoài schema gốc. Dùng lại `collectionSchema` và `environmentSchema` để kiểm tra cấu trúc, URL và tối đa 16 cấp folder. Metadata Postman được phép giữ dưới dạng dữ liệu, không cấp quyền.
2. Từ chối khai báo `url` hoặc `url_mail` trong biến Collection, Environment, folder, item và URL, kể cả giá trị trùng hay bị tắt. So tên bảo vệ sau khi bỏ khoảng trắng biên và không phân biệt hoa thường. Tên biến khi phân giải vẫn phân biệt hoa thường. `{{url}}` lấy origin từ Policy cần đối chiếu. Không gán `{{url_mail}}` vì Target mail cần quyền riêng.
3. [Variable Resolver](../src/utils/variable-resolver.ts) ưu tiên Environment hơn Collection. Trong cùng nguồn, giá trị hợp lệ bật cuối cùng thắng. Bỏ qua biến bị tắt và null. Object hay mảng không thay thế được biến tĩnh và che giá trị trước. Chỉ thay một lượt trong method và URL. Không hỗ trợ nguồn biến cục bộ, biến động, script, proxy, chứng thư hay auth ngoài `noauth`. Giữ header tĩnh trong danh sách của Engine và body raw tĩnh theo schema hiện hành. Bỏ qua header và body đã tắt.
4. Kiểm tra URL tối đa 8 KiB trước và sau phân giải. Nếu URL có cấu trúc, kiểm tra `raw` khớp trước và sau thay biến. Khi host chứa cả giao thức, host và cổng đã phân giải chỉ được biểu diễn origin. Dùng `URL.parse` và so sánh nguyên chuỗi với origin chuẩn hoặc origin cộng pathname. Origin đứng riêng tương ứng path `/`, vẫn cần duyệt cặp cụ thể. Không bỏ qua credentials, query hay fragment, kể cả dấu phân cách rỗng. Từng origin phải bằng `policy.scope.baseUrl`.
5. Chỉ gửi danh sách nội bộ gồm Target, method và path sang [Scope Policy Validator](../src/validators/scope-policy.validator.ts). Giữ nguyên chữ hoa thường của method. Không dùng quy tắc prefix của `TestingScope` mock. Dừng sớm nếu input sai. Nếu tới bước tra cứu, xét cả lô với đúng một lần đọc bản hiện hành. Áp dụng điều kiện và trần ở mục 6, kể cả ngân sách JSON của dữ liệu sau phân giải.

### Kết quả, ví dụ và mã lỗi

`Promise<InputIntegrationResult>` chỉ trả `{"valid":true}` hoặc `{"valid":false,"code":"…"}`. Không trả một phần lô, URL, dữ liệu Postman, Policy hay lỗi gốc. Dùng lại 20 mã ở mục 5–6 và thêm 4 mã dưới đây.

| Mã mới | Khi nào từ chối |
|---|---|
| `PROTECTED_TARGET_VARIABLE` | Có khai báo biến Target được bảo vệ |
| `UNSUPPORTED_FEATURE` | Tính năng ngoài phạm vi tĩnh, biến cục bộ, tùy chọn định tuyến hoặc trường điều khiển bị cấm |
| `UNRESOLVED_VARIABLE` | Method hoặc URL còn placeholder, kể cả khi bộ phân giải giữ nguyên biến do vượt ngân sách thay thế |
| `INVALID_URL` | URL sau phân giải quá dài, mơ hồ, không chuẩn hoặc lệch cấu trúc |

| Thay đổi độc lập với mẫu trên tại 08:10 UTC | Kết quả |
|---|---|
| Giữ nguyên | `valid: true` |
| Thêm `{"key":"url","value":"https://other.test"}` vào `environment.values` | `PROTECTED_TARGET_VARIABLE` |
| Đổi URL thứ hai thành `https://other.test/api/sample` | `BASE_URL_MISMATCH` |
| Đổi method thứ hai thành `GET` | `ROUTE_DENIED` cho cả lô |
| Thêm `policy` vào input | `INVALID_INPUT` |
| Giới hạn Policy chỉ còn một request | `INVALID_LIMITS` |

Quyết định chỉ có giá trị tại lần đánh giá. Khi cần kế hoạch, gọi trực tiếp hàm ở mục 9 với đầu vào và ngữ cảnh của Engine. Không truyền quyết định cũ hoặc tự phân giải lại dữ liệu sau khi nhận `valid: true`.

Chạy [TC-II-01–12](../tests/e2e/test-input-integration.ts) bằng `npm run test:suite -- input-integration`. [Nhật ký](PROGRESS.md) ghi kết quả từng nhóm và phân biệt các bộ đã chạy với số ca dự kiến.

## 9. Execution Plan

[createExecutionPlan(input, context)](../src/services/execution-plan.ts) dùng cùng hai đối số như mục 8. Chỉ Engine cung cấp `context`. Hàm trả `Promise<ExecutionPlanResult>` với một trong hai dạng sau.

| Kết quả | Nội dung |
|---|---|
| `{ valid: true, plan: ExecutionPlan }` | Bản chụp [Policy và danh sách tuyến](../src/types/execution-policy.types.ts) bất biến trong bộ nhớ của Engine |
| `{ valid: false, code }` | Một mã cố định từ mục 5, 6 hoặc 8. Nếu gặp ngoại lệ khi lập kế hoạch, hàm trả `UNAVAILABLE`. Không có plan từng phần, dữ liệu đầu vào hoặc exception |

### Từ đầu vào đến kế hoạch

`validateIntegratedInput` vẫn chỉ trả quyết định GĐ 10.5. Hai điểm vào dùng chung [readValidatedInput](../src/validators/input-integration.validator.ts) để mỗi lần lập plan chỉ phân giải một lượt và đọc bản phê duyệt tối đa một lần. Bước nội bộ này giữ riêng Policy và lô request trước khi chờ nguồn. Chỉ khi GĐ 10.4 chấp nhận toàn lô, hàm lập plan mới nhận lại chính các bản sao đã xét. Hàm không nhận cờ hợp lệ, Policy trong input, danh sách tuyến do người gọi dựng sẵn hoặc lựa chọn profile.

```mermaid
flowchart TD
    I[Input mục 8 + context của Engine] --> V[readValidatedInput]
    V --> R[Kiểm tra, phân giải và giữ thứ tự]
    R --> S[validateScopePolicy cho toàn lô]
    A[Nguồn duyệt, quyền và giờ hiện hành] --> S
    S -->|Đạt| B[Bản sao Policy và các tuyến đã xét]
    B --> P[Chọn trường, đánh số và đóng băng từng cấp]
    P --> O[Đánh dấu bản gốc và trả plan nội bộ]
    F[Lỗi ở bất kỳ bước nào] --> D[Chỉ trả mã lỗi]
```

- `plan.policy` giữ `runId`, `executionId`, `subjectId`, `scope` và `limits` của một phiên. `scope` là bản đầy đủ đã đối chiếu với nguồn, gồm Project, Target, cả hai revision, origin, trạng thái, thời gian và danh sách route. Không cấp thêm ID hoặc chuyển sang `TestingScope`. Không chọn hay ghép các profile Docker.
- `plan.requests` duyệt lần lượt từ đầu tới cuối mỗi thư mục, đi hết thư mục con trước khi sang phần tử kế tiếp. Đánh `index` từ 0, giữ mọi lần lặp. Thứ tự này có thể khác `scope.routes`. Chỉ các request đã xét mới có trong kế hoạch, kể cả khi Scope còn cho phép tuyến khác.
- `method` và `path` là cặp đã phân giải. `origin` lấy từ Target đã đối chiếu. `query` có kiểu chuỗi rỗng duy nhất. URL có query, kể cả dấu `?` cuối, bị từ chối trước khi lập plan. Không cắt query để tạo đường dẫn khớp. Không giữ Collection, Environment, biến, tên request, header, body, script, bằng chứng quyền chủ thể hoặc khóa phiên Docker.
- Mỗi request tính vào hạn mức, kể cả yêu cầu trùng nhau. Dùng nguyên giới hạn JSON và URL mục 8, trần 256 request, 10.000 ms mỗi request và 90.000 ms cả lô, cùng điều kiện chặt hơn của Policy, chủ thể và thời gian còn hiệu lực ở mục 6. Vượt hạn mức thì từ chối cả lô. GĐ 10.6 kiểm tra giá trị timeout, chưa chạy bộ đếm giờ thực thi.

Với input mục 8 và context mẫu mục 6, `plan.policy` bằng Policy mẫu về nội dung. `plan.requests` có dạng sau.

```json
[
  { "index": 0, "method": "GET", "origin": "http://127.0.0.1:30080", "path": "/api/demo", "query": "" },
  { "index": 1, "method": "POST", "origin": "http://127.0.0.1:30080", "path": "/api/sample", "query": "" }
]
```

### Tính toàn vẹn và giới hạn

`Object.freeze` khóa plan, Policy, Scope, limits, hai mảng cùng từng phần tử. Dữ liệu nguồn vẫn độc lập. `isExecutionPlan(value)` kiểm tra đúng đối tượng đã tạo bằng `WeakSet` riêng của module. Bản sao JSON, bản đã đảo thứ tự, proxy và object tự khai đều không được nhận diện. Muốn đổi thứ tự phải xét lại đầu vào. Không ghi plan vào log, báo cáo hoặc HTTP.

Dấu nhận diện chỉ có ý nghĩa trong cùng phiên bản module đang chạy. Dấu vẫn nhận diện được plan cũ sau thu hồi vì nó chỉ chứng minh xuất xứ. Không dùng nó thay cho kiểm tra quyền hiện hành, chống phát lại, xác nhận tính duy nhất của executionId hoặc xác thực dữ liệu liên tiến trình. GĐ 10.6 không chuyển tiếp request, không xác nhận payload runtime và không thay đổi [kế hoạch Docker mock](../src/isolation/plan.ts). Mục 10 bổ sung một bước đăng ký riêng trong bộ nhớ.

Chạy [TC-EP-01–13](../tests/e2e/test-execution-plan.ts) bằng `npm run test:suite -- execution-plan`. Bộ này chỉ dùng dữ liệu tổng hợp và đồng hồ giả.

## 10. Runtime Policy Contract & Session Binding

GĐ 10.7.1 mô phỏng hai đầu đăng ký trong **cùng tiến trình**. [Host](../src/services/runtime-session.ts) giữ khóa riêng. [Hợp đồng thông điệp](../src/isolation/runtime-policy.ts) định nghĩa định dạng cho ba mục đích. Mục 10 mô tả REGISTER. Mục 11 mô tả VERIFY và DECISION. Không nhận thông điệp này qua HTTP, không chuyển cho Runner và không thay thế đăng ký Docker GĐ 5.

### Điều kiện lập phiên

- `bindRuntimeSession(plan, expected)` cần plan gốc và một `ExecutionPolicy` dự kiến mà Engine đã giữ độc lập trước khi lập plan. `expected` phải qua kiểm tra JSON, schema và so khớp sâu với `plan.policy`. Host đối chiếu `executionId`, `runId`, `subjectId`, `projectId`, `targetId`, `targetRevision`, `scopeId`, `scopeRevision`, cả origin, trạng thái, thời hạn, danh sách cặp method/path có thứ tự và giới hạn. Không chấp nhận truyền chính tham chiếu `plan.policy`. Chỉ bên gọi tin cậy đảm bảo xuất xứ của bản dự kiến. So sánh dữ liệu không thể chứng minh một bản sao khác tham chiếu đến từ nguồn độc lập.
- [Input Integration](../src/validators/input-integration.validator.ts) ghi nhận lô không có payload từ bản sao đã kiểm tra trước khi chờ nguồn. [Execution Plan](../src/services/execution-plan.ts) giữ dấu đó trong WeakSet riêng. Header có phần tử hoặc body khác null, kể cả bị tắt, đều loại lô khỏi đăng ký. Không thêm trường, lưu giá trị header, body hay đọc lại Collection. Bản sao JSON không có cả hai dấu.
- Chỉ xét các tuyến **đã có trong plan**. Mỗi tuyến phải là GET ở `http://127.0.0.1:30080`, path `/api` hoặc dưới `/api/` theo cú pháp tĩnh mục 6 và `query: ""`. Không nhận `profile` và không dùng `defaultScope`. Bản đầy đủ có POST ở mục 9 không đăng ký được. Lô chỉ dùng GET đã duyệt có thể đăng ký kể cả khi Scope còn tuyến khác. Không thêm các tuyến còn lại vào frame.
- Cửa sổ `validFrom`, `expiresAt` lấy từ Scope. Chỉ kiểm tra dạng UTC, khoảng tăng và độ dài đủ chứa timeout đã khai. Giữ nguyên giới hạn mục 6. Chưa đọc lại đồng hồ, nguồn hoặc quyền chủ thể khi đăng ký. Chưa tính deadline thực thi.

### Vòng đời và chống phát lại

`bindRuntimeSession` trả `null` nếu từ chối, nếu đạt thì trả handle bất biến với các thao tác dưới đây. Không xuất lỗi gốc. Ví dụ chỉ dùng bên trong Engine với fixture tổng hợp, `context` ở mục 8 và lô GET đủ điều kiện.

```ts
const expected = structuredClone(context.policy);
const result = await createExecutionPlan(input, context);
if (!result.valid) throw new Error("PLAN_REJECTED");
const session = bindRuntimeSession(result.plan, expected);
if (!session) throw new Error("SESSION_REJECTED");
try {
  const frame = session.issue();
  if (!frame || !session.register(frame)) throw new Error("REGISTRATION_REJECTED");
  // Chỉ xác nhận đăng ký ngoại tuyến.
} finally {
  session.close();
}
```

```mermaid
stateDiagram-v2
    [*] --> VERIFIED : giữ executionId và tạo frame
    VERIFIED --> PENDING : issue một lần
    PENDING --> REGISTERED : register đúng frame
    VERIFIED --> ABORTED : nhận trước khi phát
    PENDING --> ABORTED : phát lại hoặc frame sai
    REGISTERED --> ABORTED : phát hoặc đăng ký lại
    ABORTED --> CLOSED : close
    VERIFIED --> CLOSED : close
    PENDING --> CLOSED : close
    REGISTERED --> CLOSED : close
```

- Giữ chỗ đồng bộ theo `executionId` UUID v4 chữ thường, kể cả khi tạo lại plan mới. Một `runId` có thể có các execution khác nhau. Mỗi phiên có khóa mới, `sessionId`, challenge mô phỏng và mã riêng cho từng vị trí. `issue()` trả chuỗi đúng một lần, sau đó trả `null`. `register()` chỉ trả `true` khi frame hợp lệ trong trạng thái PENDING. Thao tác sai khiến phiên dừng, không cho thử lại. `close()` gọi lặp an toàn. Khi hủy hoặc đóng, xóa nội dung Buffer khóa và bỏ tham chiếu frame đang chờ.
- Sổ ID trong module host tối đa **4.096** mục, kể cả phiên đã hủy hoặc đóng. Khi đầy, từ chối phiên mới, không đẩy ID cũ ra khỏi sổ. Không chia sẻ sổ giữa module nạp riêng, worker hoặc tiến trình, không lưu bền qua khởi động lại. Đây là giới hạn của mô phỏng, chưa có chính sách lưu ID production.

### Cấu trúc thông điệp phiên bản 1

Một frame là JSON có đúng `message` và `integrityTag`. `GatewayPlanRegistration` là kiểu của `message` khi `kind` bằng REGISTER. Tất cả object dùng schema chặt. Giới hạn toàn frame 2 MiB UTF-8, tối đa 50.000 nút, độ sâu 64. ID phiên, execution và mã request là UUID v4 chữ thường. Challenge, nonce, binding, digest và tag là 64 ký tự hex chữ thường.

| Loại | Trường |
|---|---|
| Chung | `version: 1`, `kind`, `sessionId`, `challenge`, `executionId`, `planDigest` |
| REGISTER | Thêm `policyBinding`, `origin`, `validFrom`, `expiresAt`, `limits` và `routes`. Mỗi phần tử có `index` liên tiếp từ 0, `requestKey` không trùng, `method`, `origin`, `path`, `query`. Giữ nguyên thứ tự và lần lặp |
| VERIFY | Thêm `nonce` và `route` cùng cấu trúc một phần tử của `routes` |
| DECISION | Thêm `nonce`, `index`, `requestKey`, `decision` nhận ALLOW hoặc DENY. Thời hạn và trạng thái tiêu thụ do host giữ ở mục 11 |

### Biểu diễn và kiểm tra tính toàn vẹn

`J` là JSON gọn từ `JSON.stringify` của dữ liệu đã qua schema, sắp tăng dần tên khóa object ở từng cấp theo thứ tự mã UTF-16, giữ thứ tự mảng. Mã hóa UTF-8. Chỉ nhận chuỗi đúng biểu diễn này. Từ chối khóa lặp, khoảng trắng hoặc biểu diễn số khác dạng chuẩn. Các tiền tố dưới đây kết thúc bằng một byte LF (0x0A). Kết quả hàm băm ghi dạng hex chữ thường.

```text
policyBinding = HMAC-SHA-256(K, "vnpt/runtime/v1/POLICY\n" + J({sessionId, challenge, policy}))
planDigest    = SHA-256("vnpt/runtime/v1/PLAN\n" + J({policyBinding, routes}))
integrityTag  = HMAC-SHA-256(K, "vnpt/runtime/v1/" + kind + "\n" + J(message))
frame         = J({message, integrityTag})
```

Khóa K gồm 32 byte ngẫu nhiên từ `node:crypto`, riêng mỗi phiên. Khóa nằm trong bộ nhớ của host, tách khỏi thông điệp. Không ghi vào Collection, Environment, argv, log, volume, báo cáo hoặc Runner. Không ghi frame vì có path và mã request. `policyBinding` ràng buộc Policy đầy đủ mà không gửi tên chủ thể hoặc toàn bộ bản duyệt. `planDigest` liên kết cả lô có thứ tự. Digest riêng lẻ không chứng minh nguồn gốc. Bên nhận kiểm tra schema, digest của REGISTER, cách biểu diễn, loại và thông tin phiên dự kiến giữ riêng, rồi so sánh tag 32 byte bằng `timingSafeEqual`. Lỗi mã hóa hoặc giải mã trả `null`.

**Giới hạn** · Khóa dùng chung được mô phỏng trong bộ nhớ. Chưa kiểm chứng việc cấp khóa, challenge do Gateway sinh, kênh Docker Exec hay bảo vệ khi host bị chiếm quyền. HMAC không mã hóa nội dung. Chỉ dùng đường dẫn giả không chứa bí mật. REGISTERED không cho phép chuyển tiếp.

Chạy [TC-GR-01–10](../tests/e2e/test-gateway-runtime.ts) bằng `npm run test:suite -- gateway-runtime`. Các ca 01–07 và 10 kiểm tra bước đăng ký. Hai ca 08 và 09 kiểm tra quyền và quyết định. Xem [lộ trình](ROADMAP.md) và [kết quả thực tế](PROGRESS.md).

## 11. Runtime Authorization

GĐ 10.7.2 mô phỏng một yêu cầu xác minh và quyết định tương ứng trong cùng host. Chỉ dùng nguồn và đồng hồ do Engine kiểm soát. Không có riêng một endpoint xác minh quyền.

### Dữ liệu và vòng đời

- [activateRuntimeSession(session, context)](../src/services/runtime-session.ts) tra đối tượng gốc trong WeakMap của host, chỉ nhận phiên REGISTERED một lần. Bản sao, proxy và phiên đã đóng không kích hoạt được. Phiên giữ plan gốc bất biến, registration đã xác thực và khóa riêng của mục 10.
- [RuntimeContext](../src/services/runtime-authorization.ts) kế thừa InputIntegrationContext ở mục 8, gồm `policy`, `source`, `readSubjectGrant()`, `now()`. Bổ sung `monotonic()` trả thời gian đơn điệu theo mili giây. Không lấy các giá trị này từ Collection hoặc thông điệp. Nguồn Scope có thể bất đồng bộ. Hàm lấy Subject Grant là đồng bộ theo mục 6.
- Từ chối kích hoạt trả `null`. Khi thành công, host trả ba thao tác được đóng băng. Chỉ một vị trí được xử lý tại một thời điểm, đánh dấu trạng thái trước khi chờ. Bên gọi phải `close()` trong `finally` kể cả khi có lỗi. `abort()` hoặc `close()` vô hiệu hóa chờ, xóa nội dung Buffer khóa và ngăn mọi lần cấp phép tiếp theo.

| Thao tác | Điều kiện và kết quả |
|---|---|
| `begin(route)` | ACTIVE → AWAITING_VERIFY. Ghi mốc request, đối chiếu tuyến với đúng vị trí vừa đăng ký. Phát VERIFY có nonce ngẫu nhiên 32 byte mới, một nonce cho mỗi lần lặp. Sai tuyến hoặc quá số lượng trả null |
| `await verify(frame)` | AWAITING_VERIFY → VERIFYING → DECIDED. Kiểm tra frame, nonce, toàn bộ tuyến, hạn và quyền. Trả DECISION có HMAC cho ALLOW hoặc DENY khi đã nhận VERIFY đúng và còn hạn. Không phát quyết định khi frame sai, đóng phiên hoặc quá hạn |
| `consume(frame)` | Chỉ ở DECIDED. Lấy thông tin đang chờ ra một lần trước khi xét. Kiểm tra HMAC, liên kết phiên, nonce, index, requestKey, giá trị quyết định đã cấp và thời gian còn lại. ALLOW tăng chỉ số rồi về ACTIVE hoặc COMPLETED. DENY trả DENY và hủy phiên. Sai dữ liệu trả null và dừng |

Trạng thái COMPLETED ở đây chỉ nói rằng đã tiêu thụ đủ quyết định mô phỏng. Không suy ra đã chuyển tiếp, có HTTP response, kết quả Newman hay `ExecutionResult`. Chỉ so sánh tường minh với chuỗi `"ALLOW"`. Không dùng điều kiện truthy vì `"DENY"` cũng là chuỗi khác rỗng.

Ví dụ mô phỏng trong test với `session` vừa tạo theo mục 10 và `context` tin cậy của mục 8. Dùng khối dưới đây thay cho phần `try/finally` trong ví dụ mục 10. Trường `routes` lấy từ frame đã đăng ký để mô phỏng đầu gửi. Khi nhận, host luôn đối chiếu với bản riêng của phiên.

```ts
try {
  const frame = session.issue();
  if (!frame || !session.register(frame)) throw new Error("REGISTRATION_REJECTED");
  const auth = await activateRuntimeSession(session, {
    ...context,
    monotonic: () => performance.now(),
  });
  if (!auth) throw new Error("ACTIVATION_REJECTED");
  for (const route of JSON.parse(frame).message.routes) {
    const verify = auth.begin(route);
    if (!verify) throw new Error("REQUEST_REJECTED");
    const decision = await auth.verify(verify);
    if (!decision || auth.consume(decision) !== "ALLOW") throw new Error("DENIED");
  }
} finally {
  session.close();
}
```

```mermaid
flowchart TD
    R[REGISTERED] --> A[ACTIVATING · giữ deadline]
    A --> S[Đọc Scope và kiểm tra quyền cả lô]
    S -->|Đạt| B[ACTIVE]
    B --> V[begin · tuyến tiếp theo và nonce mới]
    V --> H[VERIFY · schema, HMAC, phiên, thứ tự]
    H --> C[VERIFYING · đọc Scope hiện hành]
    C --> P[Đối chiếu Policy, Subject Grant, cặp method và path]
    P --> D[DECIDED · HMAC của ALLOW hoặc DENY]
    D --> T[consume · đúng yêu cầu, còn hạn, một lần]
    T -->|ALLOW và còn tuyến| B
    T -->|ALLOW cuối| E[COMPLETED]
    T -->|DENY| X[ABORTED]
    F[Lỗi, cạnh tranh, quá hạn hoặc hủy] --> X
    X --> Z[CLOSED]
    E --> Z
```

### Đọc lại quyền hiện hành

1. Host đối chiếu Policy độc lập với Policy của plan. Kiểm tra cả executionId, runId, subjectId, các ID dự án, Target, Scope, hai revision, origin, thời gian, routes và hạn mức. Không lấy Policy mới từ thông điệp.
2. Khi kích hoạt và với mỗi VERIFY đúng, còn thời gian và khớp Policy, thực hiện một lần `readValidatedScope` bằng Target và tham chiếu của plan. Không dùng lại kết quả đọc trước. Mất nguồn, phản hồi mâu thuẫn, không tìm thấy, trạng thái khác FOUND hoặc dữ liệu sai đều không thể tạo ALLOW.
3. [assessCurrentScope](../src/validators/scope-policy.validator.ts) dùng chung với mục 6. Đối chiếu toàn bộ Scope kể cả thứ tự tuyến và nội dung cùng revision. Đọc bằng chứng chủ thể sau khi chờ nguồn. Xét lại cửa sổ hiệu lực, định danh, hai revision, hạn mức và các cặp method/path. Khi kích hoạt xét cả lô. Khi chạy chỉ xét request ở vị trí hiện tại trong lô đã ràng buộc.
4. Mỗi lần nhận VERIFY hoặc DECISION phải khớp loại, phiên bản, sessionId, challenge, executionId và planDigest. Phát lại, sai HMAC, sai nonce hoặc gửi hai lần khi còn yêu cầu đang chờ khiến phiên dừng. Chỉ quyết định do đúng phiên cấp cho đúng vị trí mới có thể được tiêu thụ.

### Thời hạn

- GĐ 10.4 yêu cầu đủ thời gian cho toàn bộ lô ở thời điểm lập kế hoạch. Khi kích hoạt, GĐ 10.7.2 giữ mốc bắt đầu trước khi đọc nguồn. Hạn phiên là mốc sớm nhất giữa timeout execution tính từ mốc này, hết hạn Scope và hết hạn Subject Grant. Hạn quyền mới chỉ có thể rút ngắn hạn phiên. Không cộng lại toàn bộ timeout sau từng request.
- Dùng hai trục UTC và đơn điệu. UTC là số mili giây Unix nguyên hợp lệ. Đồng hồ đơn điệu phải hữu hạn, không âm, nằm trong miền tính được deadline. Một trong hai đồng hồ lùi, ném lỗi hoặc trả số không hợp lệ thì không cấp ALLOW.
- Lần kích hoạt có riêng giới hạn chờ nguồn bằng timeout request, trong hạn phiên. Mỗi request bắt đầu tính giờ tại `begin`, gồm cả chờ đọc nguồn, xét quyền và chờ tiêu thụ. Thời gian còn lại bằng giá trị nhỏ nhất trong bốn khoảng đến hạn phiên và hạn request trên hai đồng hồ. Tại đúng hạn hoặc muộn hơn thì từ chối.
- Kiểm tra lại khi nhận kết quả bất đồng bộ, trước khi phát và khi tiêu thụ quyết định. Mốc hạn gắn với trạng thái đang chờ, không tin thời gian do frame tự khai. Hẹn giờ và AbortSignal kết thúc chờ kể cả khi nguồn không trả kết quả. Xóa timer và listener sau khi dừng chờ. Không dùng kết quả đến muộn để phục hồi phiên.

**Giới hạn** · Chỉ phát hiện thay đổi tại lần đọc. Nguồn và bằng chứng quyền chưa có giao dịch nguyên tử. Không thể thu hồi một hành động đã xảy ra. Interface nguồn chưa có thao tác hủy I/O nên host dừng chờ và bỏ kết quả trễ. Không thể ngắt mã đồng bộ treo event loop. Chưa đo thời gian vận chuyển qua Docker hoặc chứng minh chặn tại Backend. TC-GR-11–26 chưa triển khai.

## 12. Docker Control Channel PoC

GĐ 10.7.3 kiểm chứng đường điều khiển thử nghiệm. [Host kiểm thử](../tests/fixtures/docker-channel.ts) khởi tạo [tiến trình PoC](../src/isolation/control-peer.ts) trong container Gateway mock. Docker Exec tạo tiến trình mới có stdin/stdout riêng. Tiến trình `gateway.js` hiện hữu vẫn phục vụ socket Unix cũ. PoC không cài kế hoạch vào Gateway, không đọc Collection, không gửi HTTP và không dùng khóa của `bindRuntimeSession`.

```mermaid
sequenceDiagram
    participant H as Host kiểm thử
    participant D as Docker cục bộ
    participant P as control-peer.js trong Gateway
    H->>D: Kiểm tra project, service, container và image
    H->>D: spawn docker exec -i với ID đủ 64 ký tự
    D->>P: Khởi tạo tiến trình riêng, không TTY
    P-->>H: HELLO (PID, mốc khởi động, challenge)
    H->>D: Đối chiếu /proc và lần khởi động container
    H->>P: BOOTSTRAP, seed nhị phân riêng, REGISTER có HMAC
    loop 3 tuyến tổng hợp
        P-->>H: VERIFY, nonce mới
        H->>P: DECISION với DENY
    end
    H->>P: EOF
    P-->>H: EOF và mã thoát
```

### Danh tính và bootstrap

- Chỉ dùng Docker cục bộ qua named pipe hoặc Unix socket, project mock tạm do `withProject` quản lý. `verifyProject` kiểm tra cả ba dịch vụ. Trước khi mở kênh, kiểm tra lại giới hạn Gateway, ID container, nhãn Compose project/service, lệnh mock, trạng thái health và ID của image so với `vnpt-engine-stage5:local` được build trên host.
- `spawn` nhận mảng đối số cố định cùng ID đã kiểm tra, không có shell, không có TTY. Chỉ stdout mang phản hồi. Host rút hết stderr và đếm byte, không in nội dung. Tiến trình kiểm tra sandbox, sinh challenge ngẫu nhiên 32 byte dạng hex và gửi HELLO phiên bản 1. Host kiểm tra PID, lệnh và trường starttime trong `/proc` của cùng namespace, đối chiếu lại ID, image, StartedAt và RestartCount trước khi gửi seed.
- HELLO và BOOTSTRAP dùng schema chặt, JSON chuẩn, tối đa 1 KiB mỗi thông điệp. BOOTSTRAP mang `version`, `kind`, `sessionId`, `executionId`, `challenge` và `planDigest`. Peer phải khớp challenge của chính nó. Frame kế tiếp chứa đúng 32 byte ngẫu nhiên từ host. Hai đầu dẫn xuất khóa bằng HMAC-SHA-256 với seed làm khóa và dữ liệu là `vnpt/control/poc/v1/KEY` + một byte LF + JSON chuẩn của BOOTSTRAP. Không đưa seed hoặc khóa vào JSON, argv, môi trường, nhãn, image, log, volume hoặc Runner.
- Dùng nguyên [codec runtime v1](../src/isolation/runtime-policy.ts) cho REGISTER, VERIFY và DECISION. Host kiểm tra từng route, vị trí, nonce mới và ràng buộc phiên. Peer chỉ chấp nhận DENY đúng yêu cầu đang chờ. Ba lượt trong cùng phiên chỉ dùng để thử kênh. `policyBinding` là giá trị thử nghiệm ngẫu nhiên, không thể dùng làm bằng chứng quyền.

### Giới hạn và lỗi

- [Mỗi frame](../src/isolation/control-channel.ts) có 4 byte đầu ghi độ dài dạng uint32 big-endian. Payload dài từ 1 byte đến 2 MiB. Kiểm tra trước cấp phát, xử lý tuần tự cả khi tách hoặc gộp chunk. Chờ callback ghi trước lượt sau. Từ chối UTF-8/JSON sai, frame thiếu, thừa, sai chữ ký hoặc sai phiên.
- Peer có 10 giây cho bootstrap và 8 giây mỗi lượt, gồm chờ EOF ở lượt cuối. Host đặt giới hạn chờ riêng, dừng khi lỗi. Timeout thử nghiệm của transport độc lập với deadline quyền tại mục 11. Không tự nối lại. Kết thúc stdin, đợi CLI đóng, cưỡng bức dừng CLI nếu kẹt, gỡ listener và xóa buffer bí mật trong khả năng Node.js. Sau cùng `withProject` dọn project kèm volume. Việc dừng CLI riêng lẻ không bảo đảm tiến trình Linux đã dừng.
- Chỉ chấp nhận kết thúc sạch sau đủ ba lượt với EOF, mã 0 và container cùng lần khởi động. Mã 41 của peer chỉ timeout, 42 chỉ lỗi giao thức hoặc kết thúc sớm. Dừng tiến trình hoặc container cũng làm mất phiên. Không có mã thoát nào cấp quyền chuyển tiếp.
- Phải tin host, Docker CLI/daemon, bản build và môi trường trong Gateway. So ID image với bản cục bộ không xác thực chuỗi cung ứng. HMAC không mã hóa dữ liệu, không bảo vệ trước quản trị viên Docker độc hại. Không bảo đảm xóa mọi bản sao trong GC, kernel, pipe hoặc daemon.

### Ranh giới bước tiếp theo

[TC-CC-01–07](../tests/e2e/test-docker-channel.ts) độc lập với TC-GR-11–26. Phương án B đã được duyệt cho GĐ 10.7.4. [GĐ 10.7.4.2](#14-gateway-runtime-process--lifecycle) thử tiến trình sở hữu socket riêng, tách khỏi PoC v1.

## 13. Runtime Contract & Key Binding v2

### Phạm vi và nguồn dữ liệu

[Runtime Session](../src/services/runtime-session.ts) giữ đường v1 cho các mục 10–11. [Codec v2](../src/isolation/runtime-contract.ts) tái sử dụng schema tuyến, giới hạn đăng ký, canonical JSON và các ràng buộc ID từ [runtime-policy](../src/isolation/runtime-policy.ts). Không tự chuyển phiên bản khi giải mã thất bại.

- `reserveRuntimeSessionV2(plan, expected)` chỉ nhận plan gốc có dấu route-only. Engine giữ Policy dự kiến riêng trước khi lập plan. Đối chiếu toàn bộ Policy, kể cả runId, executionId, subjectId, Project, Target, Scope, revision, thời hạn, giới hạn và các tuyến. Chỉ GET, đúng origin mock, exact path từ `/api` hoặc dưới `/api/`, query rỗng và không có payload nghiệp vụ.
- Host sinh sessionId và một requestKey riêng cho mỗi vị trí, kể cả tuyến lặp. V1 và v2 dùng chung sổ tối đa 4.096 executionId trong một tiến trình. V2 giữ cả ID đã hủy, ID đã đóng và challenge đã nhận. Không tự loại mục cũ khi đầy. Khởi động lại Host làm mất sổ này.
- `bind(hello)` chỉ gọi một lần với HELLO v2 gồm `kind`, `version`, `pid`, `started` và `challenge`. Host dùng đúng challenge đó. HELLO tổng hợp chỉ chứng minh tính đúng cấu trúc. Xem mục 15 về xác minh danh tính tiến trình Docker trước bootstrap.
- `bind` trả BOOTSTRAP bất biến và chuỗi REGISTER dùng nội bộ. Không log hoặc đưa chúng vào báo cáo. `confirm(registration)` mô phỏng đầu nhận kiểm tra REGISTER, gửi lại REGISTERED có HMAC và kiểm tra tại Host. Sau đối chiếu, hai đầu giải phóng khóa. Handle v2 không thể kích hoạt bằng `activateRuntimeSession` của v1. Luôn gọi `close()` trong `finally`.

```mermaid
flowchart TD
    P[Plan gốc và Policy đối chiếu] --> R[RESERVED]
    R --> H[HELLO v2 với một challenge]
    H --> PB[policyBinding]
    K[policyKey riêng của Host] --> PB
    PB --> D[planDigest]
    T[Các tuyến theo thứ tự và requestKey] --> D
    D --> B[BOOTSTRAP v2]
    B --> CK[channelKey]
    S[Seed độc lập] --> CK
    CK --> RG[BOUND với REGISTER có HMAC]
    RG --> OK[REGISTERED sau xác nhận hai chiều]
    OK --> C[CLOSED]
```

Lỗi bind, xác nhận sai, gọi lặp hoặc hủy đưa handle chưa đóng sang ABORTED. Không khôi phục phiên đã đóng. Việc giữ chỗ và đăng ký không đọc lại quyền hiện hành, không bật HTTP.

### Biểu diễn và khóa

J là canonical JSON UTF-8 theo mục 10. Mỗi tiền tố kết thúc bằng một byte LF. policyKey và seed được sinh độc lập từ `randomBytes(32)`. BOOTSTRAP chỉ chứa `version: 2`, `kind: BOOTSTRAP`, `sessionId`, `executionId`, `challenge` và `planDigest`.

```text
policyBinding = HMAC-SHA-256(policyKey, "vnpt/runtime/v2/POLICY\n" + J({sessionId, challenge, policy}))
planDigest    = SHA-256("vnpt/runtime/v2/PLAN\n" + J({policyBinding, routes}))
channelKey    = HMAC-SHA-256(seed, "vnpt/runtime/v2/CHANNEL\n" + J(bootstrap))
integrityTag  = HMAC-SHA-256(channelKey, "vnpt/runtime/v2/" + from + "/" + kind + "\n" + J(message))
frame         = J({message, integrityTag})
```

policyBinding, planDigest và integrityTag dùng hex chữ thường. channelKey giữ dạng 32 byte. Không dùng channelKey để tạo dữ liệu đầu vào cho chính nó. policyKey chỉ có ở Host. Hai đầu mô phỏng nhận cùng seed qua đối số trong bộ nhớ, không đưa seed vào metadata. Xóa buffer policyKey và seed trong `finally`, xóa channelKey khi đóng, lỗi hoặc kết thúc. Không bảo đảm xóa mọi bản sao trong bộ nhớ do runtime quản lý. HMAC không mã hóa nội dung.

### Thông điệp có HMAC

Schema chặt, tối đa 2 MiB cho frame, 50.000 nút, độ sâu 64. Mỗi thông điệp mang `version`, `sessionId`, `executionId`, `challenge`, `planDigest`, `kind`, `from` và `seq`. Codec tự điền binding, vai trò và số thứ tự. Từng chiều bắt đầu từ 1 và tăng đúng một. Kiểm tra HMAC bằng `timingSafeEqual`. Không nhận thông tin khóa hoặc trường tùy ý trong frame.

| Thứ tự | Từ | Thông điệp | Ràng buộc |
|---|---|---|---|
| 1 | HOST | REGISTER | Các trường đăng ký như mục 10, dùng digest v2 |
| 2 | GATEWAY | REGISTERED | Xác nhận đúng phiên |
| 3 | HOST | ACTIVATE | remainingExecutionMs dương, không vượt hạn mức. Chỉ `mode` bằng `CONTROLLED_MOCK` trong ACTIVATE đã ký mới chọn luồng mục 17 |
| 4 | GATEWAY | READY | Chỉ sau ACTIVATE |
| 5 | GATEWAY | VERIFY | route đúng vị trí đã đăng ký, nonce 32 byte hex mới |
| 6 | HOST | DECISION | nonce, index, requestKey khớp. ALLOW có 0 < remainingRequestMs ≤ remainingExecutionMs, không vượt giới hạn và ngân sách execution không tăng. DENY có hai ngân sách bằng 0 |
| 7 | GATEWAY | REQUEST_RESULT | Cùng nonce/index/requestKey. RESPONSE mang HTTP status 2xx, 4xx hoặc 5xx. REDIRECT_BLOCKED mang 3xx. TIMEOUT, UPSTREAM_ERROR và DENIED mang status null. DENIED chỉ khớp DENY |
| 8 | GATEWAY | COMPLETE | Sau khi nhận đủ các RESPONSE. requestCount khớp chính xác số tuyến |
| Khi chưa kết thúc | Hai chiều | ABORT | Dừng kiểm tra chuỗi thông điệp và xóa khóa |

Chỉ RESPONSE mới chuyển sang lượt tiếp theo hoặc COMPLETE. Sau kết quả khác chỉ được ABORT. Dữ liệu sai, phát lại, nhầm chiều hoặc sai thứ tự đều làm đóng codec nhận lỗi. Hai chiều có chung một chuỗi trạng thái ở mỗi đầu, không có hai nguồn quyết định cấp quyền.

**Giới hạn nghiệm thu GĐ 10.7.4.1** · Handle thật dừng ở REGISTERED. Các thông điệp sau đó chỉ được dựng bằng fixture codec trong [RC-01–07](../tests/e2e/test-runtime-contract.ts). Kiểm tra số mili giây là kiểm tra hợp đồng, chưa đo thời gian truyền, đọc Approval Source, tiêu thụ ALLOW, mở kênh Docker hoặc chứng minh request đến Backend. Không có khóa, frame hay quyết định v2 nào truyền sang Runner. Dùng `npm run test:suite -- runtime-contract` để kiểm tra riêng.

## 14. Gateway Runtime Process & Lifecycle

GĐ 10.7.4.2 kiểm tra phương án B trên Docker Linux cục bộ. Chỉ bộ kiểm thử tạo project mới ở chế độ `runtime-mock`. Ba container, mạng `none`, hai volume IPC và quyền mount giữ nguyên.

1. [Supervisor](../src/isolation/gateway.ts) kiểm tra sandbox và yêu cầu thư mục edge trống. Nó tạo vé dùng một lần chứa PID trong tmpfs riêng của Gateway và ghi `[]` vào `plan.json` cho healthcheck. Supervisor không mở socket. Giới hạn sống của container vẫn là 180 giây.
2. [Host](../src/services/docker-channel.ts) kiểm tra project, service, image, lệnh, lần khởi động và cấu hình cô lập trước khi dùng `docker exec -i` không TTY. [Tiến trình runtime](../src/isolation/runtime-gateway.ts) nhận vé bằng thao tác đổi tên nguyên tử, kiểm tra lệnh của supervisor, manifest và yêu cầu socket chưa tồn tại. Không xóa socket cũ để chiếm chỗ.
3. Sau khi listen trên `/ipc/edge/gateway.sock`, tiến trình mở đầu bằng `HELLO` theo schema v2 qua stdout riêng. Host kiểm tra lại container, PID, lệnh và thời điểm khởi động trong `/proc`. Host đối chiếu thêm inode socket với descriptor của tiến trình. Không ghi frame hoặc challenge vào log.
4. Trước READY, socket đóng ngay mọi kết nối. Sau READY, xem mục 16. Healthcheck và HELLO chưa xác nhận READY. Các kiểm tra riêng RL dừng ở HELLO hoặc gửi dữ liệu sai.

| Sự kiện | Kết quả |
|---|---|
| Hết hạn bắt tay, hết hạn phiên hoặc ngoài cửa sổ UTC | Thoát 41 |
| EOF sớm, lỗi giao thức, dữ liệu thừa hoặc tín hiệu dừng có xử lý trong khi chờ | Thoát 42 |
| Không lấy được vé, sai chế độ, lỗi khởi tạo | Thoát 43 |
| SIGKILL | Mất listener dù tên socket có thể còn trên volume |
| Khởi động lại với manifest cũ | Supervisor từ chối, thoát 1 |

Vé không phải khóa và không xác thực Host. Mô hình dựa vào daemon, image và Host được tin cậy. Không cấp lại vé, không kết nối lại và không chuyển sang Gateway v1. Hủy project cùng volume sau mỗi lần thử. [RL-01–06](../tests/e2e/test-runtime-lifecycle.ts) kiểm tra thêm số request bằng 0 từ Backend và cleanup. Chưa nghiệm thu TC-GR-11–26.

## 15. Host Control Channel Integration

[`checkRuntimeChannelV2(tools, plan, context)`](../src/services/runtime-session.ts) chỉ kiểm tra bắt tay trên project `runtime-mock` do `withProject` quản lý. Đầu vào gồm handle Docker nội bộ, Execution Plan gốc và RuntimeContext của Host. Đầu ra là `"READY"` sau khi **đã đóng kênh sạch** hoặc `null` nếu có lỗi. Không trả frame, seed, khóa hay handle cấp quyền. Không nối Runner hoặc Execution API.

```mermaid
sequenceDiagram
    participant H as Engine Host
    participant G as Gateway Runtime
    participant S as Nguồn phê duyệt thử nghiệm
    G-->>H: HELLO v2
    H->>H: Kiểm tra container, PID, lệnh, starttime và socket
    H->>G: BOOTSTRAP khớp challenge
    H->>G: Frame nhị phân 32 byte qua stdin riêng
    H->>G: REGISTER (HOST 1)
    G-->>H: REGISTERED (GATEWAY 1)
    H->>S: Đọc lại Scope và Subject Grant
    S-->>H: Bằng chứng hiện hành
    H->>G: ACTIVATE (HOST 2)
    G-->>H: READY (GATEWAY 2)
    H->>G: ABORT (HOST 3) và EOF
    G-->>H: EOF sạch, mã thoát 0
```

### Xác minh và bảo vệ dữ liệu

- Dùng cùng sổ executionId và challenge như mục 13. Giữ chỗ trước khi chờ Docker. Không dùng lại ID sau lỗi. Chỉ [project do Engine tạo](../src/isolation/docker-project.ts) có thể mở tiến trình theo chế độ đã chọn. Docker Exec dùng môi trường của lần kiểm tra, ID container đầy đủ, lệnh cố định, không shell hoặc TTY. Kiểm tra lại ID image, service, project, thời điểm khởi động và số lần restart sau HELLO và khi kết thúc.
- Chỉ sau xác minh ở mục 14 mới ràng buộc HELLO và gửi metadata chuẩn. Dùng khung độ dài mục 12 và công thức v2 mục 13. Gateway đối chiếu challenge trước khi nhận seed. Seed sinh độc lập với policyKey, chỉ qua stdin riêng. Xóa buffer seed và bản đóng khung sau khi dùng. Khóa kênh được dẫn xuất riêng ở mỗi đầu và xóa khi kết thúc. Không in nội dung stderr, khóa hoặc ngoại lệ gốc.
- Từ REGISTER, codec v2 xác thực HMAC, phiên, executionId, challenge, planDigest, vai trò và số thứ tự. Từ chối frame sai, lặp hoặc thừa. Chỉ chấp nhận kết thúc thành công sau READY đúng phiên, ABORT đã ký, EOF hai chiều, mã thoát 0, không stderr và container không thay đổi. Đóng kênh và hủy cả project khi lỗi, không thử lại hoặc chuyển sang v1.

### Thời hạn và ranh giới

Host giữ giới hạn 10 giây từ lúc mở Docker Exec qua xác minh danh tính đến khi gửi ABORT. Gateway giữ hạn riêng 10 giây từ lúc mở listener đến EOF. Khi nhận REGISTERED hợp lệ, Host bắt đầu tính hạn execution theo mục 11 trước khi đọc lại quyền toàn lô. Hạn chờ nguồn còn chịu timeout request. ACTIVATE mang số mili giây nguyên còn lại của execution, giới hạn bởi Scope và Subject Grant. Host kiểm tra lại thời gian và Policy khi nhận READY. Thời gian dọn tài nguyên được giới hạn riêng.

Gateway kiểm tra cửa sổ UTC của REGISTER, không chấp nhận đồng hồ lùi. Gateway tính hạn cục bộ từ trước khi gửi REGISTERED và chỉ rút ngắn theo ACTIVATE. Cách tính này có thể từ chối sớm khi việc đọc nguồn chậm. Không dùng chung mốc thời gian đơn điệu giữa hai tiến trình.

[HC-01–09](../tests/e2e/test-runtime-channel.ts) dùng dữ liệu tổng hợp và bằng chứng riêng của Backend. Tiếp tục giả định Host, Docker daemon, CLI và image cục bộ đáng tin cậy. HMAC bảo vệ tính toàn vẹn, không mã hóa kênh hoặc bảo đảm xóa mọi bản sao bộ nhớ. READY chưa cấp quyền HTTP. Chưa tích hợp VERIFY, DECISION hay kết quả Newman. Không cộng HC vào TC-GR-11–26.

## 16. Gateway Request Enforcement & Backend Evidence

Phạm vi GĐ 10.7.4.4 là project `runtime-mock` độc lập, chưa nối Newman hoặc API. [Gateway Runtime](../src/isolation/runtime-gateway.ts) chỉ bật [kiểm tra đầu vào](../src/isolation/runtime-request.ts) sau ACTIVATE hợp lệ và gửi xong READY. Chỉ dùng REGISTER đã qua kiểm tra schema, digest, HMAC, thứ tự và ràng buộc phiên của mục 13.

### HTTP từ fixture Runner

- Mỗi socket Unix dùng một GET HTTP/1.1. Đối chiếu trực tiếp request-target dạng path với đúng byte của path đã duyệt. Không chuẩn hóa lại, không chấp nhận URL tuyệt đối, query kể cả dấu `?` rỗng, fragment hay đường dẫn tương đương sau giải mã.
- Origin logic bị cố định ở `http://127.0.0.1:30080`. Yêu cầu đúng ba header, mỗi tên xuất hiện một lần, không phân biệt hoa thường. `Host` phải là `127.0.0.1:30080`, `x-engine-request-id` đúng requestKey ở vị trí cần kiểm tra và `Connection` là `close`. Dùng một khoảng trắng sau dấu hai chấm. Không có header nghiệp vụ, mã bằng chứng, Content-Length, Transfer-Encoding hoặc body.
- Đây là định dạng hẹp dành riêng cho fixture. Tối đa `MAX_RESOLVED_BYTES + 512` byte cho toàn bộ dữ liệu. Fixture đóng chiều ghi sau dòng trống CRLF. Chỉ khi nhận EOF đúng hạn mới xác nhận MATCHED. Byte dư, body đến trong chunk sau hoặc request thứ hai trên cùng socket đều bị từ chối. Chưa xác minh khả năng tương thích với HTTP client của Newman.
- Giữ chỗ ngay khi nhận socket, trước khi chờ dữ liệu. Hai kết nối đồng thời làm hủy cả hai. Deadline đọc là giới hạn nhỏ nhất giữa ngân sách kênh, phiên, hạn Scope và timeout request tính từ lúc giữ chỗ. Không đặt lại theo chunk.
- Đối chiếu đúng vị trí, requestKey, số tuyến và maxRequests. Vị trí chỉ được tiến sau RESPONSE theo mục 13. Ở chế độ thụ động, chỉ vị trí 0 có thể được xét. Không cho thử lại dù đúng hay sai. Đóng socket mà không trả byte HTTP. Trạng thái `MATCHED` chỉ ghi nhận khớp dữ liệu. Mọi lần thử trên kênh này làm phiên không thể kết thúc như một bắt tay sạch.

Gateway chỉ ghi mã kiểm tra cố định vào `/tmp/runtime-check` riêng để kiểm thử. Không ghi requestKey, evidenceId, URL hay payload. Không dùng tệp này làm bằng chứng Backend.

### Đối chiếu độc lập

[Codec v2](../src/isolation/runtime-contract.ts) tính riêng một mã cho từng vị trí khi xử lý REGISTER. Cả hai đầu dùng cùng phép tính với J của mục 13. Không thay đổi frame, không cấp khóa cho Runner hoặc Backend.

```text
evidenceId = HMAC-SHA-256(channelKey, "vnpt/runtime/v2/EVIDENCE\n" +
             J({version, sessionId, executionId, challenge, planDigest, index, requestKey}))
```

Mã là hex chữ thường 64 ký tự. Nó chỉ phục vụ đối chiếu, không phải quyền truy cập. [Mock Backend](../src/isolation/runtime-evidence.ts) chỉ ghi nhận các lần gọi thực nhận, theo thứ tự, trong tmpfs riêng. Mỗi mục gồm evidenceId từ đúng một header nội bộ `x-engine-evidence-id` và `routeFingerprint(method, path)` tính tại nơi nhận. Thiếu ID, ID sai hoặc lọt requestKey tạo mục không hợp lệ. Ghi bằng đổi tên nguyên tử, tối đa 256 mục và đánh dấu nếu tràn. Ở bước 10.7.4.4, chỉ đối chứng dương RQ-09 tự gọi socket ngay trong Backend của project thử riêng.

[Host](../src/services/backend-evidence.ts) kiểm tra project, service, mode, ID container, lần khởi động, mã instance và trạng thái ban đầu rỗng. Sau phiên, đối chiếu cả bản ghi v2 lẫn bộ đếm cũ của cùng Backend. Mở nguồn thất bại trả `null`. Khi đọc lại, kết quả gồm bốn trạng thái.

| Trạng thái | Điều kiện |
|---|---|
| NO_REQUESTS | Cả hai bản ghi hợp lệ, đều rỗng và không kỳ vọng lần gọi nào |
| MATCH | Có bằng chứng, đúng thứ tự, số lượng, mã riêng và dấu vết từng tuyến |
| MISMATCH | Thiếu hoặc thừa lần gọi so với kỳ vọng, ID trùng, sai tuyến, sai thứ tự, mục không hợp lệ hoặc tràn |
| UNAVAILABLE | Không đọc được, sai cấu trúc, mất tệp, thay instance hoặc hai bản ghi không nhất quán |

Chỉ NO_REQUESTS cùng phiên điều khiển kết thúc sạch mới cho `checkRuntimeChannelV2` trả READY ở bước này. Không suy ra số 0 từ lỗi đọc. Chế độ thụ động không cấp ALLOW. [RQ-01–10](../tests/e2e/test-runtime-request.ts) được kiểm tra riêng, chưa thay cho TC-GR-11–26.

## 17. Runtime Authorization & Controlled Forwarding

GĐ 10.7.4.5 chỉ dùng project Docker `runtime-mock` mới, được `withProject` kiểm tra và dọn dẹp. [Host](../src/services/runtime-session.ts) gọi `runControlledMockV2(tools, plan, context)` với plan gốc chỉ có route và Policy độc lập. Luồng này dùng chung sổ executionId, kiểm tra tiến trình, seed riêng và codec ở mục 11–15. ACTIVATE có chữ ký chọn `mode` bằng `CONTROLLED_MOCK`. Thiếu trường này thì giữ chế độ thụ động ở mục 16. Mọi giá trị khác bị từ chối.

```mermaid
sequenceDiagram
    participant H as Host
    participant R as Fixture Runner
    participant G as Gateway v2
    participant B as Mock Backend
    H->>B: Kiểm tra instance và hai bản ghi rỗng
    H->>G: Đăng ký và ACTIVATE đã ký cho mock
    G->>H: READY
    loop Từng vị trí cho đến khi dừng
        H->>R: Một tuyến qua stdin riêng
        R->>G: GET trên socket edge, đóng chiều ghi
        G->>H: VERIFY với tuyến và nonce mới
        H->>H: Đọc lại bản duyệt và quyền chủ thể
        H->>G: DECISION đúng lượt
        alt Tiêu thụ ALLOW đúng hạn
            G->>B: GET qua socket backend với evidenceId
            B->>B: Ghi bằng chứng độc lập
            B-->>G: HTTP hoặc lỗi
        else DENY hợp lệ
            G->>G: Dừng, không gọi Backend
        end
        G->>H: REQUEST_RESULT
        G-->>R: HTTP rỗng
    end
    G->>H: COMPLETE hoặc ABORT có chữ ký
    H->>B: Sau EOF và thoát sạch, so khớp bằng chứng
```

### Quyền và thời gian

- [Client tổng hợp](../src/isolation/runtime-client.ts) dùng `socket.end(request)` để gửi FIN rồi đọc phản hồi. Gateway dùng `allowHalfOpen: true` và vẫn bắt buộc nhận EOF sau đúng các byte ở mục 16. Client không đóng chiều ghi sẽ hết hạn. Chưa xác nhận client HTTP của Newman đáp ứng hợp đồng này.
- Sau READY, giữ mốc REGISTER tại Gateway và mốc bắt đầu kích hoạt tại Host. Gateway tính timeout request từ khi nhận socket và giữ chỗ qua xác minh và gọi Backend. Host gọi `begin` và `review(index)` cho từng VERIFY hợp lệ. [Bộ kiểm tra quyền](../src/services/runtime-authorization.ts) đối chiếu lại Policy, Scope, Target, revision, method/path, hạn quyền, Subject Grant và hạn mức. Không dùng lại quyết định cũ.
- [Gateway](../src/isolation/runtime-forwarding.ts) lấy quyết định đúng phiên, nonce, vị trí và requestKey ra một lần. Tính hai ngân sách ALLOW từ lúc phát VERIFY, kết hợp với hạn socket, phiên và Scope. Chừa 100 ms cho báo kết quả. Ngân sách quá nhỏ làm dừng sớm.
- Chỉ khi `consume(...) === "ALLOW"` mới mở một GET đến `/ipc/backend/mock.sock`. Gateway dựng lại path từ REGISTER, Host cố định, Connection close và một header bằng chứng. Không chuyển requestKey, body hoặc header của client. Không theo redirect, thử lại, chuyển profile, kết nối lại hoặc dùng Host dự phòng.
- Theo dõi kênh kể cả khi chờ HTTP. Sai HMAC, phát lại, thêm kết nối lúc đang bận, mất kênh hoặc hết hạn làm dừng xử lý và hủy thao tác đang chờ. Thu hồi hoặc mất kênh sau khi đã gửi request không thể hoàn tác tác động tại Backend.

### Kết quả nội bộ

| Kết quả | backendStatusCode | HTTP rỗng cho fixture | Tiếp theo |
|---|---|---|---|
| RESPONSE | 2xx, 4xx hoặc 5xx, gồm cả 403 | Giữ nguyên | Tuyến tiếp hoặc COMPLETE |
| DENIED | null | 403 | ABORT, không có bằng chứng cho lượt này |
| REDIRECT_BLOCKED | 3xx | 502, không Location | ABORT |
| UPSTREAM_ERROR | null | 502 | ABORT |
| TIMEOUT | null | 504 | ABORT |

Host chỉ trả mảng bất biến gồm `outcome` và `backendStatusCode` sau khi kiểm tra thông điệp cuối, mã HTTP tại client, EOF sạch, mã thoát và bằng chứng mục 16. Mỗi ALLOW phải có đúng một bản ghi theo thứ tự, kể cả khi upstream mất phản hồi. DENY ngay lượt đầu đòi hỏi NO_REQUESTS. Lỗi giao thức, thiếu bằng chứng, sai ID hoặc khác dấu vết đều trả `null`. Không xuất kết quả một phần khi mất bằng chứng. Không thay đổi Execution API, v1 hoặc luồng Newman hiện tại.

Chạy `npm run docker:build` rồi `npm run test:suite -- runtime-forwarding` cho [RF-01–23](../tests/e2e/test-runtime-forwarding.ts). Xem cách đối chiếu tại mục 18.

## 18. Nghiệm thu Gateway

Chạy `npm run docker:build` trước `npm run test:suite -- gateway-integration` hoặc `npm run test:all`. [Trình chạy](../tests/run.ts) dừng nếu một tiến trình lỗi, số ca khác kỳ vọng, thiếu mã, trùng mã hay bỏ qua kiểm thử. Chỉ đối chiếu các ID trong cùng lần chạy. Mỗi dòng dưới đây là một tiêu chí có thể dựa vào nhiều kiểm tra. Các kiểm tra RC dùng bộ nhớ, các kiểm tra Docker dùng project riêng. Các mốc 310 và 312 trong lộ trình đếm tiêu chí trên nền 296, không cộng lặp các bài hỗ trợ vào mốc này.

| TC-GR | Mục tiêu | Bằng chứng bắt buộc |
|---|---|---|
| 11 | Request đúng, COMPLETE, phân biệt 403 và DENIED | RF-01, 03 |
| 12 | Chưa sẵn sàng, đăng ký và kích hoạt | RL-01, HC-01, 04–06, 08, 10 |
| 13 | Sai phiên hoặc phát lại từ project trước | RC-03, HC-07, 11 |
| 14 | Method, origin, path, query, framing | RQ-01, 02, 06, 11–14 |
| 15 | Vị trí, requestKey, đồng thời lúc đọc và chờ quyết định | RQ-04, 05, 07, RF-01, 12 |
| 16 | Hạn mức số lượt, execution, request | RC-07, HC-03, 09, 10, RF-14 |
| 17 | Thu hồi Scope hoặc Subject Grant | HC-02, RF-02, 03 |
| 18 | Scope hoặc quyền chủ thể hết hạn giữa hai lượt | RF-18, 19 |
| 19 | Đổi revision Target, Scope hoặc nội dung giữ nguyên revision | RF-15–17 |
| 20 | Nguồn phê duyệt không sẵn sàng | RF-08 |
| 21 | HMAC, thứ tự, nonce, executionId, replay và EOF | RC-04–06, RF-10, 11, 13, 20–22 |
| 22 | Không theo redirect | RF-04 |
| 23 | Thiếu FIN, upstream hỏng hoặc chậm, quyền trả muộn | RQ-08, RF-05–07 |
| 24 | Dừng PID trước hoặc sau VERIFY, restart và tách v1 | RL-04–06, RF-23 |
| 25 | Kế hoạch, quyết định, kết quả, client và biên nhận độc lập | RF-01–03, 09, RQ-09–10 và TC-GR-25 đổi ID |
| 26 | Dọn tài nguyên sau thành công, timeout, abort, dừng tiến trình | RF-01, 02, 05, 06, 23, RL-04, 05 và TC-GR-26 dừng Gateway giữa phiên |

Mỗi thay đổi bản duyệt hoặc thời hạn ở RF-15–19 xảy ra sau một GET thành công. Đối chiếu số lần đọc nguồn và danh sách dấu vết tại Backend để loại tình huống lỗi khởi tạo cũng bị hiểu là chặn thành công. RF-20–22 dùng HMAC hợp lệ nhưng sai trường bên trong. HC-11 dùng REGISTER thật đã được một tiến trình Docker nhận, sau đó gửi lại sang một phiên mới. Không in hoặc lưu frame ra tệp.

`npm run test:suite -- gateway-acceptance` chỉ chạy hai ca bổ sung TC-GR-25–26 với kiểm tra mạng. `npm run test:all` đối chiếu toàn bộ các ID. Không dùng kết quả của fixture để kết luận client Newman đã tương thích.

## 19. Target Connector mock · thiết kế G10.8

Phạm vi đã cho phép là Mock Backend đang chạy trong cùng project Docker đã kiểm tra. Tách thao tác gửi GET hiện có thành Connector nội bộ trong tiến trình Gateway. Giữ nguyên ba container, hai volume, mạng `none`, user, capabilities và quyền mount. Chưa thêm nguồn tin cậy hoặc đường tới lab.

- Host kiểm tra danh tính tiến trình, plan gốc, Target, Policy, Scope và Grant. Gateway chỉ dùng REGISTER và ACTIVATE đã xác thực. Runner chỉ có socket edge. Nó không chọn đích, không nhận khóa và không có quyền vào volume Backend hoặc Docker daemon.
- Gắn lượt gửi với codec Gateway đang hoạt động, đúng tuyến đã phát VERIFY và đúng object DECISION đã xác thực. Chỉ cấp một lần trong chế độ CONTROLLED_MOCK. Chỉ gọi Connector sau khi tiêu thụ ALLOW. Lỗi, đóng codec hoặc bước tiếp theo làm mất hiệu lực lượt chưa dùng.
- Đích vật lý cố định là socket Backend của project. Ghim danh tính tệp socket lúc mở phiên và kiểm tra lại trước từng lần gửi. Origin logic, giao thức, cổng, GET và path chỉ lấy từ tuyến đã đăng ký. Không có tham số proxy, địa chỉ tùy ý, DNS, redirect, retry hoặc Host Network. Mọi sai khác đều chặn. Timeout và tín hiệu hủy đi xuyên suốt tới HTTP.
- Backend giữ bằng chứng ở tmpfs riêng. Host đối chiếu qua Docker sau phiên. Chỉ mock nhận header bằng chứng. Không tái dùng Connector hoặc bản duyệt mock cho lab, kể cả khi chuỗi origin trùng nhau.

[Mã nguồn Connector](../src/isolation/target-connector.ts) được mở sau READY. Danh tính socket gồm device, inode và thời điểm thay đổi metadata. Chỉ [codec](../src/isolation/runtime-contract.ts) đang giữ lượt ALLOW hợp lệ mới cung cấp tuyến và bằng chứng qua `takeMockDispatch`. Đóng codec, dùng sai object, phát thông điệp kế hoặc lấy lượt lần đầu đều xóa lượt đang chờ. Đây là ràng buộc trong tiến trình Gateway tin cậy. Vẫn cần Docker Isolation, kiểm tra volume và đối chiếu độc lập sau phiên.

## 20. Independent Receiver Evidence

[Receiver](../src/isolation/runtime-evidence.ts) là tiến trình Mock Backend, ghi dấu vết trước khi trả HTTP. [Host](../src/services/backend-evidence.ts) xác nhận đúng project, service, container, thời điểm khởi động và instanceId. Mỗi lần mở cần hai bản ghi ban đầu rỗng. Mã trên từng lượt gắn với session, execution, plan, chỉ số và requestKey theo mục 16. Dấu vết route ở Backend tính từ method và path thực nhận. Quyết định của Gateway không thay thế biên nhận.

- Dùng bốn trạng thái ở mục 16. Mọi lần đọc kiểm tra cấu trúc và đối chiếu thứ tự, số lượng, dấu vết và tính duy nhất. Một observer ghi nhớ các biên nhận từng thấy. Xóa hoặc sửa phần đã quan sát sẽ trả MISMATCH kể cả khi cả hai tệp hiện đều rỗng. Đổi instance hoặc mất nguồn trả UNAVAILABLE.
- Phạm vi tin cậy gồm Docker daemon, image, Host và bộ ghi Backend. Cơ chế này không phát hiện mọi trường hợp giả mạo đồng thời cả hai tệp trước lần đọc đầu tiên. Không coi nó là biên nhận có chữ ký của lab ngoài Docker mock.
- `npm run test:suite -- receiver-evidence` kiểm tra mất đồng thời hai bản ghi và restart Receiver. Kết hợp `runtime-request` kiểm tra đảo thứ tự, nhầm phiên, mất tệp, sai JSON, sai instance và lệch bộ đếm. `gateway-acceptance` kiểm tra sai ID trên luồng thực.
- G10.9 chỉ xác minh Receiver mock. Bằng chứng crAPI đến từ [phiên R3](CRAPI-LAB-APPROVAL.md#kết-quả-phiên-r3) theo mục 22. Không gửi header `evidenceId` tới lab.

## 21. Adapter Newman v2 trên Docker mock

`runNewmanMockV2(tools, plan, context)` là điểm vào nội bộ riêng trong [Host](../src/services/runtime-session.ts). Cùng điều kiện `isRouteOnlyPlan`, sổ ID, xác minh Docker, bắt tay, REGISTER, kiểm tra quyền từng lượt, ký DECISION, đối chiếu REQUEST_RESULT và kiểm tra kết thúc như mục 17. Không đưa client này vào `runNewman()` hay Execution API.

`Plan gốc → Host → worker Newman trong Runner → adapter loopback → socket Gateway → VERIFY và DECISION với Host → Connector mock → Backend`

- Host chỉ gửi một route đã đăng ký và ngân sách còn lại qua stdin. Bắt đầu hạn request trước khi mở worker, không đặt lại tại VERIFY. Chờ cả kết quả SDK của lượt này trước lượt kế. Mỗi worker chạy Newman độc lập, không chia sẻ cookie, biến hoặc trạng thái script.
- [Worker](../src/isolation/newman-v2.ts) kiểm tra schema chặt và cô lập rồi tạo một GET với một assertion cố định yêu cầu HTTP 200. Không đọc Collection hoặc script bên ngoài. Plan đã khai báo header hoặc body bị loại, kể cả khi giá trị trùng với mặc định SDK. Query kể cả dấu hỏi rỗng bị loại trước khi lập plan.
- [Adapter](../src/isolation/newman-v2-adapter.ts) chỉ nhận kết nối loopback của agent một lần. Agent gửi FIN sau `finish` và giữ chiều đọc. Trước khi mở socket Gateway, kiểm tra byte tới EOF, giới hạn kích thước, GET và path nguyên bản, Host cổng động, mã request, `Connection: close` và đúng năm header tự sinh của image hiện tại. Từ chối header khác, sai giá trị, trùng, body, framing và byte thừa. Thay đổi hành vi SDK cần kiểm chứng lại.
- Chỉ đổi Host sang authority mock và dựng đúng ba header của mục 16. Gửi FIN, đọc tới EOF, chỉ chuyển lại phản hồi Mock rỗng đúng định dạng và có giới hạn. Không tự cấp quyền hoặc tự sinh HTTP status. Không thử lại.
- Host nhận `index`, `statusCode`, `assertion` (PASSED hoặc FAILED) đã đối chiếu với kết quả SDK. So khớp với vị trí, mã HTTP ở cạnh Runner và hành vi assertion cố định. Ghép với `outcome` và `backendStatusCode` từ kênh đã xác thực. HTTP 403 kèm RESPONSE có biên nhận. DENIED trả 403 với `backendStatusCode` bằng null và không có biên nhận cho lượt đó. Redirect bị chặn trả 502 ở Runner. Mọi lỗi đối chiếu, quá hạn Host hoặc thiếu bằng chứng bắt buộc trả `null` cho cả lô.
- [TC-NV-01–10](../tests/e2e/test-newman-v2.ts) chỉ áp dụng cho mock. Cần phê duyệt và chứng minh độc lập theo [hồ sơ lab](CRAPI-LAB-APPROVAL.md) trước khi kết nối crAPI.

## 22. Local Lab và điều kiện nghiệm thu

[Profile cục bộ](../src/isolation/lab-profile.ts) chỉ có một `GET /health` đến origin logic `http://crapi-web`, không query, không payload. Chỉ chấp nhận index 0, tối đa một request, 10.000 ms cho request, 25.000 ms cho execution. Giữ đầy đủ giới hạn EOF, các header kỹ thuật, HMAC, deadline và kiểm tra quyền của mục 17. Không gửi `requestKey`, `evidenceId`, token hoặc thông tin định danh phiên đến web.

| Bước | Điều kiện |
|---|---|
| Nguồn quyền | [Local Approval](../src/services/local-approval.ts) chỉ đọc `scope-N` với N từ 3 đến 9999, chỉ mục khớp revision và SHA-256 bản duyệt, lịch sử liên tục. Ghim Target Revision 1, chủ thể Windows, quyền, image, tuyến và dấu nội dung từ lập plan đến VERIFY. Scope 30 phút. Grant từ T+2 tới trước T+27 phút. |
| Chuyển bản duyệt | Chỉ [chủ lab](CRAPI-LAB-APPROVAL.md#cấp-vé-bằng-c-khi-windows-giữ-restricted) xác nhận N+1. Chấp nhận R2 cũ chỉ để chuyển đổi. Cả hai thời hạn phải kết thúc, vé còn nguyên, chưa thu hồi. Khóa độc quyền, niêm phong kho cho Administrators và SYSTEM, công bố thư mục mới với chỉ mục và UUID mới bằng đổi tên. Dừng nếu chuyển dở. |
| Kế hoạch | `createExecutionPlan` chỉ nhận GET cố định. Xác minh plan, cấu hình, hồ sơ, danh tính, mã vé và Grant còn ít nhất 120 giây trước khi lấy vé. Khóa độc quyền hồ sơ xuyên suốt kiểm tra và mở vé với `DeleteOnClose`. Không khôi phục sau lỗi. |
| Phiên | Host và tiến trình Gateway cùng chọn profile riêng. `REGISTER` ràng buộc origin, thứ tự, ID, giới hạn và planDigest. Chỉ chấp nhận `CONTROLLED_LAB` trong `runtime-lab`. Mọi đường cũ mặc định mock. Đọc lại nguồn tại REGISTERED và VERIFY. Chỉ sau ALLOW đúng phiên mới lấy được một lượt dispatch đúng origin. |
| Transport | [Target Connector](../src/isolation/target-connector.ts) dùng socket Unix cố định. Không phân giải DNS. Runner và Gateway không có đường ra IP. Transport TCP/HTTPS sau này cần duyệt riêng endpoint, egress, DNS/IP, TLS và bằng chứng. Không tự chọn transport theo URL. |
| Receiver | [Bộ đối chiếu cục bộ](../src/services/lab-receiver.ts) đọc log riêng bên nhận qua Docker theo đúng ID. Đóng Gateway trước mốc cuối. Yêu cầu đúng một biên nhận 200, không thay instance, socket, inode log hoặc thành viên volume. Xem [cách kiểm tra và hoàn nguyên](CRAPI-LAB-APPROVAL.md). Cơ chế Nginx chỉ dành cho receiver này. |
| Đầu ra | So khớp DECISION, REQUEST_RESULT, COMPLETE, EOF và kết quả SDK. `normalizeVerifiedProbe` giữ thời gian response do Newman đo và thời gian kênh do Host đo. `sanitizeResult` trả null thì dừng. CLI chỉ in bốn giá trị đã giới hạn sau kiểm tra cleanup. Không phát hành kết quả từng phần. |

TC-LL dùng đầu vào tổng hợp và TC-LT chỉ dùng Docker không mạng. Không lấy hai bộ này thay biên nhận thật. G10.11 cần chính kết quả của phiên duy nhất cùng hồi quy trên mock. Portal chỉ dùng [REST hiện hành](API-CONTRACT.md), không có endpoint lab.

## G11 · Kịch bản Postman trên Docker mock

Điểm vào nội bộ là [`runNewmanScenarioMockV2(tools, input, context)`](../src/services/runtime-session.ts). Bên gọi dùng `withProject` và `dockerProject("runtime-mock")`, giữ kết quả đến khi kết thúc cleanup. Chỉ dùng dữ liệu tổng hợp. Không cấp quyền qua REST, Local Lab hoặc một tệp Postman.

| Nguồn | Dữ liệu | Điều kiện |
|---|---|---|
| Input | `collection`, `environment`, `scopeReference` | Sao chép JSON có giới hạn. Kiểm tra schema, URL, các event kế thừa và tính năng được phép trước khi mở phiên |
| Host | `RuntimeContext` G10 | Một Policy, Target và Scope cùng revision. Đọc lại quyền chủ thể và toàn bộ bản duyệt khi kích hoạt và trước mỗi lượt |
| `readScenarioGrant()` | `executionId`, `subjectId`, `scopeReference`, `inputDigest`, `routes[]` và `token` giả nếu cần | Bản duyệt riêng do Host cung cấp. `routes[i]` gồm `method`, `path`, `query` và `bearer`. Khớp tuyệt đối theo vị trí. Hạn dùng bị chặn bởi Scope, Subject Grant và deadline phiên |
| Kết quả | `ExecutionResult` đã lọc hoặc `null` | Không xuất nguyên liệu xác minh, biến, payload, nhãn assertion, lỗi gốc hay trường response nghiệp vụ |

`inputDigest` là SHA-256 trên UTF-8 của `canonicalJson` cho input nguyên vẹn. Giá trị này chỉ ràng buộc nội dung. Host vẫn phải đối chiếu nguồn cấp quyền riêng. [Fixture](../tests/fixtures/postman-scenario.ts) tạo dữ liệu tổng hợp cho cả hai phía để kiểm thử. Không dùng cách tự tính digest từ dữ liệu người dùng rồi tự phê duyệt trong tích hợp sau này.

[`prepareScenario`](../src/services/postman-scenario.ts) đưa danh sách method và path cụ thể của bản duyệt qua `createExecutionPlan`. Dấu nhận diện trong tiến trình ngăn việc dùng lại phần plan này ở đường tĩnh. Host giữ riêng mẫu, biến theo phiên và ràng buộc query. Giá trị phát sinh ở bước trước chỉ được điền vào vị trí của mẫu đã duyệt. Đối chiếu URL cuối với origin mock, path và query nguyên vẹn trước khi tạo worker cho lượt đó. Không chuyển toàn bộ Collection, Environment hay mã tải lên cho Runner.

```mermaid
sequenceDiagram
    participant H as Host
    participant N as Newman và Adapter
    participant G as Gateway v2
    participant B as Backend mock
    H->>G: REGISTER và ACTIVATE cho CONTROLLED_SCENARIO
    loop Theo thứ tự đã chốt
        H->>N: Một lượt đã phân giải và quy tắc assertion
        N->>G: HTTP qua socket riêng đến FIN
        G->>H: VERIFY có nonce và dấu nội dung
        H->>H: Đối chiếu payload và quyền hiện hành
        H->>G: DECISION có chữ ký và hạn còn lại
        alt ALLOW hợp lệ và tiêu thụ một lần
            G->>B: Connector kiểm tra lại rồi gửi qua socket
            B-->>G: HTTP và trường được phép
        else Từ chối
            G->>G: Dừng phiên, không gửi tới Backend
        end
        G-->>H: REQUEST_RESULT
        G-->>N: Phản hồi giới hạn
        N-->>H: Quan sát SDK và từng assertion
    end
    H->>B: Đọc độc lập biên nhận và bộ đếm
    H->>H: Đối chiếu, chuẩn hóa, lọc và kiểm tra cleanup
```

**Ràng buộc nội dung.** `policyBinding` bao gồm digest đầu vào. `planDigest` bao gồm các lượt `scenario: true` và query theo thứ tự. Không trộn profile trong một đăng ký. [Adapter](../src/isolation/newman-v2-adapter.ts) đối chiếu byte với job, kể cả body UTF-8 và các header kỹ thuật của Newman. Gateway giới hạn 24 KiB, chờ FIN, đọc đúng định dạng và so sánh với bản mã hóa lại. Không chấp nhận byte dư, framing mơ hồ, Host khác, header trùng hoặc thứ tự sai.

[`contentProof`](../src/isolation/scenario-wire.ts) tính HMAC-SHA-256 cho từng lượt với `evidenceId` riêng và miền `vnpt/scenario/content` theo sau bởi LF. Đầu vào tiếp theo là JSON chuẩn gồm method, đích path kèm query và payload gồm header cùng body. Gateway tính từ byte đã nhận. Host tính riêng từ job đã phê duyệt. `VERIFY.content` nằm trong frame có chữ ký. Chỉ sau quyết định hợp lệ, Connector mới lấy được một lần dispatch và kiểm tra lại dấu nội dung trước khi gửi. Không cấp khóa kênh hay ID bằng chứng cho Runner.

**Bằng chứng.** Backend tự tính dấu nội dung từ HTTP nhận được. Host kiểm tra instance, thứ tự, số lượt, mã từng lượt, fingerprint của method và path kèm query, cùng dấu nội dung. ID dùng chung với Backend chỉ để đối chiếu, không thay thế xác thực kênh hay chứng minh an toàn nếu chính Backend bị chiếm quyền. `NO_REQUESTS` đòi hỏi hai bản ghi rỗng hợp lệ. Khi mất hoặc sai bằng chứng, không kết luận không có request.

**Kết quả.** Đối chiếu `REQUEST_RESULT.fields` với phản hồi mà Newman đọc được, kiểm tra từng assertion theo thứ tự, chỉ nhận `id`, `ok` và `method`. Lượt bị Gateway chặn không sinh kết quả assertion của Backend. `COMPLETED` vẫn có thể chứa assertion `FAILED`. `FAILED` có thể kết thúc lô trước hạn do chặn hoặc lỗi. `INCOMPLETE` dùng khi không đối chiếu đủ bằng chứng. [Sanitizer](../src/sanitizers/result.sanitizer.ts) kiểm tra thêm chuỗi method và độ dài theo plan. Nếu trả `null`, không xuất báo cáo.

Xem [giới hạn và cú pháp G11](POSTMAN-FEATURE-MATRIX.md), [ca ngoại tuyến](../tests/e2e/test-postman-scenario.ts) và [ca Docker](../tests/e2e/test-newman-scenario.ts).

## G12 · Target TCP đã duyệt

### Phân quyền

- **Bên gọi** chỉ gửi định danh, Base URL, Collection, Environment và tham chiếu Scope. Token dịch vụ xác thực một chủ thể đã cấu hình trên Host. Không cho client chọn chủ thể bằng body hoặc header bổ sung.
- **Chủ môi trường** xác minh quyền, Project, tài khoản thử, phiên bản Target, tập hành động, dữ liệu có thể phục hồi, quyền dùng Bearer, điểm nhận bằng chứng, thời hạn và hạn mức. Phê duyệt trên một nguồn khác với HTTP request. Bản duyệt bao gồm cả mẫu, thứ tự từng bước và giá trị query cuối cùng. Khi đổi địa chỉ, container, pin, CA hoặc template, phải ghi nhận lại các revision và duyệt lại trước khi chạy.
- **Host** đọc [ApprovalDirectory](../src/services/tcp-approval.ts). Adapter mặc định đọc một tệp JSON tại đường dẫn tuyệt đối ngoài repository. Tệp do bên quản trị cấp và bảo vệ bằng quyền hệ điều hành. Hạn chế ghi tệp và thư mục cha cho bên cấp quyền, cấp quyền đọc cho tài khoản Engine. Không đặt trong thư mục upload của Portal. Đây là ranh giới tin cậy vận hành. Engine không ký, tạo, sửa, kiểm tra ACL hay chống rollback hồ sơ thay cho quản trị viên.
- **Engine** tra một bản duyệt duy nhất cho chủ thể, Target và Scope. Từ chối bản mâu thuẫn hoặc sai revision. So khớp Base URL, digest và toàn bộ bản duyệt khi chạy. Thiếu quyền, thay đổi bản duyệt, sai hạn mức hoặc mất nguồn đều không cấp lượt mới. Để thu hồi, gỡ bản ghi và công bố nguyên tử tệp mới. Không gửi lệnh thu hồi từ Collection. Tích hợp Portal sau này có thể cung cấp adapter đọc snapshot tin cậy thay thế.

### Điều kiện mạng

Profile hiện tại dành cho Backend Docker cục bộ do chủ môi trường vận hành. Không cấp phép tới địa chỉ bất kỳ trên LAN hoặc Internet. Mỗi Target có một container riêng với `--network none`, không privileged, không thêm capability, không publish cổng, không restart. Chạy dịch vụ trên đúng một listener TCP IPv4 `127.0.0.1` trong container đó. Khai báo ánh xạ cố định, ví dụ `--add-host backend.test:127.0.0.1`. Dùng tên DNS nhiều nhãn hợp lệ trong Base URL. Không nhận IP literal, localhost, Docker Host hoặc metadata. IP trong hồ sơ là loopback của Target, không phải máy chạy Engine.

[Compose TCP](../compose.tcp.yaml) được ghép riêng cho phiên v2. Service `backend` của project tạm đóng vai trò **Connector**, dùng `network_mode: container:<id đã duyệt>`. Backend thật có PID, filesystem và biên nhận riêng bên ngoài project đó. Không mount Docker socket, không chia sẻ volume với Target. Runner chỉ có socket tới Gateway. Gateway không có mạng tới Target. Không thêm quyền egress cho hai container này.

1. Kiểm tra Docker cục bộ, ID container đủ 64 ký tự, thời điểm khởi động và cấu hình mạng trước khi chạy Compose. Sau khi khởi động kiểm tra lại container và tài nguyên. Target phải còn cùng instance.
2. [Probe](../src/isolation/tcp-provision.ts) kiểm tra namespace, quyền Linux và kết nối thực. Runner và Gateway không kết nối được tới cổng Target. Connector xác nhận chỉ có đúng một listener được duyệt, cổng khác không kết nối được và không có route IP ngoài namespace. Không dùng HTTP để kiểm tra sẵn sàng. Chỉ ghi pin vào tmpfs Connector một lần.
3. Phiên HMAC v2 ràng buộc `network`, Policy, digest, query và từng route TCP. Kích hoạt bằng `CONTROLLED_TCP`. Adapter, Gateway và Host kiểm tra method, origin, path, query, header, body, FIN, thứ tự, nonce và hạn quyền như G11. Sau ALLOW dùng một lần, Gateway mới chuyển sang socket Connector cố định.
4. [Connector](../src/isolation/tcp-connector.ts) đối chiếu Host, framing, hạn còn lại và ID từng lượt. Mỗi lần gửi phải có đúng một kết quả phân giải IPv4 trùng pin và đúng một listener trước kết nối. Dùng địa chỉ số đã ghim để mở socket, kiểm tra lại địa chỉ và cổng peer trước khi gửi HTTP. HTTPS dùng SNI và kiểm tra chứng thư cho hostname gốc, TLS từ 1.2, CA hệ thống của Node hoặc CA công khai đã ghim. Không retry, redirect hoặc fallback. Nếu cài CA riêng, không đặt private key trong hồ sơ.
5. Giới hạn header nhận 16 KiB, body nhận 64 KiB và timeout theo ngân sách còn lại của Gateway. Chỉ trích `id`, `ok`, `method` đúng kiểu. Phản hồi không có trường phù hợp chỉ dùng được cho kiểm tra status. Không trả Location, header hay nội dung phản hồi gốc.

### Dữ liệu cấp quyền ngoài repository

Tệp quản trị là mảng tối đa 128 bản ghi, tổng dung lượng tối đa 2 MiB. Ví dụ dưới đây tương ứng với [mẫu một GET](API-CONTRACT.md#execution-api-v2). Các giá trị giữa dấu `< >` cố ý không hợp lệ. Chủ môi trường phải cung cấp định danh container thật, hạn UTC đã duyệt, chứng thư phù hợp và digest tính từ đúng tệp request. Không dùng hồ sơ mẫu làm quyền.

```json
[
  {
    "target": { "projectId": "project-001", "targetId": "service-a", "targetRevision": "1", "baseUrl": "https://backend.test:18443" },
    "scope": {
      "projectId": "project-001", "targetId": "service-a", "targetRevision": "1", "baseUrl": "https://backend.test:18443",
      "scopeId": "read-one", "scopeRevision": "1", "status": "APPROVED",
      "validFrom": "<UTC-yyyy-MM-ddTHH:mm:ss.sssZ>", "expiresAt": "<UTC-yyyy-MM-ddTHH:mm:ss.sssZ>",
      "routes": [{ "method": "GET", "path": "/api/first" }]
    },
    "grant": {
      "subjectId": "portal-service", "projectId": "project-001", "targetId": "service-a", "targetRevision": "1",
      "scopeId": "read-one", "scopeRevision": "1",
      "validFrom": "<UTC-yyyy-MM-ddTHH:mm:ss.sssZ>", "expiresAt": "<UTC-yyyy-MM-ddTHH:mm:ss.sssZ>",
      "limits": { "maxRequests": 1, "requestTimeoutMs": 10000, "executionTimeoutMs": 25000 }
    },
    "steps": [{ "method": "GET", "path": "/api/first", "query": "", "bearer": false }],
    "network": {
      "pin": { "baseUrl": "https://backend.test:18443", "port": 18443, "address": "127.0.0.1", "ca": "<PEM công khai của CA>" },
      "containerId": "<64 ký tự hex thường>", "evidence": "DOCKER_V1"
    },
    "inputDigest": "<SHA-256 của input đã duyệt>"
  }
]
```

Khi dùng CA mặc định hoặc HTTP, bỏ trường `ca`. Nếu một bước dùng `bearer: true`, Host cần trường `token` riêng ở cấp bản ghi. Chỉ dùng tài khoản thử, giữ bí mật của Backend ngoài Git, Postman và log. Dữ liệu demo chỉ có token tổng hợp. Không dùng HTTP cho bí mật thật. Hạn mức tối đa 256 lượt, 10 giây/lượt và 90 giây/phiên. Cả Grant và Scope phải còn đủ thời gian khi lập plan.

Chủ môi trường kiểm tra nội dung request, tính digest bằng `npm run digest:v2 -- "D:/approved/request.json"` sau Build. Lệnh chỉ tính dấu đối chiếu, không cấp quyền. Giá trị là SHA-256 của JSON chuẩn gồm Collection, Environment và ScopeReference đủ năm định danh. Base URL được đối chiếu độc lập với Target, Scope và pin. Không tự động tính quyền từ body vừa nhận.

Tài khoản Engine dùng Git Bash, sau khi quản trị viên đã công bố hồ sơ và cấu hình token bằng kênh riêng.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
export ENGINE_APPROVAL_FILE='D:/approved/engine-v2.json'
export ENGINE_V2_SUBJECT='portal-service'
read -r -s -p "Engine v2 token " ENGINE_V2_EXECUTION_TOKEN
printf '\n'
export ENGINE_V2_EXECUTION_TOKEN
npm start
unset ENGINE_V2_EXECUTION_TOKEN ENGINE_V2_SUBJECT ENGINE_APPROVAL_FILE
```

### Bằng chứng phía nhận

`DOCKER_V1` yêu cầu Target cung cấp bản ghi từ chính HTTP handler và cho phép Host đọc qua Docker cục bộ. Xem [Backend tham chiếu](../src/isolation/demo-receiver.ts), [recorder](../src/isolation/runtime-evidence.ts) và [đối chiếu](../src/services/tcp-receiver.ts). Chỉ truyền định danh đối chiếu, không truyền khóa phiên. Target dùng header kỹ thuật `x-engine-evidence-id` và `x-engine-scenario` cùng byte thực nhận để tạo dấu nội dung. Không ghi header nghiệp vụ, token, URL hoặc body vào biên nhận.

- `/tmp/runtime-evidence.json` có `instanceId`, `overflow` và `entries` gồm `evidenceId`, `fingerprint`, `content`. `/tmp/counts.json` ghi chuỗi fingerprint. Đầu đọc yêu cầu JSON đúng schema, định dạng gọn của recorder và ID không lặp.
- Host đọc trước và sau phiên, đối chiếu instance, bộ đếm, toàn bộ tiền tố cũ và từng bản ghi phát sinh. Chỉ rõ sự khác biệt giữa `NO_REQUESTS`, `MATCH`, `MISMATCH` và `UNAVAILABLE`. Mất, sai hoặc không hỗ trợ bằng chứng không được coi là thành công. Bộ ghi tham chiếu giới hạn 256 biên nhận trên mỗi instance.
- Nếu Backend không triển khai biên nhận, chọn `UNAVAILABLE` có chủ đích. Một request đã được duyệt vẫn có thể có tác động. Kết quả là `INCOMPLETE`, không tự chạy lại. Chỉ kiểm thử dữ liệu có thể phục hồi. Connector không tự tạo biên nhận thay cho Target.

Phạm vi tin cậy gồm chủ hệ thống, Host, Docker daemon, image và bộ ghi bên nhận. Kết quả không chứng minh an toàn khi các thành phần này bị chiếm quyền. Chủ Target giữ trách nhiệm dừng Backend của họ. Engine chỉ dọn project phiên. Demo tự dọn hai container tạm do demo tạo.

## Target Ingress

Host vẫn dùng `ApprovalDirectory`, schema bản duyệt v2, ScopeReference và một Target mỗi phiên. Chủ môi trường có thể bổ sung hai trường tùy chọn dưới đây vào bản ghi đã kiểm tra. Các chuỗi trong dấu `< >` chỉ là chỗ điền. Không gửi các trường quản trị qua REST.

```json
{
  "bindings": {
    "bearerVariable": "catalogCredential",
    "mailPath": "/notifications"
  },
  "network": {
    "containerId": "<id đầy đủ của Ingress>",
    "pin": {
      "baseUrl": "https://backend.test:18443",
      "address": "127.0.0.1",
      "port": 18443
    },
    "evidence": "DOCKER_V1",
    "ingress": {
      "receiverId": "<id đầy đủ của Backend>",
      "volume": "<tên volume socket riêng>"
    }
  }
}
```

- `bearerVariable` do Host đặt, mặc định `labBearer`. Trường `token` của nguồn độc lập giữ bí mật. Chỉ các bước đã duyệt `bearer: true` mới được dùng. Không thay đổi danh tính giữa các bước. Không chấp nhận giá trị Bearer từ Collection hay Environment.
- `mailPath` là tiền tố path cùng origin, ví dụ `{{url_mail}}/status/42` có path cuối `/notifications/status/42`. Vẫn cần trùng chính xác method, path, query và thứ tự trong bản duyệt. Không tự thêm prefix vào Scope. Origin khác cần Target và phiên riêng.
- Host so khớp digest đầu vào, Project, Subject, Target, Scope, Grant và toàn bộ bản ghi ở từng lần kiểm tra. Phiên có chữ ký ràng buộc cả bindings và thông tin mạng. Nếu đổi cấu hình thì duyệt lại, cập nhật revision và công bố bản ghi mới độc lập. Không dùng cơ chế vé R3.

```mermaid
flowchart LR
  R[Runner] -->|Unix| G[Gateway]
  G <-->|VERIFY / DECISION| H[Host]
  G -->|Unix sau ALLOW| C[Connector]
  C -->|TCP loopback| I[Target Ingress]
  I -->|socket cố định| B[Backend nhận HTTP hoặc HTTPS]
  B -. Biên nhận và bộ đếm .-> H
```

### Điều kiện triển khai

1. Chủ môi trường khởi động Backend nhận HTTP hoặc HTTPS trên `/ipc/target/backend.sock` trong volume Docker local riêng. Backend có quyền ghi, hỗ trợ biên nhận `DOCKER_V1` và cung cấp chứng thư cho hostname đã duyệt khi dùng TLS. Tách volume khỏi log, khóa và dữ liệu nghiệp vụ. Chỉ đặt socket tại thư mục này.
2. Chạy [Ingress](../src/isolation/target-ingress.ts) từ image Engine hiện hành, entrypoint `node` và đối số `dist/isolation/target-ingress.js <port>`. Dùng UID/GID 1000, filesystem chỉ đọc, bỏ mọi capability, `no-new-privileges:true`, tmpfs riêng `/tmp` với noexec, volume trên gắn chỉ đọc vào `/ipc/target`. Port từ 1024 đến 65535. Phải có ánh xạ hostname đã duyệt tới loopback. Không gắn Docker socket, publish port hay dùng mạng host. Xem [fixture khởi tạo và cleanup](../tests/fixtures/tcp-target.ts).
3. Cả Ingress và Receiver dùng `--network none`, ID riêng và không restart. Host kiểm tra các bên gắn volume, command, image, listener và namespace. Connector dùng namespace của Ingress. Ingress kiểm tra không có đường IP ra ngoài và không có listener ở cổng đối chứng trước khi mở cổng. Connector cũng kiểm tra egress và danh sách listener. Runner, Gateway không có đường TCP tới Target.
4. Ingress chỉ sao chép byte tới một Unix socket, ràng buộc thiết bị và inode từ lúc mở dịch vụ, từ chối kết nối đồng thời, giới hạn 10 giây. Không phân giải tên hay lấy upstream từ HTTP. TLS được xác minh tại Connector và kết thúc ở Backend. Không có tùy chọn CONNECT hay sửa header. Sau phiên, Host đối chiếu biên nhận từ chính `receiverId`, mốc khởi động và bộ đếm. Thiếu bản ghi ban đầu của profile Ingress làm dừng trước thực thi.

Điều kiện tin cậy gồm quản trị viên, Docker daemon, image, Endpoint và chủ volume. Không cho phép tác nhân khác thay cấu hình container hay thay socket khi chạy. Profile này chưa kết nối trực tiếp tới dịch vụ trong Docker bridge, mạng LAN hoặc đích từ Internet. Cần điểm nhận tương thích tại Backend. Không tự chuyển chế độ nếu không đáp ứng.
