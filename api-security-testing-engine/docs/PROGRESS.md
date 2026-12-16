# Tiến độ Postman – Newman

Ngày 17/12/2026 · Nhánh feature/newman-engine · Đã kiểm thử GĐ 5 của [lộ trình](ROADMAP.md) trên Docker Linux với mock. Dừng trước GĐ 6.

## Checklist 19 chức năng

| # | Chức năng | Bằng chứng và việc còn lại |
|---|---|---|
|1|Newman Runner|Luồng tĩnh runNewman qua Docker đạt TC-RE-16–17. crAPI 57/58 vẫn là lịch sử|
|2|Input Validator|13/13. JSON crAPI bằng bản gốc sau validation, 49 request, 97 event, 58 pm.test tĩnh|
|3|Variable Resolver|14/14 độc lập cho hai nguồn Collection và Environment|
|4|Scope Validator|Đã chạy lại 8/8|
|5|Collection Preflight|9/9, 49/49 được phép. Bộ kiểm tra chung Postman GĐ 2 đạt 21/21|
|6|Runtime Observation|Đối chiếu từng quan sát Newman với Gateway và mock. Phát hiện bản ghi thiếu, trùng hoặc sai thứ tự|
|7|Runtime Enforcement|Đạt trên mock cô lập. Chặn request bị đổi và dùng lại mã. Khi Gateway dừng, Backend nhận 0|
|8|Scope Gateway|Đạt 20/20 độc lập và các ca Docker với kiểm tra mã một lần, thứ tự, scope|
|9|Redirect Control|Gateway chặn 302 và 307 trong hồi quy, 302 trong Docker. Không theo redirect|
|10|Docker Network Isolation|Đạt kiểm tra mạng GĐ 4 và kiểm tra lại trong các phiên Docker GĐ 5|
|11|Request từ Postman Scripts|5/5 assertion cho fixture cố định. Từ chối script từ input ở Runner và worker|
|12|Tích hợp Gateway và Newman|20/20 TC-NG loopback và 20/20 TC-RE gồm 5 ca Docker GĐ 5|
|13|Result Normalizer|Có kiểu kết quả riêng của Runner. Chưa làm Normalizer chung GĐ 6|
|14|Result Sanitizer|Chưa triển khai|
|15|Execution Service|Chưa triển khai|
|16|Execution Controller|Chưa triển khai|
|17|Execution Routes|Chưa triển khai|
|18|API Web Portal|Chỉ có health endpoint|
|19|Kiểm thử đầu cuối|Đã kiểm thử đầu cuối Runner → Gateway → Backend mock. Còn luồng Portal|

## Nhật ký

GĐ 0 đã kiểm tra Git và tạo ba tài liệu. Trước khi sửa có 12 file untracked, gồm file test Gateway trống. Chưa có thay đổi trên file tracked.

GĐ 0 đạt typecheck, Scope 8/8, Collection 9/9, Input 13/13, Preflight 49/49 cho phép và 0 bị chặn. Đã chạy cả bản biên dịch và tsx ngoài sandbox vì tsx trong sandbox lỗi uv_os_get_passwd. Không chạy test-newman.ts và test-newman-events.ts vì chúng dùng đích từ environment thật và chưa cô lập mạng. Hoãn npm audit do giới hạn ngoại tuyến, chưa xác minh ghi chú 19 lỗ hổng.

### GĐ 1 · 14/12/2026 · Đạt kiểm thử Gateway độc lập

- Điền src/scripts/test-scope-gateway.ts bằng node:test, node:http và node:assert/strict. Chỉ dùng 127.0.0.1, cổng động, dữ liệu giả. Đóng server trong finally.
- Lần đầu 18/20. TC-GW-18 hết thời gian chờ client 3 giây khi Backend ngắt giữa response. Request phục hồi không chạy nên TC-GW-20 nhận 15/16.
- Sửa src/gateways/scope.gateway.ts dùng pipeline để đóng stream dở dang. TC-GW-20 đối chiếu toàn bộ danh sách đường dẫn sau khi đóng server.
- Sau sửa, typecheck và bốn bộ GĐ 0 đạt lại. Gateway đạt 20/20 trong 4 lần liên tiếp, mỗi lần Backend nhận đúng 16 request dự kiến và đích redirect nhận 0. git diff --check đạt.

| TC-GW | Kết quả quan sát |
|---|---|
|01–03|Nhận target hợp lệ, từ chối sai scope và HTTPS|
|04–06|GET đúng một lần, POST giữ JSON, query giữ nguyên|
|07–10|403, 403, 400, 403 tương ứng. Mỗi ca thêm 0 request tại Backend|
|11–12|Host theo target, lọc header do Connection chỉ định cả hai chiều|
|13–14|302 nội bộ và 307 tới mock khác đều trả 403, không trả Location, không truy cập đích|
|15–17|Giữ 404 và 500, Backend dừng trả 502|
|18|Client nhận ngắt response, request phục hồi trả 200|
|19|10 request xen kẽ, chỉ 5 request hợp lệ tới Backend|
|20|Tất cả server ngừng lắng nghe, đúng 16 đường dẫn theo thứ tự|

