# VNPT N5.2 · Cặp 2 — Automated Testing Engine

## Kiến trúc
- Node.js, TypeScript strict, ESM NodeNext, Express, Newman, Zod. Import nội bộ dùng đuôi `.js` và `import type` khi thích hợp.
- `src/server.ts` khởi động `src/app.ts` trên IPv4 loopback. GET /api/health giữ nguyên. POST /api/executions đồng bộ chỉ dành cho mock cục bộ. Hợp đồng và mẫu dữ liệu ở `docs/API-CONTRACT.md`.
- `src/config/scope.config.ts` định nghĩa defaultScope. `src/validators` kiểm tra input, collection và scope. Preflight dùng `src/utils/variable-resolver.ts`. Gateway HTTP trong `src/gateways` dùng chung validateScope.
- `src/runners/newman.runner.ts` kiểm tra input, preflight và chỉ chạy kế hoạch tĩnh qua `src/isolation/execution.ts` trong Docker Linux. Mỗi phiên dùng Runner → Gateway → Backend mock, hai socket Unix riêng, không có mạng IP bên ngoài. Không tự chuyển sang chạy trên host khi có lỗi. `src/gateways/gateway-session.ts` phục vụ kiểm thử loopback GĐ 3.
- `src/routes/execution.routes.ts` kiểm tra truy cập trước khi đọc JSON. `src/controllers/execution.controller.ts` ánh xạ kết quả và lỗi HTTP. `src/services/execution.service.ts` nhận scope từ host, kiểm tra input, cấp một UUID v4, gọi runNewman, chuẩn hóa và lọc kết quả. Chỉ hỗ trợ NEWMAN, scope GET của mock trong `src/isolation/contract.ts`.
- Sau Runner, `src/normalizers/newman.normalizer.ts` nhận NewmanResult hoặc exception nội bộ và trả ExecutionResult định nghĩa trong `src/types/execution.types.ts`. Truyền ID do Service cấp, chỉ tự sinh khi gọi độc lập. Dùng mã lỗi giới hạn theo engine. Giữ nguyên hợp đồng runNewman. `src/sanitizers/result.sanitizer.ts` lọc báo cáo đã chuẩn hóa trên host. Chưa triển khai ZAP, Schemathesis hoặc cơ sở dữ liệu riêng.

## Target và Testing Scope
- Đọc [hợp đồng Target](docs/TARGET-CONTRACT.md) khi làm việc với GĐ 10–12. GĐ 10.1 chỉ có tài liệu và kiểu dữ liệu nội bộ trong `src/types/target.types.ts`, `src/types/execution-policy.types.ts`. Không gắn chúng vào API mock hoặc thay đổi `TestingScope` hiện tại.
- GĐ 10.2 định nghĩa `TrustedApprovalSource` chỉ đọc trong `src/types/approval-source.types.ts`. Nguồn giả và thao tác thay bản chụp chỉ thuộc `tests/fixtures/`. Không dùng fixture trong ứng dụng hoặc làm nguồn dự phòng. FOUND chưa xác nhận quyền chủ thể, thời gian và route.
- Portal quản lý dự án và thông tin Target. Chủ sở hữu hoặc đơn vị được ủy quyền duyệt phạm vi. Engine phải xác minh độc lập quyền của chủ thể và bản duyệt hiện hành từ nguồn tin cậy. Không nhận quyền tự khai qua ID, URL, Collection, Environment hoặc ép kiểu TypeScript.
- Mỗi Approved Scope gắn đúng một dự án, phiên bản Target, origin và phiên bản Scope với từng cặp method và path. Không tách thành danh sách độc lập, gộp nhiều Target hoặc tự chuyển phiên bản. Thay đổi địa chỉ phải được duyệt lại.
- Chỉ lập Execution Policy cho một phiên còn quyền. Thiếu bằng chứng, mất nguồn xác minh, hết hạn, thu hồi hoặc sai phiên bản thì từ chối. Thiết kế tích hợp sau này phải kiểm tra lại trước khi chuyển tiếp, giữ cleanup và không ghi bí mật hoặc Policy vào kết quả.
- Chỉ dùng dữ liệu giả cho các bước ngoại tuyến. Bảo toàn 230 ca GĐ 0–9, đếm riêng ca mới. Cần phê duyệt riêng trước khi thêm Target Connector, mở quyền mạng hoặc chạy lab. Không dùng Host Network hoặc fallback về host. API nội bộ mới còn chờ thống nhất với Cặp 1.

