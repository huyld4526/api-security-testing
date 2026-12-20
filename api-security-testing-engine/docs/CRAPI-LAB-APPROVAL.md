# Hồ sơ xin phép kết nối crAPI của nhóm

**Trạng thái chờ phê duyệt.** Tài liệu chuẩn bị cho G10.10. Không dùng các mẫu này làm nguồn cấp quyền. Không gửi chúng vào Execution API. Không đưa bí mật, log thô hoặc hồ sơ cá nhân thật vào Git.

## 1. Kiểm kê trước khi xin phép

Ngày 19/12/2026, metadata Docker cục bộ cho thấy `crapi-web`, `crapi-identity`, `crapi-community`, `crapi-workshop` và `crapi-chatbot` ở trạng thái `exited`. `crapi-web` khai báo các cổng loopback 8888 và 30080 đến 80/tcp, 8443 và 30443 đến 443/tcp. Mạng `docker_default` là bridge có `Internal=false`. Đây là cấu hình đã quan sát, chưa kiểm chứng khả năng phục vụ, TLS hoặc route. Không bật container, đọc log hoặc thăm dò endpoint trong bước chuẩn bị.

Runner, Gateway và Backend mock đang có `network_mode: none`. Loopback trong container thuộc riêng container. Chuỗi origin mock `http://127.0.0.1:30080` tình cờ trùng một cổng host. Socket `/ipc/backend/mock.sock` chỉ tới mock. Không tái dùng bản duyệt mock cho crAPI, không nối Runner, Gateway hoặc Connector vào `docker_default` và không dùng host làm đường vòng.

## 2. Phiếu xác nhận của chủ sở hữu

| Cần cung cấp hoặc xác nhận | Nội dung |
|---|---|
| Thẩm quyền | Đơn vị quản lý, người được ủy quyền, mã phiếu và nơi Engine có thể kiểm chứng quyết định, đầu mối dừng khẩn cấp |
| Môi trường | Đúng Compose project, service `crapi-web`, phiên bản image cố định, quy tắc nhận diện instance và thay phiên bản. Xác nhận lab tách khỏi production |
| Target | `projectId`, `targetId`, `targetRevision`, một origin chuẩn, protocol, hostname, port, quy tắc ràng buộc IP, chứng chỉ và CA nếu dùng TLS |
| Scope | `scopeId`, `scopeRevision`, một đường dẫn GET chỉ đọc có thật từ cấu hình hoặc tài liệu lab do chủ sở hữu cung cấp. Xác nhận mã HTTP mong đợi, không query, body, đăng nhập hoặc script. Không tự đoán route |
| Người chạy | `subjectId` gắn với danh tính xác thực phía Host, người cấp Subject Grant và cách thu hồi ngay |
| Thời gian, hạn mức | Hai khoảng UTC, số lượt, timeout và cửa sổ bảo trì. Duyệt riêng mọi lượt bổ sung |
| Bằng chứng | Nơi thu độc lập ở phía nhận, quyền đọc tối thiểu, cách liên kết phiên, kiểm soát mất log, thời gian lưu và xóa |
| Thay đổi kiến trúc | Chủ sở hữu duyệt riêng đường kết nối, quy tắc lọc đầu ra và phương án tương thích Newman. Chốt người có quyền bật và dừng stack hiện có |

Chỉ chia sẻ đường dẫn hồ sơ không chứa bí mật và các định danh cần đối chiếu. Không dán token, mật khẩu, private key, cookie hay nội dung header.

## 3. Mẫu trường theo hợp đồng

Các chuỗi trong dấu `<...>` phải được bên có thẩm quyền thay. Mẫu cố ý chưa hợp lệ. Giữ thông tin phê duyệt hành chính bên ngoài các đối tượng JSON vì [schema](../src/validators/target.validator.ts) từ chối trường lạ.

### Target

```json
{
  "projectId": "<PROJECT_ID>",
  "targetId": "<CRAPI_TARGET_ID>",
  "targetRevision": "<TARGET_REVISION>",
  "baseUrl": "<ORIGIN_DA_DUYET>"
}
```

