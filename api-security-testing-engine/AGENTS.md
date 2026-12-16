# VNPT N5.2 · Cặp 2 — Automated Testing Engine

## Kiến trúc
- Node.js, TypeScript strict, ESM NodeNext, Express, Newman, Zod. Import nội bộ dùng đuôi `.js` và `import type` khi thích hợp.
- `src/server.ts` khởi động `src/app.ts` trên IPv4 loopback. GET /api/health giữ nguyên. POST /api/executions đồng bộ chỉ dành cho mock cục bộ. Hợp đồng và mẫu dữ liệu ở `docs/API-CONTRACT.md`.
- `src/config/scope.config.ts` định nghĩa defaultScope. `src/validators` kiểm tra input, collection và scope. Preflight dùng `src/utils/variable-resolver.ts`. Gateway HTTP trong `src/gateways` dùng chung validateScope.
- `src/runners/newman.runner.ts` kiểm tra input, preflight và chỉ chạy kế hoạch tĩnh qua `src/isolation/execution.ts` trong Docker Linux. Mỗi phiên dùng Runner → Gateway → Backend mock, hai socket Unix riêng, không có mạng IP bên ngoài. Không tự chuyển sang chạy trên host khi có lỗi. `src/gateways/gateway-session.ts` phục vụ kiểm thử loopback GĐ 3.
- `src/routes/execution.routes.ts` kiểm tra truy cập trước khi đọc JSON. `src/controllers/execution.controller.ts` ánh xạ kết quả và lỗi HTTP. `src/services/execution.service.ts` nhận scope từ host, kiểm tra input, cấp một UUID v4, gọi runNewman, chuẩn hóa và lọc kết quả. Chỉ hỗ trợ NEWMAN, scope GET của mock trong `src/isolation/contract.ts`.
- Sau Runner, `src/normalizers/newman.normalizer.ts` nhận NewmanResult hoặc exception nội bộ và trả ExecutionResult định nghĩa trong `src/types/execution.types.ts`. Truyền ID do Service cấp, chỉ tự sinh khi gọi độc lập. Dùng mã lỗi giới hạn theo engine. Giữ nguyên hợp đồng runNewman. `src/sanitizers/result.sanitizer.ts` lọc báo cáo đã chuẩn hóa trên host. Chưa triển khai ZAP, Schemathesis hoặc cơ sở dữ liệu riêng.

## Quy trình
- Đầu nhiệm vụ đọc file này, docs/PROGRESS.md, phần liên quan trong docs/ROADMAP.md và source cần thiết. Kiểm tra git status, bảo toàn thay đổi người dùng kể cả untracked. Không tự chuyển branch, commit hoặc push.
- Tái sử dụng code, giữ tên file, hàm, interface và kiến trúc. Giải thích và thống nhất thay đổi kiến trúc trước khi làm. Chỉ thực hiện giai đoạn đã được duyệt.
- Hướng dẫn bằng tiếng Việt, ghi đường dẫn, mục đích, lệnh Git Bash, file hoàn chỉnh, test case, kỳ vọng và kết quả thực tế. Vẽ sơ đồ cho luồng quan trọng.
- Sau mỗi nhiệm vụ chạy `npm run typecheck` và test liên quan bằng `node --import tsx src/scripts/<tên>.ts`. Cập nhật docs/PROGRESS.md, phân biệt code, kết quả lịch sử, kết quả chạy mới, lỗi và việc còn lại. Chỉ đánh dấu đạt khi có bằng chứng.
- GĐ 4 dùng `src/scripts/test-docker-isolation.ts` và `src/isolation/` với ba container Linux không nối mạng IP bên ngoài. Chạy bước `--network-only` trước. Chỉ dùng fixture script cố định trong Runner Docker sau khi kiểm chứng cô lập. Không đưa fixture thật, .env hoặc Docker socket vào container.
- GĐ 5 kiểm tra `src/scripts/test-runtime-enforcement.ts --docker` sau khi build image và kiểm tra mạng. Đối chiếu kế hoạch với quan sát Newman, quyết định Gateway và dấu vết tại Backend mock. Giữ script từ input ở trạng thái tắt.
- GĐ 6 chạy `node --import tsx src/scripts/test-newman-normalizer.ts` cho ca cục bộ. Thêm `--docker` sau kiểm tra mạng để kiểm thử cả đường đi từ Runner đến Normalizer.
- GĐ 7 chạy `node --import tsx src/scripts/test-result-sanitizer.ts` và thêm `--docker` sau kiểm tra mạng để kiểm thử Runner → Normalizer → Sanitizer. Chỉ dùng dữ liệu nhạy cảm giả lập trong fixture.
- GĐ 8 chạy `node --import tsx src/scripts/test-execution-api.ts` cho 30 ca cục bộ, thêm `--docker` sau kiểm tra mạng để chạy tổng cộng 34 ca. Bộ test tự sinh khóa trong bộ nhớ, tự mở HTTP loopback và so sánh tài nguyên Docker trước và sau. Chạy tuần tự các bộ Docker.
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
