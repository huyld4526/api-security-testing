# G11 · Ma trận tính năng Postman

Mốc đối chiếu của G11.1 là `5fcbca4`. Bảng giữ lại phạm vi được duyệt để đối chiếu với [phần đã triển khai](#phạm-vi-thực-thi-g11) và [kết quả nghiệm thu](PROGRESS.md). G11 dùng Docker mock. [G12](#thực-thi-qua-rest-v2) tái sử dụng các quy tắc này trên Target TCP đã duyệt. API v1 và Local Lab giữ nguyên giới hạn G10.

## Cách đọc

- **Đầu vào** gồm schema Postman bảo toàn dữ liệu và bước [Input Integration](../src/engines/newman/input-integration.validator.ts) kiểm tra cả lô với Policy. Một tệp đọc được vẫn có thể bị từ chối khi lập plan.
- **Runtime v2** là đường Newman → Adapter → Gateway → Connector. [Execution Plan G10](../src/core/execution-plan.ts) chỉ giữ Policy và tuyến. Worker tạo từng GET và một assertion cố định. [API mock hiện hành](API-CONTRACT.md#request-schema) dùng đường tĩnh riêng. Khả năng của API này không tự chuyển sang v2.
- **Giữ** là hành vi G10 cần bảo toàn. **Mở rộng** chỉ áp dụng cho tập con G11 mô tả bên dưới. **Chặn** là ngoài phạm vi hoặc chưa có quyền. Từ chối hành vi chưa hỗ trợ, không bỏ trường hoặc script để biến request thành hợp lệ.

Theo [kiểm kê tĩnh đã có](ROADMAP.md#khoảng-cách-tới-crapi-thật), bản Collection tham chiếu có 49 request (20 GET, 26 POST, 1 PUT, 2 DELETE), 35 request khai báo Bearer, 47 có header bật ngoài danh sách tĩnh, 26 body raw có nội dung và 17 trong số đó dùng biến. Có 15 URL dùng biến khác hai biến gốc, 97 event và 58 lời gọi `pm.test`. Các nhóm có thể chồng nhau. Đây là số liệu để chọn fixture, không phải 58 assertion đã chạy. G11.1 không đọc lại tệp cá nhân.

## Ma trận

| Tính năng | Đầu vào và plan G10 | Runtime v2 G10 | Quyết định cho G11 | Bằng chứng cần kiểm tra trên mock |
|---|---|---|---|---|
| Collection, folder, item lặp | Kiểm tra cấu trúc, duyệt theo thứ tự, giữ các lần lặp | Chỉ nhận lượt kế tiếp khớp plan | **Giữ** thứ tự, ràng buộc từng lượt bằng index và khóa riêng | Hai item cùng tuyến có kết quả riêng. Đảo, chèn, bỏ lượt hoặc dùng lại khóa phải bị chặn |
| Collection Variables và Environment | Thay một lượt trên URL và method. Giá trị bật cuối cùng trong cùng nguồn thắng. Environment ưu tiên hơn Collection | Worker nhận tuyến đã giải, không nạp lại Environment | **Giữ** ưu tiên hiện có. **Mở rộng** thay biến tại các trường được phép | Trùng tên, tắt biến, thiếu biến, vòng tham chiếu, sai kiểu, quá kích thước sau thay |
| Biến phiên và biến động | Chưa có trạng thái xuyên request. Biến động chưa giải được bị từ chối | Không chia sẻ ngữ cảnh script giữa các worker | **Mở rộng** bằng biến theo phiên, danh sách bộ sinh được phép, kiểu và kích thước giới hạn. Chốt thứ tự ưu tiên khi triển khai | Hai phiên không đọc được dữ liệu của nhau. Sinh giá trị một lần cho mỗi vị trí đã duyệt, đối chiếu đúng giá trị gửi |
| Biến Target, URL và mail | Policy gán `url`. Cấm đầu vào khai báo `url` hoặc `url_mail`, kể cả biến tắt. Không tự cấp Target mail | Chỉ origin đúng profile | **Giữ** quyền của Engine. **Chặn** đổi origin qua biến, auth, script hoặc response | Khác scheme, host, port, userinfo, raw lệch cấu trúc, đổi Target hoặc mượn quyền mail đều bị từ chối |
| Method và path tĩnh | Scope mô tả GET, POST, PUT, PATCH, DELETE theo đúng cặp method và path | GET giới hạn theo profile | **Mở rộng** từng method có quyền trên mock. Không ghép quyền giữa các tuyến | GET và POST cùng path cần quyền riêng. Cấm đổi method sau preflight |
| Query Parameters | Schema kiểm tra được query có cấu trúc. Input Integration từ chối query, kể cả dấu hỏi rỗng. Plan chỉ giữ `query: ""` | Không nhận query | **Mở rộng** theo quy tắc riêng cho từng tuyến. Giữ nguyên dữ liệu được duyệt khi gửi | Kiểm tra tên, kiểu, số lượng, thứ tự, giá trị rỗng, khóa lặp, tham số tắt, encoding, giới hạn byte và sai khác với raw |
| Dynamic API Path | Biến tĩnh có thể tạo path cụ thể đã được duyệt. Không có quyền wildcard, mẫu path hoặc tham số path Postman chưa giải | So khớp nguyên path với lượt đã đăng ký | **Mở rộng** giá trị từng segment từ nguồn được duyệt. Luôn kiểm tra path cuối cùng | Thử ID hợp lệ, ID khác, thiếu ID, đổi hoa thường, chèn segment, query hoặc fragment. Chặn trước khi gửi nếu sai |
| Header nghiệp vụ | Kiểm tra header tĩnh Accept, Content-Type, Accept-Language, Content-Language. Khai báo header không rỗng làm mất điều kiện plan chỉ có tuyến | Chỉ header kỹ thuật cố định, không chuyển header nghiệp vụ | **Mở rộng** danh sách theo tuyến, kiểm tra sau thay biến. **Chặn** caller điều khiển Host, proxy, framing, định danh phiên | Tên khác hoa thường, trùng, xuống dòng, giá trị sau thay quá dài hoặc khác bản đã duyệt |
| Body raw và JSON | Chỉ hỗ trợ raw tĩnh ở bước kiểm tra. Plan không chứa body | Không chuyển body nghiệp vụ | **Mở rộng** raw và JSON theo media type, kiểu, trường và giới hạn được duyệt | Kiểm tra nội dung sau thay, JSON lỗi, sai Content-Type, quá giới hạn UTF-8, body thay đổi trước khi gửi |
| File, multipart, urlencoded, GraphQL, proxy, certificate tùy ý | Metadata có thể được giữ. Input Integration không hỗ trợ các chế độ này khi sử dụng | Không thực thi | **Chặn** nếu chưa có hợp đồng riêng. Không đọc tệp do Collection chỉ định | Từ chối tính năng ngoài danh sách, không âm thầm bỏ payload, không gửi request |
| Auth và Bearer | Chỉ chấp nhận thiếu auth, null hoặc `noauth` đúng cấu trúc | Không nhận Bearer của Target | **Mở rộng** Bearer theo tuyến và tài khoản thử. Tách thông tin xác thực của người gọi Engine khỏi Backend | Sai chủ thể, token hết hạn, xung đột header và auth, chuyển sai Target. Không xuất giá trị bí mật giả |
| Truyền dữ liệu giữa các request | Chưa khai báo quan hệ giữa trường response và biến bước sau | Chưa thu thập trường nghiệp vụ | **Mở rộng** ánh xạ rõ bước nguồn, trường được phép, kiểu, thời hạn và vị trí dùng | Thiếu trường, giá trị sai kiểu, nguồn bị chặn hoặc dữ liệu cũ phải dừng bước phụ thuộc |
| Pre-request, Test Scripts, event kế thừa | Bảo toàn event ở các cấp. Từ chối event thực thi từ input tích hợp | Chỉ script cố định do Engine tạo | **Mở rộng** quy tắc khai báo có thứ tự xác định. **Chặn** JavaScript tùy ý, `pm.sendRequest`, đổi luồng ngoài plan và ghi log tùy ý | Một hành vi chưa hỗ trợ trong folder phải được phát hiện trước khi chạy. Không phát sinh request phụ |
| Assertion và kết quả | Đếm tĩnh lời gọi không chứng minh đã chạy | Một kiểm tra status 200 do Engine tạo cho mỗi lượt có phản hồi hợp lệ | **Mở rộng** các phép so sánh khai báo trên status và trường response được duyệt. Liên kết với đúng request và assertion | Phân biệt đạt, trượt, bỏ qua, không có test và thiếu bằng chứng. Không suy ra lỗ hổng từ HTTP hoặc assertion |
| Deadline, thu hồi, redirect, cleanup | Policy ràng buộc quyền, số lượt, thời gian và thứ tự | Xác minh lại trước từng lượt, dừng khi mất quyền hoặc mất kênh | **Giữ** Runtime Authorization, Docker Isolation và bằng chứng độc lập. **Chặn** redirect, retry hoặc fallback tự động | Thu hồi giữa hai bước, chậm, sai thứ tự, thiếu bằng chứng hoặc lỗi cleanup không được báo thành công |

## Phạm vi thực thi G11

Host xử lý Collection nhiều bước theo thứ tự thư mục, giữ từng lượt riêng. Kịch bản dùng [bản duyệt bổ sung](TARGET-CONTRACT.md#g11--kịch-bản-postman-trên-docker-mock) ràng buộc input với phiên, chủ thể, Scope, danh sách đích cụ thể và yêu cầu Bearer. G10 tiếp tục kiểm tra nguồn quyền độc lập, hạn mức và deadline. Mỗi lượt chạy một worker Newman. Dữ liệu giữa các lượt do Host quản lý.

| Thành phần | Phần đã triển khai trên mock | Giới hạn |
|---|---|---|
| Biến | Session ưu tiên hơn Environment, tiếp theo là Collection. Trong cùng nguồn, giá trị bật cuối cùng thắng. `unset` xóa giá trị phiên và cho phép đọc lớp dưới | Tối đa 128 khóa phiên. Tên tối đa 64 ký tự. Đầu vào biến là chuỗi, boolean hoặc số hữu hạn. Cấm ghi đè `url`, `url_mail`, `labBearer` kể cả khi đổi hoa thường. Không thay đệ quy |
| Biến động | `{{$guid}}`, `{{$randomUUID}}`, `{{$timestamp}}` và `{{$randomInt}}`. Cùng tên trong một lượt dùng cùng giá trị | Không cấp quyền mới cho path hoặc query được sinh. Sang lượt tiếp theo dùng bộ giá trị mới |
| Đích | GET, POST, PUT, PATCH, DELETE đúng tuyến đã duyệt. URL chuỗi hoặc object có raw nhất quán. Chỉ origin mock, `/api` và path bên dưới | Không wildcard, không đổi origin, không tự thêm hoặc xóa query. Mỗi giá trị thay trong URL chỉ dùng ký tự ASCII không phân cách. Không chấp nhận segment tương đối |
| Query | Chuỗi rỗng khi không có query. Nếu có thì tối đa 1.024 byte, 16 cặp `key=value` đúng thứ tự. Bỏ qua khai báo có `disabled: true` khi dựng URL cấu trúc | Tên bắt đầu bằng chữ, tối đa 32 ký tự, không lặp. Giá trị 1–128 ký tự trong `[A-Za-z0-9._~-]`. Chặn dấu hỏi rỗng, percent encoding, fragment, khóa hoặc giá trị thừa |
| Header | Accept, Accept-Language, Content-Language, Content-Type, X-Trace-Id. Đối chiếu cả giá trị sau thay biến | Tối đa 32 khai báo, giá trị ASCII in được 1–512 ký tự, không trùng tên đang bật. Không cho client đặt Host, Authorization, Cookie, proxy, framing hoặc header điều khiển |
| Body | `raw` với `text/plain` hoặc JSON object, array với `application/json`. Thay biến trong giá trị chuỗi JSON rồi mã hóa lại | Tối đa 8 KiB UTF-8 sau thay. Không nhận body GET, file, form-data, JSON trùng khóa hoặc biểu diễn không khớp sau khi loại khoảng trắng ngoài chuỗi. Toàn bộ request qua Adapter và Gateway tối đa 24 KiB |
| Auth | Kế thừa từ Collection, folder và item. `noauth` tắt kế thừa. Bearer chỉ qua tham chiếu `{{labBearer}}` khớp lượt, Host cấp giá trị giả | Không lấy token từ biến người dùng, không tự refresh. Quyền dùng token phụ thuộc bản duyệt theo phiên và Subject Grant còn hiệu lực |
| Truyền dữ liệu | Chỉ nhận trường `id` là số nguyên từ 1 đến 999999, `ok` là boolean và `method` đúng method của lượt. Ghi sang biến phiên dạng chuỗi khi có quy tắc và phản hồi 2xx đã đối chiếu | Thiếu trường, sai kiểu, sai nguồn hoặc ngoài quyền thì dừng. Không chuyển toàn bộ response cho bước sau |
| Event và assertion | Biên dịch event theo thứ tự từ Collection tới item. Mỗi event đang bật tối đa 4.096 ký tự, tối đa 32 event kế thừa trên một lượt, 32 thao tác biến và 16 assertion | Chỉ các mẫu bên dưới. Không eval, không `pm.sendRequest`, không script tùy ý, không nhảy bước. Newman chỉ nhận mẫu do Engine sinh |
| Runtime và đầu ra | So khớp nội dung trước chuyển tiếp và đối chiếu biên nhận sau phiên. Báo riêng execution, HTTP, Gateway và assertion theo index | Giữ giới hạn input 2 MiB, tối đa 256 lượt và hạn mức nhỏ hơn của phiên. Không xuất báo cáo nếu Sanitizer trả `null`. Giới hạn kết quả 128 KiB |

### Ví dụ quy tắc được nhận diện

Mỗi dòng là một khai báo trong `script.exec`. Bộ [biên dịch quy tắc](../src/engines/newman/scenario-rules.ts) chỉ trích xuất tên biến, giá trị và phép so sánh đã kiểm tra. Không chuyển văn bản do người dùng cung cấp tới trình thực thi JavaScript.

```text
pm.variables.set("trace", "{{$guid}}");
pm.variables.unset("temporary");
```

Hai dòng trên thuộc `prerequest`. Các dòng sau thuộc `test`. Chỉ dùng tên trường đã cho phép và literal đúng kiểu. Nhãn assertion chỉ phục vụ nhận diện cú pháp ở Host.

```text
pm.variables.set("item", pm.response.json().id);
pm.test("status", function () { pm.response.to.have.status(200); });
pm.test("method", function () { pm.expect(pm.response.json().method).to.eql("GET"); });
```

## Quy tắc cho query và path động

G10 vẫn từ chối query và so khớp path chính xác. Trong G11, giá trị chưa có lúc lập plan chỉ được dùng khi có ràng buộc đã duyệt về nguồn, kiểu, vị trí và miền giá trị. Không dùng dữ liệu vừa lấy từ Backend làm bằng chứng cấp quyền.

Ví dụ sau dùng quyền GET giả định trong thiết kế G11.1. [Fixture Docker](../tests/fixtures/postman-scenario.ts) dùng **POST** cho lượt thứ hai để đồng thời kiểm tra body, Bearer và header. TC-ND-01 xác minh lượt đúng. TC-ND-03 và TC-ND-08 kiểm tra query và ID sai chỉ để lại lượt GET đầu tiên tại Backend.

| Giá trị sau phân giải | Kỳ vọng | Lý do |
|---|---|---|
| `GET /api/items/42?page=1` | Có thể gửi sau ALLOW | ID đúng segment, cặp method và path khớp, query được duyệt |
| `GET /api/items/43?page=1` | Chặn | ID đúng kiểu vẫn có thể nằm ngoài Scope |
| `GET /api/items/42?page=1&page=2` | Chặn | Thừa giá trị, không chọn ngầm giá trị đầu hoặc cuối |
| `GET /api/items/42` | Chặn | Không cắt bỏ query bắt buộc để khớp tuyến |
| `POST /api/items/42?page=1` | Chặn | Method khác quyền đã duyệt |

So khớp URL raw với biểu diễn có cấu trúc trước và sau thay biến. Không cho dữ liệu của một segment tạo thêm dấu phân cách, đổi origin, sinh segment tương đối hoặc làm URL có nhiều cách hiểu. Kiểm tra cả giới hạn byte của request hoàn chỉnh. Khi Gateway xác minh, phải đối chiếu request thực tế với đúng lượt, quyền hiện hành và dữ liệu đã chốt, kể cả header và body. Chỉ chuyển tiếp sau quyết định hợp lệ được tiêu thụ một lần.

## Căn cứ và điều kiện nghiệm thu

Kết quả ngày 21/12/2026 đạt 15/15 TC-NS và 9/9 TC-ND trong Full Regression. Tổng 418/418 gồm cả mốc G10 và bộ Windows riêng. [Biên bản G11](PROGRESS.md#cập-nhật-triển-khai-g11) ghi riêng kết quả fixture, kiểm tra cô lập, biên nhận và cleanup.

| Phần hiện có | Nơi đối chiếu |
|---|---|
| Biến, payload, luật, scope, assertion, giới hạn và đầu ra G11 | [TC-NS-01–15](../tests/e2e/test-postman-scenario.ts) |
| Newman nhiều lượt, thu hồi quyền, query, script, bản duyệt thay đổi, sai biên nhận, redirect, sai path và thay body cùng độ dài | [TC-ND-01–09](../tests/e2e/test-newman-scenario.ts) |
| Bảo toàn dữ liệu, giới hạn và URL | [TC-PV-01–21](../tests/unit/test-postman-validation.ts), [TC-VR-01–14](../tests/unit/test-variable-resolver.ts), [Variable Resolver](../src/engines/newman/variable-resolver.ts) |
| Quyền theo từng cặp, đầu vào, thứ tự và nội dung plan | [TC-SP-01–11](../tests/e2e/test-scope-policy-validator.ts), [TC-II-01–12](../tests/e2e/test-input-integration.ts), [TC-EP-01–13](../tests/e2e/test-execution-plan.ts) |
| Quy tắc payload tĩnh và điều kiện chạy v2 | [Schema lô tĩnh](../src/isolation/plan.ts), [Runtime Session](../src/core/runtime-session.ts), [Worker](../src/isolation/newman-v2.ts), [Adapter](../src/isolation/newman-v2-adapter.ts), [TC-NV-01–10](../tests/e2e/test-newman-v2.ts) |
| Quyết định và kết quả | [Runtime Authorization](../src/security/runtime-authorization.ts), [Gateway](../src/isolation/runtime-request.ts), [ExecutionResult](../src/results/execution.types.ts), [Normalizer](../src/results/newman.normalizer.ts), [Sanitizer](../src/results/result.sanitizer.ts) |

Để chuyển một tính năng từ mục tiêu sang đã hỗ trợ, cần fixture dương và âm, đối chiếu số lượt và nội dung được phép tại receiver mock, chứng minh request bị chặn không tới receiver. Thiếu bằng chứng phải phân biệt với số lượt bằng 0. Không lưu bí mật, raw payload hoặc lỗi gốc vào kết quả. Không xuất dữ liệu khi Sanitizer trả `null`.

Đánh giá riêng trạng thái execution, HTTP, quyết định Gateway và assertion. Giữ `NO_TESTS` cho lô tĩnh thực sự không có assertion. Dùng `INCOMPLETE` khi bằng chứng bắt buộc thiếu hoặc mâu thuẫn. Kết quả nghiệm thu phải nêu rõ các tính năng chưa hỗ trợ, không báo đạt bằng cách bỏ qua chúng.

## Thực thi qua REST v2

Giữ nguyên quy tắc biến, payload, năm method, cú pháp đóng, thứ tự và giới hạn của kịch bản G11. [Hợp đồng mới](API-CONTRACT.md#execution-api-v2) chỉ thay cách chọn Target, quyền dự án, tuyến cụ thể, transport và loại bằng chứng.

| Nội dung | V2 và bằng chứng |
|---|---|
| Target | Origin được duyệt từ hồ sơ Host. Khớp đúng từng path, không buộc tiền tố `/api` của mock. Không wildcard. Không dùng IP literal hoặc chuyển sang mạng host |
| Postman và Portal | [Collection mẫu](Newman-Engine-v2.postman_collection.json) có hai request gọi Engine. TC-VA-10 kiểm tra body khớp template. TC-TC-01 gửi nguyên body raw HTTP. TC-TC-02 gửi JSON theo cách Portal Backend gọi HTTPS |
| Kiểm tra từng lượt | TC-TC-01–02 thực thi GET lấy ID, POST query và JSON có biến, trace và Bearer thử, PUT text, PATCH trượt assertion có chủ đích, DELETE nhận 403 đúng kỳ vọng. Mỗi lượt có biên nhận từ Backend độc lập |
| Response | G12 chỉ nhận trường `id`, `ok` hoặc `method` hợp lệ nếu có, cho phép response chỉ dùng status. Cần trường đã khai báo mới chấp nhận capture hoặc assertion tương ứng. Không trả trường khác cho Newman hoặc Portal |
| Chặn và giới hạn | TC-TC-03 kiểm tra thu hồi quyền và đồng thời. TC-TC-04–06 và 10 kiểm tra hostname, CA và pin DNS. TC-TC-07–09 kiểm tra thiếu biên nhận, redirect và response quá lớn |

Xem [các ca kiểm tra quyền và REST](../tests/e2e/test-target-v2.ts), [E2E Docker](../tests/e2e/test-execution-v2.ts) và [giới hạn mạng](TARGET-CONTRACT.md#g12--target-tcp-đã-duyệt). Các ca này dùng client HTTP tự động trên loopback. Việc kiểm tra UI Postman Desktop và tích hợp Portal của Cặp 1 cần bên sử dụng xác nhận.

## Collection qua Target Ingress

Phần này cập nhật các giới hạn G11 và G12 nêu trên. [Catalog](../tests/collections/catalog.postman_collection.json) là Collection v2.1 độc lập về một quy trình xử lý bản ghi. [Mẫu gọi API](Newman-Ingress.postman_collection.json) bọc Collection này vào hợp đồng REST. Mẫu có 4 bước và 5 assertion, không lấy request hoặc tài khoản từ crAPI. Không có ánh xạ tương đương với bất kỳ ca nào trong 49 request và 58 lời gọi `pm.test` của crAPI.

| Thành phần | Được hỗ trợ | Điều kiện từ chối |
|---|---|---|
| Metadata | ID, UID, ID của event và script, package rỗng. Giữ nguyên digest input | ID sai dạng, package có nội dung, tùy chọn giao thức chưa biết |
| HTTP | User-Agent tường minh, header đã duyệt, body raw JSON hoặc text với Content-Type. Tùy chọn tắt Content-Type tự sinh chỉ dùng với media type tường minh khi có body | GET body kể cả khi đặt `disableBodyPruning`, body raw rỗng đang bật, mâu thuẫn media type, header trùng hoặc định danh nguồn |
| Biến | `pm.variables`, `pm.collectionVariables`, `pm.environment`. Cho phép set chuỗi, unset, sao chép bằng get trong set, lưu id/ok/method từ response thành công. Mỗi phiên có bản sao riêng. Ưu tiên local, environment, collection | Ghi đè hay đọc qua script các biến Target, tên Bearer, biến loại secret, biến thiếu, vượt giới hạn hoặc tham chiếu vòng |
| Bearer | Một biến do Host ràng buộc. Chọn auth Bearer hoặc đúng một header `Authorization: Bearer {{tênBiến}}` | Literal, biến khác bản duyệt, trùng hai nguồn hoặc lượt không có quyền |
| Assertion | `pm.test` với callback function hoặc arrow dạng block. Một assertion mỗi callback. Status, `pm.response.code` hoặc trường JSON id/ok/method, so sánh literal đúng kiểu qua `to.eql` hay `to.equal` | Callback lồng nhau, truy cập động, điều kiện, vòng lặp, nạp module, network, log, gọi hàm bên ngoài tập cho phép |

Acorn chỉ phân tích cú pháp. Host biên dịch toàn bộ event đang bật trước khi tạo phiên. Chỉ quy tắc nội bộ được dùng để sinh mẫu cố định cho Newman. Giới hạn 32 event kế thừa, 4.096 ký tự mỗi script, 32 thao tác biến, 16 assertion mỗi request. Hỗ trợ template động cũ khi gán local trước request. Không diễn giải chuỗi như mã lệnh. Header và body thực tế vẫn đi qua kiểm tra sau khi thay biến.

Kịch bản mẫu lần lượt kiểm tra GET lấy ID, PUT truyền ID cùng biến môi trường, GET trạng thái ở path phụ được duyệt rồi DELETE. Receiver thực sự thay đổi trạng thái giữa các request. Xem [biên bản crAPI](PROGRESS.md#kết-quả-đối-chiếu-ngữ-nghĩa-trước-khi-mở-rộng-v2) để phân biệt các giới hạn của Collection cá nhân. Việc cấp quyền thuộc [nguồn độc lập](TARGET-CONTRACT.md#target-ingress).