### Approved Scope

```json
{
  "projectId": "<PROJECT_ID>",
  "targetId": "<CRAPI_TARGET_ID>",
  "targetRevision": "<TARGET_REVISION>",
  "baseUrl": "<ORIGIN_DA_DUYET>",
  "scopeId": "<SCOPE_ID>",
  "scopeRevision": "<SCOPE_REVISION>",
  "status": "<CHI_NGUON_PHE_DUYET_CAP>",
  "validFrom": "<SCOPE_FROM_UTC>",
  "expiresAt": "<SCOPE_UNTIL_UTC>",
  "routes": [{ "method": "GET", "path": "<EXACT_PATH_DA_DUYET>" }]
}
```

Chỉ nguồn tin cậy công bố `APPROVED` sau khi có quyết định. Địa chỉ thay đổi phải tăng Target Revision và duyệt lại Scope. Nội dung Scope đổi phải có revision mới. G10 hiện chỉ xét GET đúng path `/api` hoặc bên dưới trong profile mock. Nếu lab không có route phù hợp, cần duyệt lại thiết kế trước khi đổi giới hạn. Không mở rộng `defaultScope`.

### Subject Grant

```json
{
  "projectId": "<PROJECT_ID>",
  "targetId": "<CRAPI_TARGET_ID>",
  "targetRevision": "<TARGET_REVISION>",
  "scopeId": "<SCOPE_ID>",
  "scopeRevision": "<SCOPE_REVISION>",
  "subjectId": "<SUBJECT_ID_DA_XAC_MINH>",
  "validFrom": "<GRANT_FROM_UTC>",
  "expiresAt": "<GRANT_UNTIL_UTC>",
  "limits": {
    "maxRequests": 1,
    "requestTimeoutMs": 5000,
    "executionTimeoutMs": 15000
  }
}
```

Đây là đề xuất giới hạn một lượt GET mỗi phiên. Chủ sở hữu cần ấn định thêm tổng số phiên và số lượt cho cả đợt. Đề xuất cửa sổ 15 phút, Grant nằm trong Scope. Dùng UTC chính xác `YYYY-MM-DDTHH:mm:ss.sssZ`. Ví dụ minh họa đã qua, 09:00 đến 09:15 ngày 01/01/2025 giờ Việt Nam tương ứng `2025-01-01T02:00:00.000Z` đến `2025-01-01T02:15:00.000Z`. Bắt đầu tính cả mốc đầu, từ chối tại mốc cuối. Khi lập plan phải còn đủ thời gian thực thi trong cả hai cửa sổ. Hạn mức Engine hiện tối đa 256 lượt, 10 giây mỗi request, 90 giây mỗi execution. Chính sách thực thi chỉ được thu hẹp.

Chủ sở hữu công bố bản duyệt hiện hành qua nguồn có kiểm soát truy cập và lịch sử thu hồi. Đề nghị một sổ phê duyệt riêng trên Host do bên duyệt quản lý, Engine chỉ đọc, kiểm tra nguồn và độ mới trước từng lượt. `TrustedApprovalSource.readCurrent` phải trả bản hiện hành đúng năm khóa. `readSubjectGrant` phải gắn với người chạy đã xác minh, trả `null` nếu thu hồi. Cần chốt cơ chế xác thực, cập nhật nguyên tử, hết hạn, chống quay lại bản cũ và adapter trước khi chạy. Fixture của tests, ID tự khai, phiếu hết hạn hoặc chỉ có JSON trong repo đều không đủ.

## 4. Phương án kết nối cần duyệt

Ưu tiên giữ stack crAPI của nhóm. Đề xuất tách một Connector lab riêng, chỉ nhận lệnh từ Gateway qua socket Unix riêng, chỉ Connector và `crapi-web` chia sẻ một mạng Docker internal dành riêng cho lần chạy. Đây là thay đổi vùng tin cậy và mạng, chưa được triển khai. Không đưa Docker socket vào container. Giữ Runner và Gateway ở chế độ `none`.