### Chạy lại từ thư mục project bằng Git Bash

```bash
export NODE_USE_ENV_PROXY=0 npm_config_offline=true
npm run typecheck &&
npm run build -- --outDir dist/gateway-check --sourceMap false &&
for test in scope collection-cases input collection scope-gateway; do
  node "dist/gateway-check/scripts/test-$test.js" || break
done
```

Người dùng đã xác nhận typecheck, Gateway 20/20 và đã push commit `293824b`. Đã đối chiếu HEAD cục bộ trước GĐ 2. Không truy cập remote.

### GĐ 2 · 14/12/2026 · Hoàn thiện kiểm tra dữ liệu tĩnh

**Vấn đề tái hiện được.** Schema cũ vẫn trả về 49 request nhưng chỉ giữ method và url.raw trong request, mất toàn bộ 97 event và 58 lời gọi pm.test. Đối chiếu raw trước thay biến cũng chưa phát hiện một biến tách một segment thành nhiều đoạn.

**Luồng kiểm tra**

```mermaid
flowchart TD
    A[JSON đã đọc] --> B[Kiểm tra giới hạn và tạo bản sao]
    B --> C[Zod kiểm tra cấu trúc và URL raw]
    C --> D[Phân giải biến tĩnh cho URL và method]
    D --> E[Đối chiếu lại thành phần URL]
    E --> F[validateScope]
    F --> G[Kết quả preflight]
    C -. Lưu dưới dạng dữ liệu .-> H[Event và script]
```

- `src/types/collection.types.ts` mô tả trường Postman mở rộng và inputErrors. `src/validators/input.validator.ts` dùng z.looseObject cho dữ liệu Postman, kiểm tra các trường đã hỗ trợ. Trường mở rộng được giữ nguyên, không cấp quyền thực thi.
- `src/validators/input-limits.ts` kiểm tra trước Zod đệ quy, kể cả metadata. Mặc định tự chọn cho GĐ 2 là 2 MiB JSON UTF-8 viết gọn cho toàn input, 50.000 nút, độ sâu JSON 64 tính từ gốc 0, tối đa 16 folder. Đây là giới hạn trên dữ liệu đã đọc, chưa phải giới hạn tải lên HTTP.
- `src/validators/postman-url.validator.ts` và `src/validators/collection.validator.ts` kiểm tra URL string, raw đơn hoặc raw có cấu trúc. Yêu cầu dựng lại khớp chính xác cả trước và sau khi thay biến. Từ chối URL mơ hồ, thiếu thành phần định tuyến hoặc biến chưa xác định. Nếu sai schema, trả allowed=false kèm inputErrors và không duyệt request.
- `src/utils/variable-resolver.ts` hỗ trợ Collection rồi Environment, giá trị bật cuối cùng trong cùng nguồn. Bỏ qua null, undefined và biến tắt. Chỉ thay một lượt. Không tự dùng biến cấp thấp khi gặp object hoặc biến cục bộ che khuất. Giới hạn URL 8 KiB trước và sau thay biến. Các mặc định này cần đối chiếu lại khi có yêu cầu giới hạn chính thức.

**Hai file test mới**

| ID | Nội dung |
|---|---|
|TC-VR-01–05|Không có nguồn, thay lặp và khoảng trắng, ưu tiên Environment, hai cờ tắt, biến trùng|
|TC-VR-06–08|0, false, chuỗi rỗng, null, undefined, tên trống, thiếu biến và phân biệt hoa thường|
|TC-VR-09–12|Biến động, tham chiếu lồng, vòng, placeholder lỗi|
|TC-VR-13–14|Object, array và giới hạn thay biến UTF-8|
|TC-PV-01–03|So sánh sâu crAPI, folder và script ba cấp, bản sao không chia sẻ metadata|
|TC-PV-04–06|Header, body, auth, event, script, variable, request và folder không hợp lệ|
|TC-PV-07–10|Biên byte, folder, JSON sâu 10.000 cấp, số nút và vòng tham chiếu|
|TC-PV-11–13|URL hợp lệ, query lặp hoặc tắt, fragment, thành phần sai kiểu hoặc lệch raw|
|TC-PV-14–16|Biến URL và method, ưu tiên nguồn, biến chưa xác định, biên 8 KiB|
|TC-PV-17–19|URL mơ hồ, thay đổi dấu phân cách sau resolve, biến folder cùng tên|
|TC-PV-20–21|URL và method sai định dạng, dữ liệu ngoài JSON, getter|