## Quy trình
- Đầu nhiệm vụ đọc file này, docs/PROGRESS.md, phần liên quan trong docs/ROADMAP.md và source cần thiết. Kiểm tra git status, bảo toàn thay đổi người dùng kể cả untracked. Không tự chuyển branch, commit hoặc push.
- Tái sử dụng code, giữ tên file, hàm, interface và kiến trúc. Giải thích và thống nhất thay đổi kiến trúc trước khi làm. Chỉ thực hiện giai đoạn đã được duyệt.
- Hướng dẫn bằng tiếng Việt, ghi đường dẫn, mục đích, lệnh Git Bash, file hoàn chỉnh, test case, kỳ vọng và kết quả thực tế. Vẽ sơ đồ cho luồng quan trọng.
- Sau mỗi nhiệm vụ chạy `npm run typecheck` (nghiệp vụ và test), `npm run build` và bộ liên quan. Cập nhật docs/PROGRESS.md, phân biệt kết quả lịch sử, lần chạy mới, lỗi và phần chưa kiểm chứng. Không cộng lượt chạy lặp, preflight hoặc assertion fixture vào số Test Case.
- GĐ 9 chuyển 13 script sang `tests/unit/` và `tests/integration/`. Test mới đặt trong `tests/e2e/`, dữ liệu giả và tiện ích ở `tests/fixtures/`. Giữ `src/scripts/` cũ ngoài build và npm. Không glob test. Đăng ký bộ mới trong `tests/run.ts` và mô tả trong README.
- Dùng `npm test` cho cục bộ, `npm run test:suite -- <tên>` để chọn bộ. `npm run docker:build` trước kiểm thử Docker. `npm run test:regression` chạy GĐ 0–8. `npm run test:e2e` khởi động bản build trong tiến trình con, dùng cổng động và khóa tự sinh. `npm run test:all` gộp cả hai. Chạy các bộ Docker tuần tự, đối chiếu tài nguyên trước và sau.
- Chạy riêng GĐ 10.2 bằng `npm run test:suite -- approval-source`. `npm test` và `npm run test:all` đối chiếu mốc cũ (214 hoặc 230) trước khi cộng 6 ca ngoại tuyến TC-TS. Không gộp các ca này vào 227 ca GĐ 0–8.
- Lệnh Docker qua tests/run.ts kiểm tra mạng bằng `tests/integration/test-docker-isolation.ts --network-only` trước khi cho phép fixture script cố định. Giữ đối chiếu kế hoạch, quan sát Newman, quyết định Gateway và dấu vết Backend. Không đưa collection thật, .env, quyền truy cập Docker hoặc script của người dùng vào container.
- Mặc định dùng fixture tổng hợp. Chỉ `npm run test:crapi` hoặc tùy chọn `--crapi` cho các bộ tĩnh mới được đọc bản normalized cục bộ cùng Environment mẫu. Không chạy collection, đưa file cá nhân vào Git hay dùng Environment thật. Tài liệu bàn giao gồm README và docs/API-CONTRACT.md.
- Khi tiếp tục sau gián đoạn, kiểm đếm container và volume phiên thử trước và sau khi chạy. Nếu còn tài nguyên, đối chiếu nhãn project, đường dẫn Compose và trạng thái container trước khi dọn riêng phiên tạm đã dừng.

## Bảo mật
- Chỉ kiểm thử hệ thống được cấp phép. Ưu tiên mock loopback. Không chạy collection thật hoặc truy cập Internet trong đợt kiểm thử GĐ 0–1. Không đọc bí mật, .env, node_modules, dist, .git khi không cần thiết. Không in token, mật khẩu, OTP, cookie, URL hoặc lỗi chứa bí mật.
- Scope phải do hệ thống phê duyệt. Bảo toàn nội dung Postman hợp lệ và kiểm tra đúng dữ liệu sẽ thực thi. Preflight và Newman Events không bảo đảm chặn request.
- Gateway chỉ chuyển tiếp đến target cố định được phép, chặn redirect. Kiểm chứng từ phía Backend. Chỉ kết luận enforcement đầy đủ khi đã kiểm thử cô lập mạng, request từ script, ngăn kết nối trực tiếp và tình huống Gateway dừng.
- Giới hạn thời gian, tài nguyên, quyền đọc file và mạng của execution. Làm sạch dữ liệu trước khi ghi log, lưu hoặc trả cho Portal.
- Phân biệt execution, assertion, HTTP và scope. COMPLETED chỉ xác nhận luồng thực thi. Lô tĩnh có NO_TESTS. Không suy luận lỗ hổng từ HTTP hoặc assertion. Thiếu bằng chứng bắt buộc hay dữ liệu mâu thuẫn phải trả INCOMPLETE. Không đưa kết quả thô, lỗi gốc hoặc dữ liệu từ collection vào log và đầu ra.
- Chỉ xuất bản sao từ `sanitizeResult` của kết quả nội bộ. Nếu hàm trả `null`, dừng xuất và không dùng nguồn làm dự phòng. Không ghi lỗi Zod, message, stack hay trường mở rộng. Khi bổ sung engine hoặc trường mới, khai báo tường minh giá trị được phép và kiểm thử giới hạn, tính bất biến và idempotence.
- API chỉ mở khi có `ENGINE_LOCAL_EXECUTION_TOKEN` đúng định dạng. Không lưu khóa trong Git hoặc frontend. Không nhận đường dẫn file, scope, executionId, tham số timeout hay tùy chọn chạy từ client. Chưa cho phép kết nối Portal thật hoặc đưa API ra mạng.
- Giới hạn một phiên cho Service dùng chung. HTTP 504 hoặc mất kết nối không được nhả chỗ trước khi Runner kết thúc cleanup. Nếu CLEANUP_FAILED, khóa phiên tiếp theo và kiểm tra tài nguyên. HTTP 200 có thể chứa COMPLETED, FAILED hoặc INCOMPLETE.
