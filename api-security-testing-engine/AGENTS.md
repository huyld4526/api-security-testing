# VNPT N5.2 · Cặp 2 — Automated Testing Engine

## Kiến trúc
- Node.js, TypeScript strict, ESM NodeNext, Express, Newman, Zod. Import nội bộ dùng đuôi `.js` và `import type` khi thích hợp.
- `src/server.ts` khởi động `src/app.ts`. Hiện Express chỉ có GET /api/health.
- `src/config/scope.config.ts` định nghĩa defaultScope. `src/validators` kiểm tra input, collection và scope. Preflight dùng `src/utils/variable-resolver.ts`. Gateway HTTP trong `src/gateways` dùng chung validateScope.
- `src/runners/newman.runner.ts` kiểm tra input, preflight và chỉ chạy kế hoạch tĩnh qua `src/isolation/execution.ts` trong Docker Linux. Mỗi phiên dùng Runner → Gateway → Backend mock, hai socket Unix riêng, không có mạng IP bên ngoài. Không tự chuyển sang chạy trên host khi có lỗi. `src/gateways/gateway-session.ts` phục vụ kiểm thử loopback GĐ 3.
- Luồng dự kiến là routes → controller → service → validation → Runner cô lập qua Gateway → normalizer → sanitizer. Dùng kiểu chung trong `src/types`, tách chi tiết từng công cụ. Chưa triển khai ZAP, Schemathesis hoặc cơ sở dữ liệu riêng.

## Quy trình
- Đầu nhiệm vụ đọc file này, docs/PROGRESS.md, phần liên quan trong docs/ROADMAP.md và source cần thiết. Kiểm tra git status, bảo toàn thay đổi người dùng kể cả untracked. Không tự chuyển branch, commit hoặc push.
- Tái sử dụng code, giữ tên file, hàm, interface và kiến trúc. Giải thích và thống nhất thay đổi kiến trúc trước khi làm. Chỉ thực hiện giai đoạn đã được duyệt.
- Hướng dẫn bằng tiếng Việt, ghi đường dẫn, mục đích, lệnh Git Bash, file hoàn chỉnh, test case, kỳ vọng và kết quả thực tế. Vẽ sơ đồ cho luồng quan trọng.
- Sau mỗi nhiệm vụ chạy `npm run typecheck` và test liên quan bằng `node --import tsx src/scripts/<tên>.ts`. Cập nhật docs/PROGRESS.md, phân biệt code, kết quả lịch sử, kết quả chạy mới, lỗi và việc còn lại. Chỉ đánh dấu đạt khi có bằng chứng.
- GĐ 4 dùng `src/scripts/test-docker-isolation.ts` và `src/isolation/` với ba container Linux không nối mạng IP bên ngoài. Chạy bước `--network-only` trước. Chỉ dùng fixture script cố định trong Runner Docker sau khi kiểm chứng cô lập. Không đưa fixture thật, .env hoặc Docker socket vào container.
- GĐ 5 kiểm tra `src/scripts/test-runtime-enforcement.ts --docker` sau khi build image và kiểm tra mạng. Đối chiếu kế hoạch với quan sát Newman, quyết định Gateway và dấu vết tại Backend mock. Giữ script từ input ở trạng thái tắt.

## Bảo mật
- Chỉ kiểm thử hệ thống được cấp phép. Ưu tiên mock loopback. Không chạy collection thật hoặc truy cập Internet trong đợt kiểm thử GĐ 0–1. Không đọc bí mật, .env, node_modules, dist, .git khi không cần thiết. Không in token, mật khẩu, OTP, cookie, URL hoặc lỗi chứa bí mật.
- Scope phải do hệ thống phê duyệt. Bảo toàn nội dung Postman hợp lệ và kiểm tra đúng dữ liệu sẽ thực thi. Preflight và Newman Events không bảo đảm chặn request.
- Gateway chỉ chuyển tiếp đến target cố định được phép, chặn redirect. Kiểm chứng từ phía Backend. Chỉ kết luận enforcement đầy đủ khi đã kiểm thử cô lập mạng, request từ script, ngăn kết nối trực tiếp và tình huống Gateway dừng.
- Giới hạn thời gian, tài nguyên, quyền đọc file và mạng của execution. Làm sạch dữ liệu trước khi ghi log, lưu hoặc trả cho Portal.