**Kết quả thực tế.** Typecheck và build đều thoát 0. Cả bản build trong sandbox và bản TypeScript qua tsx ngoài sandbox cùng đạt 85/85 ca, không cộng trùng hai lần chạy. tsx trong sandbox lỗi uv_os_get_passwd trước khi chạy test.

| File trong src/scripts | Kết quả mỗi lượt |
|---|---|
|test-scope.ts|8/8|
|test-collection-cases.ts|9/9|
|test-input.ts|13/13|
|test-variable-resolver.ts|14/14|
|test-postman-validation.ts|21/21|
|test-scope-gateway.ts|20/20, Backend nhận 16 request, đích redirect nhận 0|
|test-collection.ts|Đối chiếu riêng 49/49 request ALLOWED, 0 BLOCKED|

**Chạy lại GĐ 2 bằng Git Bash**

```bash
export NODE_USE_ENV_PROXY=0 npm_config_offline=true npm_config_update_notifier=false
npm run typecheck &&
npm run build &&
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway; do
  node "dist/scripts/test-$suite.js" || exit 1
done
```

Có thể thay dòng chạy node trong vòng lặp bằng `node --import tsx "src/scripts/test-$suite.ts" || exit 1`. Không chạy glob test vì có hai script Newman dùng môi trường thật.

**Giới hạn và điểm dừng.** Đếm tĩnh các dòng bắt đầu bằng pm.test trên fixture hiện tại, không suy ra số assertion đạt khi chạy. Chưa chạy Newman, script Postman hay gọi hệ thống ngoài. Schema hỗ trợ tập cấu trúc hiện tại, không xác thực mọi biến thể Postman, không phân giải biến động hoặc biến local tại runtime. Chưa kiểm soát đường kết nối của Runner. Chờ xác nhận GĐ 3 trước khi tích hợp Newman với Gateway.

### GĐ 3 · 14/12/2026 · Tích hợp Newman với Gateway trên loopback

Người dùng xác nhận đã push GĐ 2. Đã kiểm tra HEAD cục bộ `6a43196`, không truy cập remote. Các file untracked có từ trước được giữ nguyên.

```mermaid
flowchart TD
    A[File JSON cục bộ hoặc object] --> B[validateInput và validateCollection]
    S[Scope do Engine duyệt] --> B
    B --> C{Hợp lệ và hỗ trợ chạy tĩnh?}
    C -->|Không| D[Từ chối trước Newman]
    C -->|Có| E[Tạo Gateway theo phiên và origin]
    E --> F[Newman chỉ nhận request tĩnh trỏ tới Gateway]
    F --> G{Mã một lần, method, path, query và scope khớp?}
    G -->|Không| H[BLOCKED]
    G -->|Có| I[Mock Backend cố định]
    I --> J{3xx kèm Location?}
    J -->|Có| K[REDIRECT_BLOCKED]
    J -->|Không| L[ALLOWED kể cả Backend trả 403]
    H --> M[Đối chiếu với Newman theo request]
    K --> M
    L --> M
    M --> N[Đóng Gateway trong finally]
    F -->|Lỗi| N
```

#### Thay đổi và giới hạn

- `src/runners/newman.runner.ts` giữ runNewman và API đường dẫn, hỗ trợ object. Scope mặc định từ config hoặc đối số do mã Engine tin cậy cung cấp, không được lấy từ payload khi có Portal. Chỉ đọc file cục bộ một lần. Preflight phải cho phép toàn bộ collection. Dùng method và URL đã resolve, giữ prefix của url_mail. Không đưa file, Environment, URL gốc hoặc event cho Newman.
- Chỉ chạy HTTP trên 127.0.0.1 với header tĩnh thuộc danh sách hỗ trợ và body raw tĩnh. Từ chối script, proxy, auth khác noauth, file và tùy chọn chưa hỗ trợ. Từ chối khi có biến môi trường HTTP_PROXY, HTTPS_PROXY hoặc ALL_PROXY. Không chạy collection crAPI thật. Giới hạn mỗi request 30 giây, cả lượt Newman 120 giây để tránh giữ Gateway vô thời hạn. Chưa triển khai cô lập Docker hoặc chính sách tài nguyên GĐ 4–5.
- `src/gateways/gateway-session.ts` tạo listener cổng động riêng cho từng origin trong phiên, dùng lại trong cùng phiên. Giải phóng listener và kết nối trong finally, hủy HTTP Agent của Newman kể cả khi lỗi. `src/gateways/scope.gateway.ts` kiểm tra lại scope, method, path và query với mã ngẫu nhiên dùng một lần. Loại header nội bộ trước khi chuyển tiếp. API Gateway độc lập hai đối số vẫn dùng cho bộ test GĐ 1, không có bảng mã phiên.
- `src/types/gateway.types.ts` định nghĩa quyết định, mã HTTP gốc và vị trí request. Dữ liệu quyết định đi trong bộ nhớ. Không dựa vào header hoặc body do Backend trả. ALLOWED là được phép chuyển tiếp. Nếu Backend ngắt trước response, backendStatusCode là null, Gateway trả 502 và execution thất bại. BLOCKED và REDIRECT_BLOCKED cũng làm execution thất bại. 403 thật có thể là ALLOWED và NO_TESTS. PASSED không chứng minh assertion nghiệp vụ đạt. Kết quả chỉ dùng nhãn theo thứ tự và url=null để tránh lộ dữ liệu. Chưa có sanitizer tổng quát GĐ 7.