- Duyệt một origin và một port ở phía lab. Dùng tên máy và chứng chỉ hợp lệ mà nhóm kiểm soát, không tắt kiểm tra TLS. Host xác minh instance, image, network và địa chỉ trước khi cấp quyền. Ghim địa chỉ trong phiên, giữ Host và SNI đã duyệt. Nếu dùng DNS phải đối chiếu toàn bộ câu trả lời với danh sách được duyệt và từ chối thay đổi. Không chọn đích từ request.
- Cần cơ chế lọc egress độc lập giới hạn đúng IP, cổng, giao thức. Riêng bridge internal chưa bảo đảm điều này. Không dùng proxy môi trường, Host Network, redirect, retry, reconnect hoặc fallback. Không cấp thêm đặc quyền cho Runner. Hủy phiên nếu receiver đổi hoặc mất kiểm soát mạng. Chỉ dọn tài nguyên được tạo riêng cho phiên.
- Duyệt riêng cách xác thực lệnh tại Connector. Không chuyển khóa, seed, evidenceId, requestKey hoặc metadata nội bộ vào crAPI. Dùng một GET vô hại được chỉ định. Kiểm tra từ chối ngoài phạm vi ở phía Gateway, không gửi thử một GET trái phép tới crAPI. Các lỗi gây gián đoạn chỉ mô phỏng trên mock nếu chủ sở hữu không cho phép thử trong lab.

## 5. Bằng chứng độc lập tại nơi nhận

Đề nghị chủ lab xác nhận `crapi-web` có thể xuất bản ghi truy cập tối thiểu ngay ở đầu vào. Nếu mục tiêu là chứng minh một service nghiệp vụ thực nhận, cần thêm biên nhận tại service đó. Không suy từ access log của web rằng service đã xử lý.

1. Bên quản lý lab chốt danh tính receiver, instance, thời điểm khởi động, cổng, cấu hình ghi nhận và dấu mốc bắt đầu. Xác minh dữ liệu liên tục trước và sau. Dùng kênh đọc riêng có kiểm soát, tránh cấp cho Runner hay Gateway quyền xem log.
2. Trong phiên chỉ có một kết nối từ địa chỉ Connector riêng, không tái dùng. Đối chiếu cặp địa chỉ và port nguồn/đích, thời gian UTC, method, dấu vết path không có query, status nếu có và số thứ tự biên nhận do receiver cấp. Host giữ liên kết với session, execution và vị trí trong plan ở ngoài Target. Cần chứng minh ánh xạ duy nhất, kể cả khi có NAT. Chỉ thời gian và path không đủ.
3. Bộ thu phía lab phải có khả năng ghi nhận cả request đến nhưng không trả response. Cần mốc cuối xác nhận đã ghi hết, không rơi sự kiện hoặc xoay file làm mất dữ liệu. Chỉ lưu trường được phép, không chép nguyên log, header, body hoặc query. Dùng nguồn chỉ đọc có xác thực, chống sửa và tái sử dụng.
4. `MATCH` khi mọi lượt khớp duy nhất và đúng thứ tự. `NO_REQUESTS` khi không kỳ vọng lượt nào và nguồn chứng minh đầy đủ cửa sổ rỗng. `MISMATCH` nếu thừa, thiếu so với kỳ vọng, sai tuyến, trùng hoặc đảo thứ tự trên nguồn đầy đủ. `UNAVAILABLE` nếu mất nguồn, đổi instance, không đủ trường, không chứng minh được kết thúc hoặc không phân biệt được lưu lượng. Hai trạng thái cuối chặn nghiệm thu. Không tạo biên nhận thay thế.

## 6. Điều kiện trước G10.10

