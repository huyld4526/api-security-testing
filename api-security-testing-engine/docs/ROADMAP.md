# Lộ trình Postman – Newman

Đây là kế hoạch. Kết quả thực tế và phạm vi đã duyệt nằm trong [PROGRESS.md](PROGRESS.md).

## 0. Tài liệu và mốc kiểm thử ban đầu
Tạo AGENTS.md, ROADMAP.md và PROGRESS.md. Kiểm tra Git, typecheck và chạy các test validator, preflight ngoại tuyến. Đối chiếu kết quả lịch sử. Xác minh cảnh báo dependency riêng khi được phép truy cập registry.

## 1. Scope Enforcement Gateway
Hoàn thiện src/scripts/test-scope-gateway.ts bằng node:http và node:assert/strict. Dùng mock loopback, cổng động. TC-GW-01–03 kiểm tra target, 04–06 GET, POST và query, 07–10 chặn path, method, định dạng và mã hóa, 11–12 Host và hop-by-hop, 13–14 redirect, 15–17 lỗi HTTP và mất Backend, 18 ngắt kết nối, 19 chuỗi request, 20 đóng server. Đếm request ở Backend và đích redirect, sửa lỗi Gateway, chạy hồi quy. Cần đạt 20/20 và không chuyển tiếp request bị từ chối.

## 2. Validator và dữ liệu Postman
Kiểm tra giới hạn kích thước, độ sâu, URL và biến động. Test riêng Variable Resolver. Bảo toàn auth, header, body, event, script hợp lệ, đối chiếu URL raw với cấu trúc và dữ liệu thực thi. Kiểm tra đủ 49 request và 58 lời gọi pm.test trên fixture hiện tại.

## 3. Tích hợp Newman và Gateway
Quản lý Gateway theo execution, xử lý cả url và url_mail. Kiểm thử collection giả lập qua mock, ghi nhận quyết định scope, redirect và đóng tài nguyên cả khi lỗi. Phân biệt 403 của Backend với Gateway. Kiểm chứng luồng ứng dụng riêng với cô lập mạng.

## 4. Docker Network Isolation và Postman Scripts
Mô hình đã thống nhất dùng ba container Docker Linux với `network_mode: none`. Mỗi chặng có một Unix socket riêng. Runner chỉ thấy volume phía Gateway ở chế độ chỉ đọc. Gateway kiểm tra scope, mã một lần và kế hoạch trước khi gửi qua socket cố định của Backend mock. Không publish port hoặc mount mã nguồn, Environment thật hay Docker socket.

1. Build từ lockfile và kiểm tra container thực tế, giới hạn filesystem, CPU, RAM, số tiến trình và thời gian.
2. Chạy `test-docker-isolation.ts --network-only`, kiểm tra cả đường cho phép, kết nối bị từ chối, replay, redirect và Gateway dừng. Đối chiếu bộ đếm ở Backend.
3. Chỉ sau khi đạt bước 2, chạy thử script cố định trong container. Mỗi lượt kiểm tra lại mạng, kể cả sau khi khởi động lại Gateway. Xác nhận `pm.sendRequest` theo đúng chính sách và không có request ngoài kế hoạch tại mock.
4. Chạy hồi quy GĐ 0–3, ghi kết quả vào [PROGRESS.md](PROGRESS.md). Không mở quyền chạy script từ người dùng, không cấp kết nối đến hệ thống thật. Giữ luồng loopback GĐ 3 riêng với bài kiểm thử Docker.

## 5. Runner và Runtime Enforcement
Định kiểu kết quả, timeout execution và script, phân loại lỗi, gắn observation với quyết định Gateway, bảo đảm cleanup. Kiểm thử end-to-end trong môi trường cô lập được cấp phép. Điều tra assertion thất bại lịch sử bằng log đã làm sạch.

**Kết quả ngày 17/12/2026** · Đạt kiểm thử trên Docker Linux với Backend mock. Giữ ranh giới mạng của GĐ 4.

1. `runNewman` kiểm tra dữ liệu và scope, lập kế hoạch tĩnh theo từng phiên. Không truyền event hoặc script từ input và không chạy lại trên host nếu Docker hay Gateway gặp lỗi.
2. Gateway nạp kế hoạch riêng, kiểm tra mã một lần, thứ tự, method, đường dẫn kèm query và scope trước khi chuyển tiếp. Runner chỉ truy cập được socket phía Gateway.
3. Đối chiếu Newman, quyết định Gateway và request ghi tại mock. Kiểm tra riêng 403, redirect, ngắt kết nối, timeout, đăng ký thiếu, request bị thay đổi và Gateway dừng. Hạ từng project trong `finally`.
4. Kết quả 20/20 TC-RE, 105/105 hồi quy, preflight 49/49 và 5/5 assertion của fixture cố định GĐ 4. Xem [bằng chứng và lệnh chạy](PROGRESS.md).

**Còn mở** · Chưa có log đã làm sạch cho assertion crAPI lịch sử 57/58. Không chạy lại collection thật. Phạm vi đã kiểm thử chỉ bao gồm mock và fixture nội bộ. Chờ xác nhận trước GĐ 6.