#### Kết quả đã chạy

Typecheck, build và git diff --check đạt. Cả bản build và tsx đều đạt 105/105, gồm 85 ca GĐ 2 và 20 ca mới. Cụ thể Scope 8, Collection 9, Input 13, Resolver 14, Postman 21, Gateway 20, Newman–Gateway 20. Bộ Gateway độc lập vẫn có 16 request tại Backend và 0 tại đích redirect. Preflight riêng đạt 49/49 với Environment cục bộ và 49/49 với file mẫu. Không cộng trùng hai lần chạy. tsx trong sandbox lỗi uv_os_get_passwd, đã chạy lại ngoài sandbox. Node 24 cảnh báo DEP0176 khi Newman 6.2.3 dùng fs.F_OK trong secure-fs.js, không sửa dependency.

| Ca trong src/scripts/test-newman-gateway.ts | Bằng chứng đạt |
|---|---|
|01–03|GET giữ query, POST giữ JSON, folder và hai origin, giữ nguyên input, không xuất query mẫu hoặc chuyển header nội bộ|
|04–06|Backend 403 tự khai bị chặn vẫn là ALLOWED. Đổi path sau preflight cả trong và ngoài scope đều bị BLOCKED, Backend nhận thêm 0|
|07|302 và 307 trả 403, không truy cập hai đích redirect, request tiếp theo được phép|
|08–11|Sai input, ngoài scope, thiếu biến, event ba cấp, file, proxy, auth đều dừng trước Newman|
|12–14|Hai execution đồng thời độc lập. Backend ngắt và lỗi đồng bộ Newman đều đóng listener|
|15–16|Gửi lại hoặc thiếu mã bị chặn tại Gateway. API file cục bộ chạy qua mock giữ prefix url_mail|
|17–20|Collection không tự mở rộng scope, lỗi callback đóng hai listener, từ chối HTTPS, phân biệt hai loại 403 cùng phiên và cùng origin|

TC-NG-05/06 chỉ sửa đường dẫn loopback tại ranh giới Newman trong test. TC-NG-14/18 giả lập lỗi thư viện. TC-NG-15 kiểm tra phiên Gateway trực tiếp. Bộ test không thực thi script Postman. Các kiểm tra đóng listener dùng kết nối lại nhận ECONNREFUSED.

#### Rà soát file để nhóm tái hiện

- GĐ 3 dùng độc lập `src/scripts/test-newman-gateway.ts`, hai module Gateway, Runner và `src/types/gateway.types.ts`. Mock tự tạo trong bộ nhớ hoặc thư mục tạm, không phụ thuộc crAPI. Có thể bổ sung các file này, tài liệu đã cập nhật và `tests/environments/crAPI.postman_environment.example.json` chỉ chứa hai URL loopback.
- Có thể bổ sung `src/scripts/test-scope.ts`, `test-collection-cases.ts`, `test-input.ts`, `test-collection.ts` sau khi rà soát diff. Hai script cuối dùng fixture cục bộ, không ghi log lỗi thô hoặc tên request từ fixture nhạy cảm khi chia sẻ. Các test Resolver, Postman và Gateway độc lập đã được Git theo dõi.
- Khoan đưa `test-newman.ts` (in toàn kết quả) và `test-newman-events.ts` (gọi Newman trực tiếp, bỏ qua luồng Gateway) vào bộ chạy chung. Không chạy hai script này. Không đưa .env hoặc Environment thật vào Git.
- Hai JSON crAPI untracked có nội dung tương đương sau bỏ lớp collection. Có 35 request dùng bearer, 26 body raw không rỗng và 72 dòng có lời gọi console trong script. Đây là dấu hiệu cần rà soát, chưa phải bằng chứng chứa bí mật thật. Không đưa hai bản thô vào Git. Muốn tái hiện đủ 85 ca cũ cần bản normalized đã rà soát, loại dữ liệu nhạy cảm và xác nhận quyền chia sẻ, vẫn giữ 49 request, 97 event, 58 pm.test. Chỉ tạo bản sao Environment mẫu theo tên file local nếu chưa có, không ghi đè file cá nhân.

#### Git Bash

