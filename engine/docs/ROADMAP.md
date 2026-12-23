# Lộ trình Postman – Newman

Đây là kế hoạch. Kết quả thực tế và phạm vi đã duyệt nằm trong [PROGRESS.md](PROGRESS.md).

**Mốc `c78f12d`** · G11 đã nghiệm thu 418 ca. G12 bổ sung [REST v2](API-CONTRACT.md#execution-api-v2) trên [Target Docker cô lập](TARGET-CONTRACT.md#g12--target-tcp-đã-duyệt). Giữ v1, không sử dụng lại [phiên R3](CRAPI-LAB-APPROVAL.md#kết-quả-phiên-r3).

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

## 10. Target Integration

**Mục tiêu** · Xác minh quyền của người chạy và phạm vi của từng Target trước khi xem xét kết nối lab. Tách nguồn phê duyệt khỏi dữ liệu Portal tự khai. Giữ luồng mock phục vụ hồi quy.

| Bước | Sản phẩm và tiêu chí kiểm tra |
|---|---|
| 10.1 · Target Contract & Approved Scope Model | [Hợp đồng nội bộ](TARGET-CONTRACT.md), kiểu Target, Approved Scope và Execution Policy, trách nhiệm các bên, vòng đời và danh mục ca 10.2–10.4. Đã nghiệm thu tại `06ba7bc` |
| 10.2 · Nguồn phê duyệt giả lập | Interface chỉ đọc, hai dự án giả, bản chụp dữ liệu, xử lý mất nguồn, mâu thuẫn, đổi phiên bản và thu hồi. [Sáu ca TC-TS](../tests/e2e/test-approval-source.ts) đã nghiệm thu tại `6002a04` |
| 10.3 · Target Validator | [Validator ngoại tuyến](../src/validators/target.validator.ts) kiểm tra cấu trúc, origin chuẩn, dự án và phiên bản với nguồn hiện hành. [TC-TV](../tests/e2e/test-target-validator.ts) đạt 7/7 tại `d46acd4` |
| 10.4 · Scope Policy Validator | [Validator ngoại tuyến](../src/validators/scope-policy.validator.ts) đối chiếu quyền chủ thể độc lập, bản duyệt, hiệu lực, thu hồi, revision, cặp method và path, hạn mức. [TC-SP](../tests/e2e/test-scope-policy-validator.ts) đạt 11/11, cục bộ 238/238 tại `81d43ec` |
| 10.5 · Input Integration | [Kiểm tra đầu vào](../src/validators/input-integration.validator.ts) theo [hợp đồng nội bộ](TARGET-CONTRACT.md#8-input-integration). Giữ biến Target cho Engine, đối chiếu origin sau phân giải và xét toàn lô qua GĐ 10.4. [TC-II](../tests/e2e/test-input-integration.ts) đạt 12/12, cục bộ 250/250 tại `bfdde02` |
| 10.6 · Execution Plan | [Lập kế hoạch ngoại tuyến](../src/services/execution-plan.ts) từ cùng lô đã xét, gắn một Policy và một Target với phiên. [Hợp đồng](TARGET-CONTRACT.md#9-execution-plan) giữ thứ tự và từng tuyến, kiểm tra hạn mức, khóa bản sao, từ chối plan tự khai. [TC-EP](../tests/e2e/test-execution-plan.ts) đạt 13/13, cục bộ 263/263, đầy đủ 279/279 tại `f3e01c5` |
| 10.7.1 · Runtime Policy Contract & Session Binding | [Hợp đồng ngoại tuyến](TARGET-CONTRACT.md#10-runtime-policy-contract--session-binding), plan gốc, Policy độc lập, HMAC theo phiên và sổ ID. TC-GR-01–07 và 10 đạt 8/8, cục bộ 271/271, đầy đủ 287/287 tại `c32a834` |
| 10.7.2 · Runtime Authorization | [Host kiểm tra quyền ngoại tuyến](TARGET-CONTRACT.md#11-runtime-authorization) trước mỗi quyết định, xử lý thu hồi, revision, mất nguồn, giới hạn thời gian, nonce và phát lại. [TC-GR-08 và 09](../tests/e2e/test-gateway-runtime.ts) đạt 2/2 trong 10/10 ca Gateway Runtime. Cục bộ 273/273, đầy đủ 289/289 tại `d0806c9` |
| 10.7.3 · Docker Control Channel PoC | [Kênh hai chiều](TARGET-CONTRACT.md#12-docker-control-channel-poc) qua Docker Exec tới tiến trình riêng trong Gateway mock. [TC-CC-01–07](../tests/e2e/test-docker-channel.ts) đạt 7/7 cho bootstrap, HMAC, lỗi, ngắt kênh và cleanup. Chỉ thử DENY. Xem [kết quả hồi quy](PROGRESS.md). Đã nghiệm thu tại `b135964` |
| 10.7.4 · Gateway Runtime Enforcement | Phương án B đã duyệt, một tiến trình Docker Exec quản lý Control Channel và HTTP trong chế độ runtime-mock. Chỉ mock cố định, GET đúng tuyến đã duyệt, không query hoặc payload. Đã kiểm tra tích hợp với client tổng hợp |
| 10.7.4.1 · Runtime Contract & Key Binding | [Hợp đồng v2](TARGET-CONTRACT.md#13-runtime-contract--key-binding-v2) trong bộ nhớ, khóa Policy tách khỏi khóa kênh, một challenge từ HELLO, ràng buộc ID, thứ tự và HMAC. [RC-01–07](../tests/e2e/test-runtime-contract.ts) đạt 7/7 riêng. Đã nghiệm thu tại `bd94f6e` |
| 10.7.4.2 · Gateway Runtime Process & Lifecycle | [Supervisor và tiến trình Docker Exec](TARGET-CONTRACT.md#14-gateway-runtime-process--lifecycle) với một chủ socket, HELLO v2, dừng khi lỗi và từ chối tái sử dụng. [RL-01–06](../tests/e2e/test-runtime-lifecycle.ts) đạt 6/6 riêng. Đã nghiệm thu tại `18820c7` |
| 10.7.4.3 · Host Control Channel Integration | [Kênh Host](TARGET-CONTRACT.md#15-host-control-channel-integration) kiểm tra tiến trình, Bootstrap, đăng ký, xét lại quyền và kích hoạt đến READY. [HC-01–09](../tests/e2e/test-runtime-channel.ts) đạt 9/9 riêng. Kết thúc bằng ABORT có HMAC, chưa chuyển tiếp HTTP. Đã nghiệm thu tại `0aa3074` |
| 10.7.4.4 · Gateway Request Enforcement & Backend Evidence | [Kiểm tra request](TARGET-CONTRACT.md#16-gateway-request-enforcement--backend-evidence) sau READY, giữ chỗ trước khi đọc, đối chiếu chính xác tuyến, header và vị trí. Backend ghi nhận độc lập theo evidenceId. [RQ-01–10](../tests/e2e/test-runtime-request.ts) đạt 10/10 riêng. Chế độ thụ động. Đã nghiệm thu tại `3437b2d` |
| 10.7.4.5 · Runtime Authorization & Controlled Forwarding | [Host xét quyền từng lượt](TARGET-CONTRACT.md#17-runtime-authorization--controlled-forwarding), Gateway tiêu thụ ALLOW một lần, chỉ GET qua socket Backend, chặn redirect và kiểm tra bằng chứng. [RF-01–14](../tests/e2e/test-runtime-forwarding.ts) đạt 14/14 riêng trên Docker. Đã nghiệm thu tại `32110c2` |
| 10.7.4.6 · Docker Integration Regression & Fault Testing | [Ma trận](TARGET-CONTRACT.md#18-nghiệm-thu-gateway) TC-GR-11–24 đạt 14/14 trên Docker. Full Regression đạt 296 ca nền và 61 kiểm tra bổ sung. 310 là mốc tính theo tiêu chí, tách khỏi số kiểm thử thực chạy |
| 10.7.5 · Nghiệm thu | TC-GR-01–26 đạt theo hai lượt kiểm tra mock, gồm 14 tiêu chí đối chiếu và hai ca mới về biên nhận và cleanup. Không suy ra tương thích Newman hoặc quyền lab |
| 10.8 · Target Connector | [Connector trong Gateway](TARGET-CONTRACT.md#19-target-connector-mock--thiết-kế-g108) chỉ dùng socket mock đã được duyệt. CT 4/4, tích hợp Gateway 61/61, nghiệm thu bổ sung 2/2. Chưa mở đường tới lab |
| 10.9 · Independent Receiver Evidence | [Đối chiếu phía nhận](TARGET-CONTRACT.md#20-independent-receiver-evidence) trên mock, phát hiện mất dữ liệu đã quan sát và đổi instance. IE 2/2, RQ 14/14, TC-GR-25–26 đạt 2/2. Chỉ dùng client tổng hợp ở bước này |
| 10.10 · Kết nối lab | Đạt 21/12/2026. [Phiên R3 duy nhất](CRAPI-LAB-APPROVAL.md#kết-quả-phiên-r3) qua Newman, Gateway v2 và socket Unix đến instance crapi-web cô lập. GET /health trả 200, assertion PASSED, biên nhận độc lập MATCH. Cleanup sạch. Không chạy lại |
| 10.11 · Nghiệm thu | Đạt 21/12/2026. Dùng lại MATCH của G10.10, Typecheck, Build và Docker Build đạt. [Hồi quy](PROGRESS.md) 383/383 trên mock và 11/11 Windows, tổng 394/394. TC-GR 26/26, cô lập mạng và cleanup đạt. Kết thúc GĐ 10 trong phạm vi Local Lab |

GĐ 10.6 đã chạy đủ **279/279** trên mock và trong bộ nhớ. Mốc GĐ 0–9 đạt 230/230, năm bộ ngoại tuyến đạt 49/49. Giữ được toàn bộ 266 ca trước và thêm 13 TC-EP. Đã kiểm chứng cô lập mạng và dọn tài nguyên mock. Các bộ RC, RL, HC, RQ và RF được kiểm tra riêng, không cộng vào mốc 296 của GĐ 10.7.3. Xem [hợp đồng và mã lỗi](TARGET-CONTRACT.md) cùng [nhật ký](PROGRESS.md).

Nếu chưa chốt nguồn xác minh, kiến trúc hoặc quyền lab, dừng ở mức mock tương ứng. Không mở rộng `defaultScope` để xử lý lỗi preflight. Quản lý riêng Target API và mail.

## 11. Newman Execution Enhancement

**Mục tiêu** · Thực thi kịch bản Postman nhiều bước trên mock theo [ma trận tính năng G11.1](POSTMAN-FEATURE-MATRIX.md). Giữ các kiểm soát G10, API mock và giới hạn của Local Lab. Chỉ [chế độ kịch bản nội bộ](TARGET-CONTRACT.md#g11--kịch-bản-postman-trên-docker-mock) được dùng các tính năng bổ sung. Không mở đường mạng mới hoặc mở rộng cơ chế cấp vé.

| Bước | Công việc |
|---|---|
| 11.1–11.4 | Lập ma trận tính năng, phân biệt bảo toàn dữ liệu, lập plan và thực thi. Phân giải biến Collection, Environment, biến theo phiên và biến động được duyệt. Bảo vệ biến Target, tách trạng thái giữa các phiên. Xác định nguồn và kiểu giá trị cho Query Parameters và Dynamic API Path |
| 11.5–11.8 | Xử lý đúng từng cặp method và path, query, header và body. Kiểm tra cấu trúc, giá trị và kích thước sau thay biến. Tách xác thực Portal, Engine và tài khoản Backend. Hỗ trợ Bearer theo quyền và chỉ truyền trường response đã duyệt giữa các bước |
| 11.9–11.10 | Hỗ trợ quy tắc khai báo trước request và assertion có bằng chứng. Từ chối hành vi chưa hỗ trợ. Không thực thi JavaScript tùy ý từ Collection |
| 11.11–11.13 | Ràng buộc dữ liệu đã phân giải với plan. Trước từng lượt gửi, Gateway đối chiếu method, origin, path cụ thể, query, header, body và thứ tự với quyền hiện hành. Đồng bộ NewmanResult, Normalizer và Sanitizer. Giữ NO_TESTS cho lô tĩnh và INCOMPLETE khi thiếu bằng chứng |
| 11.14 | Kiểm thử giới hạn tài nguyên, cách ly biến, thay đổi sau preflight, query hoặc path vượt quyền, bí mật giả, lỗi và thống kê assertion. Hồi quy toàn bộ mốc trước |

**Nghiệm thu** · Có bằng chứng từng assertion, phân biệt kết quả assertion với trạng thái execution, HTTP và quyết định Gateway. Không bỏ qua script rồi báo đạt. Có ca được phép và bị chặn cho query và path động, đối chiếu độc lập tại receiver mock. Không tự biến path thành wildcard hoặc coi query chưa duyệt là hợp lệ. Bảo toàn 394 ca G10, kiểm tra thêm các ca mới, không xuất bí mật hay báo cáo thô khi lọc thất bại.

**Kết quả G11** · Đạt 418/418, gồm 394 ca cũ, [15 ca ngoại tuyến](../tests/e2e/test-postman-scenario.ts) và [9 ca Docker](../tests/e2e/test-newman-scenario.ts). `test:all` đạt 407/407, `lab-owner` riêng bằng tài khoản Windows thường đạt 11/11. Cô lập và cleanup đạt. Xem [bằng chứng G11](PROGRESS.md#cập-nhật-triển-khai-g11). Dừng ở Docker mock.

## 12. Integration & Acceptance

**Mục tiêu** · Hoàn thiện Target Connector HTTP/HTTPS qua TCP và Execution API để Postman hoặc Portal Backend gửi dữ liệu, chạy Newman trên Backend thực tế được phê duyệt và nhận kết quả đã lọc. Người dùng bấm Run Test tại Portal mà không phải chọn engine, vận hành Docker hay gọi CLI. Unix socket vẫn phục vụ Local Lab.

| Bước | Công việc |
|---|---|
| 12.1–12.4 | Chốt nguồn phê duyệt độc lập, danh tính dịch vụ và chủ thể, quyền dự án, Base URL, Target và Scope đúng revision. Duyệt riêng thiết kế mạng và bằng chứng phía nhận trước khi mở kết nối. Xác nhận tài khoản thử, khả năng hoàn nguyên và bản Collection. Đối chiếu mốc tĩnh 49 request, 58 lời gọi pm.test với bản đã duyệt |
| 12.5–12.7 | Triển khai Target Connector HTTP/HTTPS qua TCP. Chỉ cho phép egress từ đường chuyển tiếp được kiểm soát đến đúng giao thức, host, IP và cổng đã duyệt. Đối chiếu DNS với địa chỉ thực kết nối, xác minh chứng thư và hostname HTTPS, chặn redirect. Kiểm chứng cô lập trước khi chạy. Runner không có đường trực tiếp, không fallback về host |
| 12.8–12.9 | Chạy kịch bản đã duyệt theo vai trò, so sánh với bản tham chiếu Postman trên dữ liệu có thể phục hồi. Đối chiếu độc lập tại Backend, bảo vệ dữ liệu, thử thu hồi và cleanup. Kiểm tra từ chối ngoài phạm vi trên mock |
| 12.10–12.11 | Chốt với Cặp 1 và triển khai Execution API đồng bộ có phiên bản. Postman hoặc Portal Backend gửi Base URL, Collection, Environment và ScopeReference theo dự án. Engine xác thực bên gọi, đối chiếu Base URL và Scope với bản duyệt độc lập, tự lập plan, thực thi qua Gateway và Connector, lọc kết quả và dọn phiên. Thống nhất giới hạn, mã lỗi, xử lý lặp, mất kết nối, runId, executionId và mã ca. Giữ API mock hiện tại |
| 12.12 | Nghiệm thu từ cả Postman và Portal Backend qua REST tới Backend HTTP/HTTPS được duyệt. Đối chiếu kết quả đã lọc, hành vi Portal với COMPLETED, FAILED và INCOMPLETE, hồi quy và tài liệu bàn giao |

**Nghiệm thu** · Cần bằng chứng đầu cuối qua TCP cho HTTP và HTTPS theo quyền được cấp. Phiên Unix R3 không thay thế các ca này. Chặn khi sai Target, revision, quyền, địa chỉ kết nối hoặc TLS, không cấp quyền từ dữ liệu client. Duy trì Runtime Authorization trước mỗi lần chuyển tiếp và đối chiếu độc lập tại receiver. Truy vết request và assertion, giải thích sai khác và phần chưa hỗ trợ. Chỉ tính assertion có bằng chứng runtime. Không tự kết luận lỗ hổng từ HTTP. Chưa xây dựng database riêng, đồng bộ Kiwi TCMS, ZAP, Schemathesis hoặc Orchestrator.

**Phạm vi đã triển khai** · G12 dùng Backend HTTP/HTTPS độc lập, NIC loopback trong namespace Target `network_mode: none`, không publish cổng. Host dùng `ApprovalDirectory` để ràng buộc một chủ thể dịch vụ, Project, Target, Scope, digest của tập đầu vào và pin mạng. Không chạy crAPI thật trong G12. Có [hướng dẫn dùng Postman](../README.md#chạy-thử-g12-bằng-postman-desktop), [hợp đồng](API-CONTRACT.md#execution-api-v2) và [kết quả kỹ thuật](PROGRESS.md#cập-nhật-triển-khai-g12). Nghiệm thu trực tiếp bằng Postman Desktop và xác nhận tích hợp ứng dụng Portal do người dùng và Cặp 1 thực hiện.

**Nghiệm thu kỹ thuật G12** · Đạt 439/439 ca, gồm 418 ca cũ và 21 ca mới. Lượt cuối đạt 428/428 trong `test:all` và 11/11 trong `lab-owner`. Cả hai giao thức có bằng chứng MATCH tại Backend. Docker Isolation và cleanup đạt. Chưa mở kết nối tới Backend ngoài mô hình Target Docker cô lập.

**Mở rộng trong phạm vi G12** · Giữ nguyên REST v2 và `ApprovalDirectory`. [Ma trận Postman](POSTMAN-FEATURE-MATRIX.md#collection-qua-target-ingress) quy định cú pháp và dữ liệu được hỗ trợ. [Target Ingress](TARGET-CONTRACT.md#target-ingress) cho phép tách điểm kết nối TCP và Backend nhận trên socket cố định. [Demo Catalog](../README.md#demo-postman-với-target-ingress) đã chạy qua HTTP và HTTPS với bằng chứng từ Backend. Kết quả chỉ áp dụng cho cấu hình Docker cô lập đã duyệt. Collection crAPI gốc và các hệ thống dùng mạng bridge chưa được nghiệm thu qua cấu hình này.

## Duy trì hồi quy qua các giai đoạn

Giữ riêng 227 ca GĐ 0–8 và 3 ca E2E GĐ 9. Đăng ký tường minh các bộ mới khi triển khai từng bước. Đối chiếu mã ca và số lượng của từng nhóm. Không cộng lặp 214 ca local, preflight hay 5 assertion fixture. Mặc định chỉ dùng fixture tổng hợp, gồm cả Backend TCP Docker tạm của G12. Trước nghiệm thu mỗi giai đoạn, kiểm tra TypeScript, build, các bộ cũ và mới, isolation và tài nguyên Docker trước/sau. Mọi lượt lab cần phê duyệt riêng và nằm ngoài bộ chạy mặc định.
