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
4. Chưa thống nhất danh tính, quyền theo dự án và ánh xạ scope với Portal thật. Người dùng đã nghiệm thu GĐ 8 tại `969a8b7`.

## 9. Kiểm thử đầu cuối và tài liệu
Tổng hợp unit, integration, regression, E2E và Portal. Xác minh validation, enforcement, script, redirect, isolation, timeout, giới hạn tài nguyên và sanitizer. Cấu hình npm test, hoàn thiện README, sơ đồ, PROGRESS và báo cáo kết quả cùng các giới hạn còn lại.

**Tổ chức GĐ 9** · Sau khi người dùng xác nhận, chuyển 5 bộ sang `tests/unit/` và 8 bộ sang `tests/integration/`. Giữ tên và mã ca cũ. Các đường dẫn trước GĐ 9 trong nhật ký phản ánh thời điểm chạy. Dùng [README](../README.md) cho lệnh hiện hành. Bản chia sẻ dùng mẫu tổng hợp, chế độ đối chiếu crAPI tĩnh dùng file riêng được phép trên máy.

E2E sử dụng backend Portal giả lập gọi bản build qua HTTP ở tiến trình khác. Kiểm tra từ chối cả lô, timeout của mock, kết quả sau lỗi, ngắt kết nối và tái sử dụng cùng Engine sau cleanup. Đối chiếu HTTP, báo cáo được lọc, stdout, stderr và tài nguyên Docker. Xem [kết quả từng bộ](PROGRESS.md) và [hợp đồng HTTP](API-CONTRACT.md).

**Kết quả ngày 17/12/2026** · Typecheck, Build và Docker Build đạt. Hồi quy với crAPI tĩnh đạt 227/227. Lệnh npm run test:all dùng mẫu chia sẻ đạt 230/230 gồm 3 ca E2E mới. Kiểm tra mạng và 5 assertion fixture đạt, không còn container hoặc volume thử nghiệm. Dừng sau GĐ 9, chờ xác nhận.

### Khoảng cách tới crAPI thật

Chỉ phân tích tĩnh bản normalized trên máy. Hai bản JSON cục bộ tương đương sau khi bỏ lớp collection. Các số dưới đây mô tả dữ liệu cụ thể của dự án, không khẳng định đặc tính của mọi phiên bản crAPI.

| Khía cạnh | Hiện trạng và bằng chứng | Điều kiện trước khi mở rộng |
|---|---|---|
|Kết nối|Gateway hiện chỉ có socket Unix cố định tới Backend mock. Loopback trong container khác loopback của host.|Thống nhất sơ đồ môi trường lab riêng, chủ sở hữu và điểm đích đã phê duyệt. Phải giữ Runner cô lập, chỉ Gateway được chuyển tiếp. Kiểm chứng lại việc dừng Gateway, không fallback, không theo redirect và không có đường kết nối ngoài kế hoạch.|
|Target và Testing Scope|API ghim profile mock GET dưới /api. defaultScope cho preflight và kế hoạch Engine không cấp kết nối crAPI. 49/49 chỉ nói về kiểm tra tĩnh.|Cặp 1 cung cấp mã dự án và danh tính đã xác thực. Engine ánh xạ sang phiên bản policy đã duyệt, tách origin, path, method và phạm vi mail. Từ chối quyền hết hạn, thiếu hoặc mâu thuẫn.|
|HTTP methods|20 GET, 26 POST, 1 PUT, 2 DELETE. Runner có thể xử lý năm method tĩnh trong profile Engine trên mock.|Thống nhất quyền cho từng thao tác, dữ liệu thử có thể phục hồi và quy trình hoàn nguyên. Kiểm chứng trước trên mock.|
|Authentication và Authorization|35 request khai báo Bearer. Runner tĩnh không nhận auth tùy ý. Khóa local chỉ xác thực người gọi Engine.|Tách danh tính gọi Engine khỏi tài khoản lab. Thống nhất quyền tối thiểu, vòng đời, thu hồi và nơi giữ bí mật theo phiên. Không chuyển khóa của Portal thành thông tin xác thực target.|
|Header và body|47 request có header bật ngoài danh sách tĩnh. 26 body raw có nội dung, 17 chứa biến. Chỉ đếm request, không trích giá trị.|Đánh giá từng trường cần thiết. Thiết kế schema và giới hạn sau thay biến. Không cho sửa header điều khiển định tuyến, mã một lần, Host hoặc proxy.|
|Biến giữa các request|15 URL raw có placeholder khác hai biến gốc. 67 event có mẫu gọi set hoặc unset trên nguồn biến. Resolver hiện chỉ phân giải tĩnh một lượt.|Mô hình hóa phụ thuộc và trạng thái riêng từng phiên. Kiểm tra lại giá trị sau phân giải và quyết định của Gateway trước mọi chuyển tiếp. Không chia sẻ giá trị giữa phiên.|
|Script và assertion|97 event, 58 dòng gọi pm.test, 72 lần xuất hiện console. Chưa thấy chuỗi pm.sendRequest trên bản này. Luồng API vẫn NO_TESTS.|Rà soát và cấp quyền riêng cho từng fixture tin cậy, kiểm soát log, thời gian, tài nguyên và dữ liệu trả về. Cần bằng chứng assertion runtime trước khi mở hợp đồng. Chưa đủ log sạch để giải thích kết quả lịch sử 57/58.|
|Runtime Enforcement|Mock đối chiếu method và path kèm query theo thứ tự. Chưa chứng thực toàn bộ header và body. Không suy luận quyền từ việc không tìm thấy pm.sendRequest bằng đếm tĩnh.|Giữ cơ chế fail-closed cho cả request chính và mọi request phát sinh, kiểm chứng độc lập ở phía nhận, dừng xuất nếu báo cáo không an toàn.|
|Portal|POST đồng bộ, một phiên mỗi instance, khóa local. Chưa có quyền người dùng theo dự án hoặc tra cứu trạng thái.|Thống nhất phân quyền, kênh truyền, hạn mức, trách nhiệm sau mất kết nối, thời hạn giữ báo cáo và quy tắc hiển thị COMPLETED, FAILED, INCOMPLETE.|

**Trình tự đề xuất sau GĐ 9, cần phê duyệt riêng**

1. Chốt chủ sở hữu lab, mô hình quyền, dữ liệu thử và tiêu chí nghiệm thu với Cặp 1. Xác nhận riêng từng target, tránh mở rộng defaultScope để xử lý lỗi preflight.
2. Rà soát khả năng biểu diễn collection bằng dữ liệu giả và mock. Kiểm chứng header, body, biến, quyền thao tác và cơ chế làm sạch trước khi đánh giá script.
3. Đánh giá thiết kế kết nối giới hạn cho Gateway và kiểm chứng lại ranh giới mạng trên môi trường thử được duyệt. Chỉ xem xét fixture script đã kiểm soát khi có bằng chứng cô lập và kiểm soát mọi request phát sinh.
4. Nghiệm thu hợp đồng báo cáo, đối chiếu bằng chứng hai phía và điều kiện thu hồi tài nguyên với Portal. Chỉ lên lịch chạy lab sau phê duyệt. Chưa thực hiện bất kỳ thay đổi kết nối hay quyền nào ở các bước đề xuất này.