```bash
export NODE_USE_ENV_PROXY=0 npm_config_offline=true npm_config_update_notifier=false
npm run typecheck && npm run build && node dist/scripts/test-newman-gateway.js

# Chỉ khi đã có fixture crAPI cục bộ được phép dùng cho validation
cp -n tests/environments/crAPI.postman_environment.example.json tests/environments/crAPI.postman_environment.json
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway newman-gateway; do
  node "dist/scripts/test-$suite.js" || exit 1
done
```

Đã dừng ở GĐ 3. Chưa chứng minh không thể bỏ qua Gateway qua đường mạng khác. Chờ xác nhận trước GĐ 4 về Docker Network Isolation và Postman Scripts.

### GĐ 4 · 16–17/12/2026 · Docker Network Isolation và Postman Scripts

Người dùng xác nhận GĐ 3, 105/105 và chọn mô hình ba container không có IP ngoài. HEAD cục bộ `73b7639`. Giữ nguyên file untracked cũ. Docker Desktop ban đầu tắt, đã khởi động để dùng Docker Engine Linux 29.1.3 và Compose 5.0.1. Đã tải image chính thức Node 24.17.0 và cài dependency khi build. Các lần chạy kiểm thử Docker dùng image local và `--pull never`.

```mermaid
flowchart LR
    H[Trình kiểm thử trên host] -->|Compose và kiểm chứng| R
    subgraph R[Runner · network none]
      N[Newman và script cố định] --> L[Relay loopback]
    end
    L -->|edge-ipc · gateway.sock| G[Gateway · network none]
    G -->|backend-ipc · mock.sock| B[Backend mock · network none]
    H -->|Đối chiếu quyết định| G
    H -->|Đọc bộ đếm| B
```

#### Mã và giới hạn tài nguyên

- `Dockerfile`, `.dockerignore`, `compose.yaml` build từ lockfile, chỉ lấy source cần thiết, không đưa fixtures thật, .env, .git, báo cáo, node_modules máy host hoặc Docker socket vào container. Không publish port. Mỗi dịch vụ chạy UID 1000, bỏ capability, no-new-privileges, rootfs chỉ đọc, tmpfs 16 MiB noexec, 0,5 CPU, RAM 256 MiB, 64 PID. Đây là giá trị mặc định cho mock.
- `src/isolation/contract.ts` định nghĩa scope và bốn đường dẫn giả lập. Dùng validateCollection của GĐ 2, kiểm tra namespace và quyền của tiến trình. `backend.ts` mở socket nội bộ, giữ bộ đếm riêng tại Backend. TCP 30080 chỉ lắng nghe trong namespace Backend để kiểm tra kết nối trực tiếp từ Runner.
- `src/isolation/gateway.ts` giữ danh sách mã một lần và quyết định riêng mỗi lần khởi động. `src/gateways/scope.gateway.ts` hỗ trợ thêm socket Backend do hệ thống chỉ định. GĐ 3 giữ cách gọi cũ. Runner chỉ đọc volume edge-ipc, Gateway chỉ đọc volume backend-ipc. Quyền đọc volume vẫn cho phép kết nối tới socket tương ứng.
- `src/isolation/runner.ts` thực hiện probe, kiểm tra lại khi Gateway dừng và sau khi khởi động lại. Chỉ nạp `src/isolation/trusted-fixture.ts` khi đã qua các bước trên trong cùng phiên. Relay loopback chuyển byte tới một socket cố định. Không chấp nhận script hoặc collection từ người dùng. Giới hạn 180 giây cho dịch vụ, 35 giây cho tiến trình kiểm tra, 22 giây Newman, 15 giây script, 3 giây mỗi request.
- `src/scripts/test-docker-isolation.ts` tạo project Compose riêng, kiểm tra Docker inspect, so sánh kết quả Gateway và Backend, gọi down --volumes trong finally. Chỉ dùng Docker Engine cục bộ. Không truyền quyền điều khiển Docker vào container.

#### Bằng chứng kiểm thử theo thứ tự

