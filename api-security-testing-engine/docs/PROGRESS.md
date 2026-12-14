# Tiến độ Postman – Newman

Ngày 14/12/2026 · Nhánh feature/newman-engine · Đã duyệt GĐ 0–1 của [lộ trình](ROADMAP.md). Dừng trước GĐ 2.

## Checklist 19 chức năng

| # | Chức năng | Bằng chứng và việc còn lại |
|---|---|---|
|1|Newman Runner|Lịch sử 49 request, 58 assertion, 57 đạt, 1 lỗi chưa rõ nguyên nhân|
|2|Input Validator|Đã chạy lại 13/13, cần test bảo toàn dữ liệu|
|3|Variable Resolver|Có code, thiếu test độc lập|
|4|Scope Validator|Đã chạy lại 8/8|
|5|Collection Preflight|Đã chạy lại 9/9 và 49/49 được phép|
|6|Runtime Observation|Lịch sử 49/49, chỉ quan sát|
|7|Runtime Enforcement|Đang làm, thiếu tích hợp và cô lập|
|8|Scope Gateway|Đạt 20/20 độc lập với mock loopback|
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

Đã dừng sau GĐ 1. Chờ xác nhận GĐ 2 để kiểm tra bảo toàn dữ liệu Postman, URL và biến. Chưa chứng minh Newman bắt buộc qua Gateway hoặc cô lập mạng.