## 6. Result Normalizer
Tái sử dụng logic Runner trong src/normalizers/newman.normalizer.ts. Định nghĩa src/types/execution.types.ts gồm định danh, engine, trạng thái, thời gian, thống kê, request, assertion, scope và lỗi. Test kết quả đạt, thất bại, bỏ qua, thiếu response và bị chặn.

**Kết quả ngày 17/12/2026** · Đã kiểm thử adapter Newman, giữ nguyên hợp đồng `runNewman()` của GĐ 5 tại `d900584`.

1. Chuẩn hóa `NewmanResult` hoặc exception nội bộ thành `ExecutionResult`. Tách trạng thái execution, assertion, mã HTTP quan sát, mã Backend và quyết định Gateway.
2. Từ chối dữ liệu sai cấu trúc. Đối chiếu hai bản quyết định, vị trí, bộ đếm, thời gian và mã lỗi. Bằng chứng thiếu hoặc mâu thuẫn trả INCOMPLETE. Không tự kết luận lỗ hổng.
3. Lô tĩnh giữ NO_TESTS. Chỉ thử các trạng thái assertion có dữ liệu bằng fixture giả lập, giữ nguyên giới hạn script và target.
4. Đạt 32/32 TC-RN và 125/125 hồi quy. Kiểm tra mạng, preflight 49/49 và 5/5 assertion trong fixture GĐ 4 đều đạt. Xem [tiến độ, mẫu JSON và lệnh chạy](PROGRESS.md).

Người dùng đã xác nhận GĐ 6 tại commit `f209c94`.

## 7. Result Sanitizer
Xây dựng src/sanitizers/result.sanitizer.ts. Kiểm thử URL, query, header, cookie, token, OTP, mật khẩu giả, assertion error, stack trace và giới hạn báo cáo. Xác minh cả log lẫn kết quả trả ra đều an toàn.

**Kết quả ngày 17/12/2026** · Đã kiểm thử chính sách đầu ra Newman trên nền GĐ 6 tại `f209c94`.

1. `sanitizeResult` chỉ nhận kết quả nội bộ đã chuẩn hóa. Kiểm tra JSON trước khi sao chép và lọc bằng Zod theo từng cấp. Giữ nguyên hợp đồng ExecutionResult.
2. Đối chiếu số liệu, mã HTTP, quyết định Gateway, lỗi, assertion và giới hạn đầu ra. Trả `null` khi không thể tạo báo cáo an toàn. Nơi gọi phải dừng xuất nếu nhận null.
3. Đạt 36/36 TC-RS và 157/157 hồi quy. Preflight 49/49, mạng Docker và 5/5 assertion fixture đều đạt. Xem [ví dụ trước và sau, giới hạn và lệnh chạy](PROGRESS.md).
4. Sau gián đoạn, đã đối chiếu và dọn đúng phiên Compose cũ theo nhãn của workspace. Nghiệm thu lại đạt 193/193 ca. Trước và sau lượt Docker mới đều còn 0 container và 0 volume kiểm thử.

Người dùng đã nghiệm thu và xác nhận GĐ 7 tại commit `5df3983`.

## 8. Execution Service, Controller và Routes
Service điều phối input → scope đã duyệt → preflight → execution cô lập và cleanup → normalize → sanitize. Controller ánh xạ HTTP và lỗi an toàn. Routes gắn kiểm tra quyền vào app.ts. Kiểm thử quyền truy cập, input sai, scope bị từ chối và execution hợp lệ.

**Kết quả ngày 17/12/2026** · Đã kiểm thử GĐ 8 trên nền `5df3983` bằng HTTP loopback và Docker Linux mock.

1. `POST /api/executions` đồng bộ, mặc định tắt, chỉ nhận NEWMAN với khóa cục bộ và scope mock do Engine cấp. Giữ nguyên health. Xem [hợp đồng bàn giao cho Cặp 1](API-CONTRACT.md).
2. Service cấp một ID cho phiên, giữ chỗ cho đến khi Runner hoàn tất và dọn Docker. Sau lỗi cleanup, dừng nhận phiên. Chỉ xuất báo cáo đã qua Sanitizer, phân biệt lỗi HTTP với trạng thái thực thi và quyết định Gateway.
3. Typecheck, Build, Docker Build đạt. [Nhật ký](PROGRESS.md) ghi 193/193 hồi quy và 34/34 TC-EX gồm 4 ca HTTP qua Docker. Kiểm tra tài nguyên cuối lượt còn 0 container và 0 volume thử nghiệm.
4. Chưa thống nhất danh tính, quyền theo dự án và ánh xạ scope với Portal thật. Dừng chờ xác nhận trước GĐ 9.

## 9. Kiểm thử đầu cuối và tài liệu
Tổng hợp unit, integration, regression, E2E và Portal. Xác minh validation, enforcement, script, redirect, isolation, timeout, giới hạn tài nguyên và sanitizer. Cấu hình npm test, hoàn thiện README, sơ đồ, PROGRESS và báo cáo kết quả cùng các giới hạn còn lại.