| Bước | Kết quả thực tế |
|---|---|
|Trước script|Ba container có NetworkMode none, chỉ có lo. Kiểm tra giới hạn tài nguyên và các mount đạt. Runner không có socket Backend (ENOENT), TCP trực tiếp bị từ chối (ECONNREFUSED), địa chỉ tài liệu TEST-NET không có tuyến (ENETUNREACH)|
|Gateway hoạt động|GET được duyệt đi qua, dùng lại mã bị chặn, request ngoài scope bị chặn, redirect 302 không được theo. Backend đếm [1, 1, 0, 0], ngoài kế hoạch 0|
|Gateway dừng|Kết nối socket thất bại, direct TCP và mạng ngoài vẫn bị từ chối. Bộ đếm Backend không đổi. Lượt kiểm tra mạng độc lập đã qua trước khi bổ sung script|
|Khởi động lại|Kiểm tra lại cấu hình Gateway, namespace Runner và probe bằng phiên mới trước khi chạy Newman|
|Script cố định|5/5 assertion gồm request chính 200, pm.sendRequest hợp lệ 200, ngoài scope 403, trực tiếp ECONNREFUSED, ngoài mạng ENETUNREACH|
|Đối chiếu cuối|Backend [2, 2, 1, 1] lần lượt là probe, redirect, main và script. Tổng 6 request dự kiến, ngoài kế hoạch 0. Gateway sau restart ghi ALLOWED, BLOCKED, BLOCKED, REDIRECT_BLOCKED, ALLOWED, ALLOWED, BLOCKED|
|Hồi quy|Typecheck và build thành công. 105/105 gồm Scope 8, Collection 9, Input 13, Resolver 14, Postman 21, Gateway 20 và Newman–Gateway 20. Preflight riêng 49/49. Không cộng assertion Docker vào số ca hồi quy|
|Chạy lại và dọn dẹp|Bản biên dịch và tsx đều đạt hồi quy. Chạy lại --network-only và bài Docker đầy đủ bằng tsx đều thoát 0. Kiểm tra Docker sau cùng còn 0 container và 0 volume mang tiền tố vnpt-g4-. Image local được giữ lại để chạy lại|

**Các lần lỗi và cách sửa.** Lượt script đầu chỉ đạt 3/5 vì Postman Sandbox vẫn tạo đối tượng response khi kết nối lỗi. Đổi hai assertion âm sang kiểm tra chính xác err.code và không có HTTP status. Lượt sau đạt 5/5 nhưng test tổng báo lỗi vì Newman ghi nhận hai kết nối bị từ chối trong run.failures. Fixture hiện yêu cầu chính xác hai lỗi ở sự kiện request, đúng thứ tự ECONNREFUSED và ENETUNREACH, không bỏ qua lỗi khác. Lượt Docker đầy đủ sau sửa trả exit 0. Logic này chỉ dùng trong fixture. Cảnh báo DEP0176 của Newman vẫn còn. tsx trong sandbox không khởi động được bộ hồi quy, đã chạy ngoài sandbox.

#### Git Bash tại thư mục Engine

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build &&
docker compose -p vnpt-g4-build -f compose.yaml config --quiet &&
docker compose -p vnpt-g4-build -f compose.yaml build runner &&
node --import tsx src/scripts/test-docker-isolation.ts --network-only &&
node --import tsx src/scripts/test-docker-isolation.ts

# Hồi quy khi có fixture cục bộ như mô tả ở GĐ 3
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway newman-gateway; do
  node --import tsx "src/scripts/test-$suite.ts" || exit 1
done
```

Nếu tsx bị giới hạn trong sandbox, sau build dùng `node dist/scripts/test-docker-isolation.js` cùng tùy chọn. Script kiểm tra tự tạo phiên và dọn tài nguyên. Không cần chạy compose up riêng.

**Giới hạn.** Bằng chứng chỉ áp dụng cho mô hình Docker mock này. Không kiểm thử Internet thật, không chạy collection crAPI thật, không cấp quyền script cho runNewman trên host. Chưa đánh giá arbitrary script hay kết nối Backend sản xuất. Dừng trước GĐ 5, chờ xác nhận.

### GĐ 5 · 17/12/2026 · Newman Runner và Runtime Enforcement

Mốc GĐ 4 do người dùng xác nhận và HEAD cục bộ là `7db5529`. Chỉ kiểm thử với Backend mock được phép. Không đổi branch, commit, push hoặc merge. Giữ nguyên các file untracked đã có.

#### Luồng thực thi

```text
Host   runNewman → validateInput → validateCollection → kế hoạch tĩnh
       → tạo project Compose riêng → kiểm tra cấu hình thực tế
       ├─ stdin → Gateway lưu kế hoạch trong tmpfs riêng
       └─ stdin → Runner kiểm tra cô lập → Newman → relay loopback
                                                     │ socket edge
                                                     ▼
                            mã một lần + thứ tự + scope tại Gateway
                                                     │ socket backend
                                                     ▼
                                                  Mock HTTP