[Newman v1](../src/runners/newman-runtime.ts) dùng URL loopback cổng động của [relay](../src/isolation/relay.ts), gắn mã request, dùng `keepAlive: false` và không theo redirect. Relay nối hai luồng byte, không tự tạo FIN ở cuối header. Trong khi đó v2 đòi đúng Host cố định, ba header và EOF trước VERIFY. Vì thế không được đổi socket của Newman v1 sang v2 rồi mặc định tương thích. Tắt keep-alive không chứng minh được client đã gửi FIN trước khi chờ phản hồi.

Cần xác nhận riêng hồ sơ, nguồn cấp quyền, bằng chứng, phương án mạng và quyền vận hành lab. Không nới header, body, EOF hoặc quyền script. Chưa gửi request tới crAPI.

### Kết quả kiểm chứng Newman trên mock

[TC-NV-01 và TC-NV-02](../tests/e2e/test-newman-v2.ts) dùng Newman thật trong image Docker cục bộ. TC-NV-01 đo trên loopback riêng của Runner với một GET tổng hợp. Host là cổng động, có hơn ba header và chưa có FIN trong cửa sổ 300 ms trước khi bên đo trả HTTP 200. Khoảng thời gian này chỉ phục vụ đo, không phải một quy tắc kết thúc request. TC-NV-02 dùng `worker.js` và relay v1 nguyên bản với Gateway v2 sau READY. Gateway đóng phiên trước VERIFY, Newman không nhận HTTP status và Backend xác nhận NO_REQUESTS. Không suy ra lỗi chỉ do FIN vì header cũng đã sai hợp đồng.

Người dùng đã duyệt [adapter Newman v2](TARGET-CONTRACT.md#21-adapter-newman-v2-trên-docker-mock) riêng trên Docker Mock Backend. Bộ TC-NV-01–10 đạt 10/10 trên mock. Adapter chỉ đổi định dạng sau khi nhận đủ request và FIN. Host tính thời gian mở worker, chạy Newman và kiểm tra assertion trong cùng hạn request. Giới hạn mock này cần được chủ sở hữu đối chiếu với thời gian thực tế của lab. Không tự động tăng ngân sách hoặc dùng Origin mock làm địa chỉ lab.

### Phần cần xác nhận để tiếp tục

Điền phiếu ở mục 2 ngoài Git, đối chiếu mẫu ở mục 3 và cung cấp đường dẫn hồ sơ đã lược bỏ mọi bí mật. Có thể dùng danh sách sau khi bàn giao.

- [ ] Chủ sở hữu xác nhận mã phiếu, người được chạy, người có quyền dừng, thời điểm bật và tắt lab, số lượt tối đa và hai cửa sổ UTC.
- [ ] Có nguồn độc lập cho Target, Approved Scope, Subject Grant và trạng thái thu hồi. Cung cấp cách Engine kiểm tra độ mới và revision, không gửi khóa truy cập.
- [ ] Xác nhận đúng stack hiện có, image và instance đích, một origin và một GET chỉ đọc không payload, không query, không đăng nhập. Xác nhận mã HTTP mong đợi và việc chỉ quan sát trạng thái. Không dùng fixture assertion 200 của mock làm tiêu chí mặc định của lab.
- [ ] Chủ sở hữu và người dùng duyệt riêng sơ đồ `Runner → Gateway → socket Unix riêng → Connector lab → crapi-web` theo mục 4, gồm mạng internal chuyên dụng, egress giới hạn, cách kiểm tra đích và kế hoạch hoàn nguyên. Không dùng chung mạng mặc định.
- [ ] Bên vận hành xác nhận điểm thu theo mục 5, trường liên kết duy nhất, kênh đọc độc lập, dấu mốc đầu và cuối, cách phát hiện mất bản ghi và quy tắc lưu trữ. Xác nhận rõ bằng chứng chỉ tới web hay cả service phía sau.
- [ ] Người dùng xác nhận kết nối thực tế trong phạm vi hồ sơ đã kiểm chứng. Nếu thiếu bất kỳ điều kiện nào, dừng ở mock. Không khởi động stack hoặc gửi request để tự tìm route.
