# Tiến độ Postman – Newman

Ngày 14/12/2026 · Nhánh feature/newman-engine · Đã kiểm thử GĐ 2 của [lộ trình](ROADMAP.md). Dừng trước GĐ 3.

## Checklist 19 chức năng

| # | Chức năng | Bằng chứng và việc còn lại |
|---|---|---|
|1|Newman Runner|Lịch sử 49 request, 58 assertion, 57 đạt, 1 lỗi chưa rõ nguyên nhân|
|2|Input Validator|13/13. JSON crAPI bằng bản gốc sau validation, 49 request, 97 event, 58 pm.test tĩnh|
|3|Variable Resolver|14/14 độc lập cho hai nguồn Collection và Environment|
|4|Scope Validator|Đã chạy lại 8/8|
|5|Collection Preflight|9/9, 49/49 được phép. Bộ kiểm tra chung Postman GĐ 2 đạt 21/21|
|6|Runtime Observation|Lịch sử 49/49, chỉ quan sát|
|7|Runtime Enforcement|Đang làm, thiếu tích hợp và cô lập|
|8|Scope Gateway|Hồi quy GĐ 2 đạt 20/20 độc lập với mock loopback|
|9|Redirect Control|Gateway chặn 302 và 307, chưa xác minh Runner|
|10|Docker Network Isolation|Chưa triển khai|
|11|Request từ Postman Scripts|Chưa kiểm soát đầy đủ|
|12|Tích hợp Gateway và Newman|Chưa triển khai|
|13|Result Normalizer|Một phần trong Runner|
|14|Result Sanitizer|Chưa triển khai|
|15|Execution Service|Chưa triển khai|
|16|Execution Controller|Chưa triển khai|
|17|Execution Routes|Chưa triển khai|
|18|API Web Portal|Chỉ có health endpoint|
|19|Kiểm thử đầu cuối|Chưa triển khai|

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