Host   đối chiếu Newman + Gateway + Backend → hạ phiên → trả kết quả
```

| File | Thay đổi và mục đích |
|---|---|
|`src/runners/newman.runner.ts`|Giữ chữ ký `runNewman`, nhận object hoặc đường dẫn JSON cục bộ từ nguồn tin cậy. Tách chuẩn bị dữ liệu và tổng hợp kết quả. Chỉ đi qua Docker, không có tùy chọn chạy trực tiếp khi lỗi.|
|`src/runners/newman-runtime.ts`, `src/types/newman.types.ts`|Đóng gói lệnh gọi Newman, kiểm tra quan sát, giới hạn thời gian, đóng HTTP Agent, trả kiểu riêng và mã lỗi giới hạn. So sánh id, method và URL trong tiến trình. Không trả URL, query, body, mã phiên hoặc lỗi thô.|
|`src/isolation/plan.ts`, `install.ts`, `worker.ts`|Kiểm tra lại dữ liệu ở từng đầu nhận bằng Zod. Bản đăng ký Gateway gồm profile, method, path kèm query và mã một lần. Worker nhận thêm header được phép và raw body tĩnh. Không truyền collection, Environment nguyên bản hay mã script.|
|`src/isolation/docker-project.ts`, `execution.ts`|Chỉ dùng Docker cục bộ, tên project ngẫu nhiên. Kiểm tra namespace, volume, tài nguyên, không publish cổng. Truyền dữ liệu qua stdin, thu kết quả độc lập, gọi `down --volumes` trong `finally`. Lỗi dọn dẹp trả `CLEANUP_FAILED`.|
|`src/isolation/verify-runner.ts`, `relay.ts`, `runner.ts`, `trusted-fixture.ts`|Dùng chung kiểm tra mạng và relay tới socket Gateway cố định. Script nội bộ chỉ thuộc bài GĐ 4.|
|`src/isolation/gateway.ts`, `backend.ts`|Gateway nạp đăng ký một lần. Mock ghi dấu SHA-256 của method và path kèm query theo thứ tự trong tmpfs. Host đối chiếu từng request được chuyển tiếp, gồm cả request gốc bị chặn redirect. Dấu này không xác minh nội dung body hoặc header.|
|`src/gateways/scope.gateway.ts`, `src/types/gateway.types.ts`|Kiểm tra thứ tự trong phiên GĐ 5, tiêu thụ mã ngay khi nhận. Phân biệt Gateway timeout 504 và mất kết nối 502 với HTTP do Backend trả.|
|`src/gateways/gateway-session.ts`, `src/scripts/test-newman-gateway.ts`|Giữ 20 ca TCP loopback GĐ 3 bằng hàm riêng trong bộ test. Chỉ lấy được đích từ route do listener đang mở cấp. Các ca này kiểm tra thành phần dùng chung, đường vào Docker được kiểm tra riêng ở TC-RE-16–17.|
|`src/scripts/test-docker-isolation.ts`, `src/scripts/test-runtime-enforcement.ts`|Tái sử dụng điều phối Docker cho GĐ 4, thêm bộ kiểm thử GĐ 5 và kiểm tra lỗi tại ranh giới giữa các container.|
|`compose.yaml`, `.dockerignore`|Image `vnpt-engine-stage5:local`, chọn chế độ fixture, engine hoặc mock. Build lần đầu lỗi TS2307 do quy tắc bao gồm cả thư mục cha đưa mã điều phối host vào build nhưng thiếu module phụ thuộc. Thu hẹp danh sách file, build lại thành công.|
|`AGENTS.md`, `docs/ROADMAP.md`, `docs/PROGRESS.md`|Đồng bộ kiến trúc, phạm vi và bằng chứng kiểm thử.|

#### Chính sách và cách đọc kết quả

- Mỗi request phải nằm trong scope Engine cấp. Cả lô phải thuộc cùng một cấu hình có sẵn, `defaultScope` hoặc GET dưới `/api` của mock GĐ 4. Cả hai dùng cùng origin logic HTTP loopback cổng 30080. Backend thật không được kết nối. Không trộn quyền giữa cấu hình. `url` và `url_mail` có thể có prefix khác nhau.
- Giới hạn mặc định cho mock là 256 request mỗi lô và 2 MiB dữ liệu. Gateway chờ Backend 8 giây, Newman 10 giây mỗi request, 90 giây cho lượt chạy, 5 giây cho tùy chọn script dự phòng. Mốc 90 giây áp dụng cho Newman, không tính khởi tạo và dọn Docker. Fixture GĐ 4 giữ timeout riêng. API chung từ chối event, script, proxy, file và auth chưa hỗ trợ.
- `PASSED` yêu cầu quan sát khớp, đủ quyết định, không lỗi Newman và xác nhận từ mock. `requests.failed` là thống kê vận chuyển do Newman ghi nhận. Quyết định policy và lỗi chi tiết nằm ở `gateway`, `failureCode` và `executions`. Ví dụ Backend trả 403 vẫn có thể là `ALLOWED` với `NO_TESTS`. Lô tĩnh có 0 assertion. Lỗi xác thực, hạ tầng hoặc thiếu bằng chứng bắt buộc có thể kết thúc bằng exception đã giới hạn thông tin.

#### Kết quả kiểm thử

| Bộ kiểm thử | Quan sát |
|---|---|
|Typecheck, TypeScript build và Docker build|Đạt. Chạy được cả mã biên dịch và các bộ kiểm thử bằng tsx. Sandbox không khởi động được tsx cho bộ cũ, đã chạy lại ngoài sandbox.|
|Hồi quy GĐ 0–3|105/105 gồm 8 Scope, 9 Collection, 13 Input, 14 Resolver, 21 Postman, 20 Gateway, 20 tích hợp Newman–Gateway. Fixture thật chỉ kiểm tra tĩnh, preflight 49/49, 0 bị chặn.|
|GĐ 4|Chạy riêng `--network-only` rồi chạy bộ đầy đủ. 5/5 assertion fixture, mã lỗi kết nối đúng thứ tự ECONNREFUSED và ENETUNREACH. Backend [2, 2, 1, 1], ngoài kế hoạch 0.|
|TC-RE-01–05|5/5 từ chối input sai, thiếu biến, đích ngoài cấu hình, script, proxy, header nội bộ, lô quá giới hạn, khai báo Gateway không hợp lệ.|
|TC-RE-06–09|4/4 phát hiện thiếu, trùng, đảo thứ tự, sai vị trí, method, URL, HTTP status và lỗi vận chuyển trong dữ liệu mô phỏng.|
|TC-RE-10–12|3/3 kiểm tra cấu hình và mã lỗi timeout qua callback giả, lỗi khởi tạo, dọn phiên, bằng chứng Backend mâu thuẫn. Không chờ timeout execution thật 90 giây hoặc chạy script gây timeout.|
|TC-RE-13–15|3/3 từ chối route giả hoặc đã đóng, trộn quyền, thiếu thống kê.|
|TC-RE-16|Docker qua `runNewman` thành công với folder, hai biến, query lặp, raw body và GET, POST, PUT, PATCH, DELETE. 5 ALLOWED, không lộ dấu thử trong kết quả.|
|TC-RE-17|Docker qua `runNewman` trả đúng 403 Backend, 403 chặn redirect 302, 502 mất kết nối, 504 timeout Backend thực tế, 200 ở request kế tiếp. Lô trả FAILED như kỳ vọng.|
|TC-RE-18|Docker chặn cả ba request đảo thứ tự, đổi path cùng scope, dùng lại mã. 3 HTTP 403, Backend nhận 0.|
|TC-RE-19|Dừng Gateway sau đăng ký. Lỗi GATEWAY_UNAVAILABLE, Backend nhận 0.|
|TC-RE-20|Worker từ chối payload có event, Gateway chưa đăng ký trả BLOCKED và HTTP 403, Backend nhận 0.|

GĐ 5 đạt 20/20 gồm 15 ca cục bộ và 5 ca Docker. Tổng cộng 125/125 ca có đánh số ở GĐ 0–3 và GĐ 5. Không cộng lại preflight, probe mạng, 5 assertion GĐ 4 hay các lượt chạy lặp.

Đã kiểm tra sau lần chạy cuối. Cả hai tiền tố `vnpt-g4-` và `vnpt-g5-` đều còn 0 container và 0 volume. Giữ image local để chạy lại.

#### Chạy lại bằng Git Bash tại thư mục Engine

Cần Docker Linux cục bộ, nguồn build hoặc cache tin cậy, dependency Node đã cài và các fixture cục bộ đã mô tả ở GĐ 3. Lần này lớp cài dependency của Docker đã có trong cache. Docker Compose chạy phiên bằng `--no-build --pull never`.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build || exit 1
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway newman-gateway; do
  node --import tsx "src/scripts/test-$suite.ts" || exit 1
done
docker compose -p vnpt-g5-build -f compose.yaml config --quiet &&
docker compose -p vnpt-g5-build -f compose.yaml build runner &&
node --import tsx src/scripts/test-docker-isolation.ts --network-only &&
node --import tsx src/scripts/test-docker-isolation.ts &&
node --import tsx src/scripts/test-runtime-enforcement.ts --docker
```

Bỏ `--docker` ở lệnh cuối chỉ chạy 15 ca đầu. Nếu thiếu Docker, image hoặc bằng chứng cô lập, luồng tổng quát phải dừng. Không có chế độ tự chuyển qua host.

**Giới hạn còn lại**

- Chỉ có bằng chứng cho cấu hình Docker Linux và mock trên đây. Tin cậy host, daemon Docker, image và source của Engine. Không cấp quyền chạy script ngoài fixture nội bộ. Chưa kiểm chứng Backend sản xuất hoặc việc thu hồi tài nguyên khi host bị tắt đột ngột.
- Thư mục `reports/` có 0 file. Thiếu log đã làm sạch để truy nguyên assertion crAPI thất bại ở lần chạy 57/58. Không suy luận nguyên nhân từ 58 lời gọi tĩnh, không chạy `test-newman.ts` hay `test-newman-events.ts` với môi trường thật. Cảnh báo DEP0176 của Newman vẫn còn.
- Chưa làm Result Normalizer GĐ 6, sanitizer tổng quát, Portal, database, ZAP hoặc Schemathesis. Dừng chờ xác nhận.
