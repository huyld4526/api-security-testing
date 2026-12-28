# Tiến độ Postman – Newman

Nhánh feature/newman-engine · **G12 đạt 439/439 ca tự động** trên Docker Linux cục bộ và fixture Windows. Giữ 418 ca qua G11 tại `c78f12d`. G10 đã nghiệm thu tại `5fcbca4` với 394/394 ca và [phiên R3](CRAPI-LAB-APPROVAL.md#kết-quả-phiên-r3). [Ma trận Postman](POSTMAN-FEATURE-MATRIX.md) · [Hợp đồng Target](TARGET-CONTRACT.md) · [Lộ trình](ROADMAP.md) · [API v1 và v2](API-CONTRACT.md).

**Mốc lịch sử** · GĐ 9 đạt 230/230 và GĐ 10.2 đạt 236/236 trên mock. GĐ 10.5 đạt 250/250 cục bộ, dự kiến 266 ca đầy đủ. GĐ 10.6 đã chạy lại đủ 266 ca này cùng 13 ca mới. Các lượt chạy riêng không cộng lặp vào tổng.

**Đường dẫn hiện hành** · Dùng [lệnh npm của GĐ 9](../README.md#kiểm-thử). Các lệnh và đường dẫn src/scripts, dist/scripts của GĐ 0–8 dưới đây là lịch sử trước khi tách thư mục kiểm thử. Không chạy các lệnh cũ hoặc glob toàn bộ script.

## Schemathesis Engine MVP ngày 28/12/2026

**Đạt trên fixture tổng hợp.** Nhánh `feature/schemathesis-engine`, nền `a8bb74b`. [Hướng dẫn và Postman](SCHEMATHESIS-API.md) · [API](../schemathesis/app.ts) · [Docker](../schemathesis/docker.ts) · [Kiểm tra trong image](../schemathesis/probe.ts) · [Adapter](../report-adapters/schemathesis.ts).

- Pull `ghcr.io/schemathesis/schemathesis:stable` thành công. Linux/amd64, Schemathesis 4.36.5, digest `sha256:99257264f68626e01d55a07478fc8a58f4f6a4a09d1899c1ddc5a98fb3239ba4`. Xác minh bằng CLI và phiên bản thư viện trong lần chạy. Container mạng none chỉ có loopback.
- Bản build độc lập trên `127.0.0.1:3103`. Health đạt, Run từ chối ID sai. Với OpenAPI `status-v1`, cả hai fixture nhận đúng một GET /status và trả HTTP 200. Schemathesis xác nhận boolean hợp lệ và báo JsonSchemaError khi nhận chuỗi. Báo cáo chung tương ứng PASS và FAIL, đều COMPLETED. Metadata danh mục do Host chọn tường minh. Lỗi công cụ và timeout không sinh check.
- Sau khi sửa kiểu trong test để phù hợp ES2022, Typecheck, Build Engine và Build Schemathesis đạt. [schemathesis-api](../tests/e2e/test-schemathesis-api.ts) 8/8 với Docker mô phỏng, [schemathesis-docker](../tests/e2e/test-schemathesis-docker.ts) 4/4 trên Docker thật gồm timeout và cleanup, [report-contract](../tests/e2e/test-report-contract.ts) 14/14. Không cộng lại các lượt xác minh bản build. Không chạy lại hồi quy 452 ca.
- API đã dừng. Trước/sau đều có 12 container, 10 volume và 4 mạng. Không còn container Schemathesis. Chưa dùng GUI Postman, không thử đích thật, không nối Portal, Backend hoặc KPI. Không thay đổi Newman, ZAP hay schema chung.

## Report Contract · Cặp 2 ngày 28/12/2026

Nền `feature/zap-engine` tại `5f1cea4`. [Hợp đồng và bàn giao](REPORT-CONTRACT.md) · [Schema chung](../../shared/report.ts) · [Newman](../report-adapters/newman.ts) · [ZAP](../report-adapters/zap.ts). Adapter chạy riêng sau thực thi. Không thay đổi logic hoặc API của hai Engine.

- Giữ báo cáo cũ. Bổ sung `INFORMATIONAL` và `ALERT`. Chỉ cho phép 0 check ở ZAP hoàn tất, có phiên bản đích, metadata hợp lệ, `verified: true` và `alert_count: 0`. Cần xác nhận của nguồn tin cậy. Không suy ra PASS từ 0 cảnh báo. Thiếu mapping, sai số đếm, thiếu bằng chứng hoặc lỗi thực thi thì không xuất báo cáo.
- Đã cài dependency workspace gốc từ lockfile, tắt script cài đặt. Typecheck, build Engine và biên dịch riêng adapter đạt. Đầu ra JavaScript trùng 4 mẫu chuyển đổi. [Report Contract](../tests/e2e/test-report-contract.ts) 14/14, Newman Normalizer 30/30, Result Sanitizer 34/34, ZAP API 10/10. Tổng 88 ca cục bộ, không cộng lại lượt chạy lặp. Chạy tsx ngoài sandbox sau lỗi `uv_os_get_passwd`. Không chạy Docker hoặc bộ 452 ca lịch sử.
- Backend typecheck đạt. Test schema 1 đạt, 1 test PostgreSQL bỏ qua vì thiếu cấu hình DB thử. Validator Backend nhận 5 mẫu báo cáo, từ chối 2 mẫu lỗi và 5 biến thể phiên rỗng sai. Chưa kiểm chứng lưu DB.
- Frontend build đạt trước thay đổi, sau thay đổi lỗi TS2339 tại `ReportUI.tsx` dòng 71 và 80. Cặp 1 cần bổ sung nhãn, xác minh nguồn báo cáo, lưu metadata, migration và xử lý Kiwi. Cặp 3 cần cập nhật đầu vào và điều kiện tính KPI. Chưa sửa các module đó.

## MVP · ZAP Docker Passive Scan REST API ngày 27/12/2026

**Đạt trên lab Docker chỉ có loopback.** [Hướng dẫn chạy, Postman và kết quả](ZAP-API.md) · [API](../src/zap/app.ts) · [Docker](../src/zap/docker.ts) · [Kế hoạch AF và báo cáo](../src/zap/passive.ts). Nhánh `feature/zap-engine`, nền `0bb35f5`. Máy chủ riêng `127.0.0.1:3102`. Không đổi server, lệnh chạy, dependency hoặc danh sách hồi quy Newman.

- Pull `ghcr.io/zaproxy/zaproxy:stable` thành công, đã mới nhất. Docker Linux/amd64 29.1.3, ZAP 2.17.1, digest trùng Z1. `GET /api/zap/health` kiểm tra daemon, image và phiên bản thực trong container. `POST /api/zap/scan` chỉ nhận URL HTTP trùng cấu hình Host và ghim ID lab mạng none. ZAP dùng chung namespace chỉ có loopback của lab.
- Theo yêu cầu MVP, thay đầu vào HAR của thử nghiệm Z1 bằng đúng một GET của `requestor`. Bắt buộc HTTP 200, một lần gửi thành công, hàng đợi thụ động có dữ liệu, `passiveScan-wait` kết thúc và `traditional-json` hợp lệ. Phép thử URL phụ ban đầu trượt dù lab ghi nhận GET. Chốt kiểm tra mã phản hồi và thống kê AF, đối chiếu thêm log phía nhận và instance trong JSON khi nghiệm thu.
- Typecheck và Build đạt sau khi bổ sung kiểu cho test. Lần gọi tsx trong sandbox Windows lỗi `uv_os_get_passwd`, đã chạy lại ngoài sandbox. [zap-api](../tests/e2e/test-zap-api.ts) **10/10** gồm kiểm tra hợp đồng và mô phỏng lỗi Docker, image, container, báo cáo và cleanup. [zap-docker](../tests/e2e/test-zap-docker.ts) **6/6** với Docker thật, gồm health, xác minh báo cáo, 302 không theo redirect, cổng đóng, rút ngắn hạn CLI để thử timeout và mẫu không có cảnh báo. Hai bộ chỉ chạy khi chọn tường minh.
- Bản build chạy riêng trên cổng 3102, health và scan trả HTTP 200. Fixture ghi một `GET /`, JSON có 1 Low, rule 10021, 1 instance. Không cộng lại lượt này. Dừng API, gỡ fixture, 0 container ZAP còn lại. Docker trước và sau giữ 12 container, 10 volume, 4 mạng.
- **452/452** là kết quả Z0, chưa chạy lại. Không thử GUI Postman, ứng dụng đích thật, Backend hiện tại, Active Scan hoặc OpenAPI. Không có xác thực, không mở API ra ngoài máy. Một GET không đại diện cho độ bao phủ toàn hệ thống.

## Z1 · Nghiên cứu OWASP ZAP Docker ngày 27/12/2026

**GO cho Z2 trong phạm vi phân tích thụ động ngoại tuyến, chờ phê duyệt.** [Báo cáo Z1](ZAP-RESEARCH.md) ghi digest đầy đủ, kết quả kiểm chứng, lựa chọn tích hợp và giới hạn MVP. Nhánh `feature/zap-engine`, HEAD `0bb35f5`.

- Docker Linux/amd64 29.1.3, Compose 5.0.1. Pull và inspect `ghcr.io/zaproxy/zaproxy:stable` đạt. ZAP **2.17.1**, image ID rút gọn `d0fa70b1d435`, 1.082.959.885 byte. Đã chạy theo RepoDigest với mạng ngoài bị cô lập. Trước và sau có 12 container, 10 volume, 4 mạng, không còn container ZAP.
- Automation Framework chạy `import` HAR với `sendRequests: false`, `passiveScan-wait` và `report` kiểu `traditional-json`. Hai lượt độc lập trả mã 0. Mẫu HTML có 5 alert và 5 instance, mẫu JSON có 3 alert và 3 instance. Mỗi lượt có một GET tổng hợp, một site, mọi instance khớp dữ liệu đầu vào. Đây là cảnh báo trên fixture, không cộng vào số ca Newman.
- Hai lần dò daemon thiếu khóa hết hạn. Đối chứng trên loopback với xác thực mặc định trả HTTP 200 và đúng phiên bản, không publish cổng. `-autocheck` trả 0 với kế hoạch OpenAPI rỗng và 1 khi sai tên job. Có lỗi phân giải hostname cục bộ trong mạng cô lập, cần kiểm tra thêm ở Z2. Chưa chạy import OpenAPI, xác thực ứng dụng, Baseline Scan, API Scan, Active Scan hoặc quét đích thật.
- Typecheck và Build đạt. **452/452** là mốc Z0, không chạy lại trong Z1. Chỉ cập nhật tài liệu, chưa triển khai Runner, Execution API hay thay đổi Newman. Đề xuất giữ Docker không mạng ngoài, xác minh quyền trên từng fixture và có bộ chuẩn hóa, lọc riêng cho ZAP trước khi nối báo cáo.

## Z0 · Xác minh Newman sau tích hợp monorepo ngày 27/12/2026

**GO cho Z1 trong phạm vi baseline Newman.** Trên `feature/zap-engine`, HEAD `0bb35f53abb4c6b9576ce0491ec4acc5df8374d5` trùng `develop` và hai ref theo dõi từ xa trên máy. Lượt mới đạt **452/452** trên fixture tổng hợp, bằng [mốc trước refactor ngày 22/12](#baseline-newman-engine-prototype-trước-refactor).

- Môi trường Windows, Node.js 24.17.0, npm 11.13.0, OpenSSL 3.2.3, Docker client và server 29.1.3 Linux/amd64, Compose 5.0.1. Ban đầu thiếu dependency và daemon đang tắt. Đã bật Docker Desktop và chạy `npm.cmd ci --ignore-scripts --no-audit --no-fund --prefer-offline` trong `engine/`. Đủ 11 phụ thuộc trực tiếp, gồm Newman 6.2.3. Có cảnh báo gói phụ thuộc đã ngừng hỗ trợ. Không đổi lockfile hay Execution Policy.
- `npm run typecheck`, `npm run build`, `npm run docker:build` đều thành công. Image `vnpt-engine-stage5:local` có ID `b774e950c3cd`.
- `npm run test:all` từ 06:55:36 đến 07:44:03 UTC đạt **441/441**, mã thoát 0. Gồm 407 ca đến G11, 19 ca `target-v2` và 15 ca `execution-v2`. Docker Isolation đạt. Không cộng lại preflight 49/49, 5 assertion fixture hoặc tiêu chí Gateway.
- `npm run test:suite -- lab-owner` từ 07:44:15 đến 07:45:00 UTC đạt **11/11**, mã thoát 0, tài khoản Windows thường với Execution Policy Restricted. Trước/sau có 0 container, 0 volume và 0 mạng thử nghiệm. Tổng tài nguyên Docker trên máy giữ nguyên ở 12 container, 10 volume và 4 mạng.
- Không có ca thiếu hoặc lỗi trong bộ 452 ca. Không chạy collection crAPI cá nhân, lab thật, Postman Desktop, Portal thật hoặc ZAP. Không chạy lặp các lệnh con đã nằm trong [test:all](../tests/run.ts).

## Baseline Newman Engine Prototype trước refactor

**Đạt 452/452 sau bản sửa vòng đời socket Ingress.** Lượt nghiệm thu ngày 22/12/2026 từ 07:11:22 đến 07:47:32 UTC trên workspace nhánh `feature/newman-engine`, HEAD `eb2735b` cùng các thay đổi chưa commit. Typecheck, Build, Docker Build và Docker Isolation đạt. `npm run test:all` đạt 441/441, gồm 19/19 `target-v2` và 15/15 `execution-v2` với TC-IN-02 HTTPS. `npm run test:suite -- lab-owner` chạy riêng đạt 11/11 trên Windows. Không cộng lặp preflight 49/49, assertion fixture 5/5 hoặc các tiêu chí Gateway. Trước và sau lượt chạy đều có 0 container, 0 volume và 0 mạng thử nghiệm của Engine. Dùng dữ liệu tổng hợp, không thực thi Collection crAPI cá nhân.

## Nghiệm thu Collection và Target Ingress

**Trên nền `eb2735b`** · REST v2 giữ nguyên. Host dùng `ApprovalDirectory` để duyệt riêng digest đầu vào, từng bước, tên biến Bearer, tiền tố cùng origin cho `url_mail` và hai container đã ghim. Không nhận quyền từ Collection. [Hợp đồng mạng](TARGET-CONTRACT.md#target-ingress) và [ma trận tính năng](POSTMAN-FEATURE-MATRIX.md#collection-qua-target-ingress) mô tả giới hạn. Acorn chỉ phân tích cú pháp. Không nạp module hoặc chạy mã tải lên.

- Đã chạy riêng Typecheck, Build, Docker Build, kiểm tra mạng, `postman-scenario` 15/15, `target-v2` 19/19 và 5/5 TC-IN. TC-CP-01–08 kiểm tra tệp import, phạm vi biến, tập lệnh cho phép, metadata, header, GET body, Content-Type, Bearer và alias. Đã sửa cấu hình fixture khởi chạy Ingress bằng entrypoint `node` tường minh sau lỗi HTTP 503 khi đối chiếu tiến trình. Giữ nguyên kiểm tra danh tính.
- TC-IN-01–02 dùng nguyên body của [mẫu Postman](Newman-Ingress.postman_collection.json) qua REST API v2 trên Docker. HTTP và HTTPS đều trả 200, `COMPLETED`, `MATCH`. Mỗi phiên có 4/4 request đúng thứ tự GET, PUT, GET, DELETE và 5/5 assertion đạt. Receiver ghi nhận đủ bốn lượt. TC-IN-03–04 từ chối volume, Receiver hoặc tên TLS sai. TC-IN-05 trả 422 và Receiver ghi nhận 0 lượt cho cả năm biến thể bị cấm dù đã ghim digest mới.
- [Demo](../README.md#demo-postman-với-target-ingress) riêng qua HTTPS cũng đạt 4/4 request, 5/5 assertion và `MATCH`. Đã thử bằng HTTP client với body từ tệp import. Chưa thao tác giao diện Postman Desktop. Sau khi dừng demo còn 0 container, 0 volume và 0 mạng thử nghiệm của Engine.

**Hồi quy trước khi sửa socket ngày 22/12/2026** · Mốc 407 qua G11, `target-v2` 19/19, preflight 49/49 và Docker Isolation đều đạt. Bộ cuối `execution-v2` báo lỗi TC-IN-02. `lab-owner` riêng đạt 11/11. Lượt này không đạt và được ghi riêng với [lượt chốt Prototype sau sửa](#baseline-newman-engine-prototype-trước-refactor).

**Chẩn đoán và kiểm tra sau sửa** · Khi chạy theo thứ tự HTTP rồi HTTPS, có lần Receiver chỉ ghi nhận 2/4 lượt HTTPS. Host trả `MISMATCH`, không xác nhận thành công. Lỗi xảy ra gián đoạn, chưa chứng minh được tác nhân duy nhất. Ingress đã được sửa để gửi hết byte còn đợi khi Backend kết thúc luồng, chủ động đóng TCP và giữ chỗ tới khi cả hai socket đóng. Giữ nguyên hạn mức, kiểm tra TLS, số lượt kỳ vọng và điều kiện `MATCH`. Typecheck, Build, Docker Build và kiểm tra mạng đạt. `npm run test:suite -- execution-v2` đạt 15/15 sau sửa. Chạy riêng thêm cặp TC-IN-01 rồi TC-IN-02 đạt 2/2, không cộng lặp. Không chạy lại toàn bộ. Không còn container, volume hoặc mạng thử nghiệm của Engine.

**Giới hạn** · [Catalog](../tests/collections/catalog.postman_collection.json) là Collection v2.1 độc lập, dùng dịch vụ có trạng thái với Ingress và Receiver riêng. Không quy đổi ca Catalog thành ca crAPI. Hai file crAPI gốc vẫn nguyên vẹn, cùng nội dung sau khi bóc lớp ngoài. Kiểm tra tĩnh sau thay đổi nhận diện được 27/58 lời gọi `pm.test` trong các event test xét riêng. Không có bộ event đầy đủ nào trong 49 request biên dịch được. Cả lô kế thừa script can thiệp `X-Forwarded-For`, request 40 có GET body. Chưa chạy 49 request hoặc 58 assertion crAPI. Phân loại chi tiết dưới đây ghi nhận phiên bản trước thay đổi.

## Đối chiếu crAPI với REST v2 tại `eb2735b` · 22/12/2026

**Dừng trước thực thi.** Chưa cấp quyền hoặc gửi request. Chưa có kết quả assertion, HTTP từ crAPI, quyết định Gateway hay biên nhận của phiên. Không dùng kết quả của demo G12 hoặc vé R3 đã tiêu thụ để nghiệm thu Collection này.

- Typecheck, Build và `npm run test:crapi` đạt. Input 13/13, bảo toàn Postman 21/21, preflight tĩnh 49/49 với Environment mẫu. Không chạy lại 439 ca. Không đọc Environment cá nhân hay thực thi script.
- `crAPI.postman_collection.json` có một lớp bọc `collection`. Giá trị bên trong bằng toàn bộ `crAPI.normalized.json` sau khi parse. Cả hai cho cùng 49 lượt theo thứ tự, gồm 20 GET, 26 POST, 1 PUT, 2 DELETE. Không cộng lặp.
- Cả 49 item có `uid` và `protocolProfileBehavior` ngoài danh sách v2. Cả 97 event có `script.id` ngoài schema đóng. Trong 58 lời gọi `pm.test`, đối chiếu cú pháp từng lời gọi riêng cho thấy 26 khớp, 32 chưa khớp. Không có nhóm event nguyên bản nào của 49 request biên dịch được. Số liệu tĩnh không phải số assertion PASS/FAIL.
- Có 47 lượt đặt User-Agent, 4 lượt đặt Authorization trực tiếp và 35 lượt có cấu hình Bearer khác mẫu v2. Các nhóm có thể trùng. Environment mẫu tự khai hai biến dành riêng. Bốn lượt số 5, 8, 42 và 46 dùng `url_mail` với tiền tố path riêng. Không tự bỏ trường hoặc đổi đích.
- Không thấy cấu hình nguồn quyền, chủ thể hoặc khóa API v2 trong môi trường khởi động đã kiểm tra. Năm container crAPI đều dừng. `crapi-web` thuộc mạng riêng, có hai cấu hình publish cổng và không có ánh xạ ExtraHosts. Không đáp ứng [điều kiện Target TCP](TARGET-CONTRACT.md#g12--target-tcp-đã-duyệt). Chưa xác minh được nguồn biên nhận độc lập. Trước và sau kiểm tra đều có 0 container, 0 volume và 0 network thử nghiệm Engine.

Chỉ thử lại khi có bản tương thích đã đối chiếu ngữ nghĩa, cấu hình Target cô lập và bằng chứng phía nhận được xác minh, cùng bản duyệt độc lập cho chính xác dữ liệu và từng lượt. Theo [hợp đồng Postman v2](API-CONTRACT.md#execution-api-v2), gửi object bên trong lớp bọc hoặc bản normalized tương ứng đúng một lần vào trường `collection`. Không dùng bản duyệt demo hoặc chạy trực tiếp các request con.

### Kết quả đối chiếu ngữ nghĩa trước khi mở rộng v2

**BLOCKED trước REST.** Có thay đổi danh tính nguồn gọi nằm ngoài sáu quyết định đã duyệt. Không sửa Engine, Collection, cấu hình mạng hay hồ sơ quyền. Chưa triển khai hoặc nghiệm thu Target Ingress. Không có quyết định Gateway, response, assertion runtime hoặc bằng chứng độc lập cho lô này.

Cả 48 pre-request event có `require()` dùng `Property.replaceSubstitutions` của `postman-collection`. Sáu bản văn script có cùng thao tác xóa rồi ghi lại `X-Forwarded-For`. Có 45 event đọc biến Collection và tạo giá trị nếu thiếu. Ba event của request 1, 21 và 36 sinh lại giá trị, trong đó request 1 còn tạo dữ liệu thử. Một event ở cấp Collection và 47 ở cấp request. Request 3 và 49 cũng kế thừa event cấp Collection. Đây là kết quả đọc tĩnh, không nạp module theo chỉ dẫn của script.

Header định danh nguồn chỉ thuộc hạ tầng tin cậy. Không chuyển quyền này cho Collection, không bỏ thao tác rồi báo tương thích. Cần chủ kịch bản cung cấp bản đã duyệt không phụ thuộc vào việc thay danh tính nguồn. Request 40 có GET body raw không rỗng và bật `disableBodyPruning`. Request 29 có tùy chọn tắt Content-Type tự sinh. Cần xác nhận ngữ nghĩa dự kiến của cả hai trước khi duyệt bản thay thế. Không tự đổi GET, bỏ body hay header. Nguồn quyền phải gắn đúng digest mới và phê duyệt tường minh cả bốn lượt dùng `url_mail`.

**Bảng đối chiếu toàn lô.** Số thứ tự bắt đầu từ 1 theo tệp, mỗi cặp là `request → lời gọi pm.test`. Đây là số đối chiếu tĩnh, không phải ID do Newman cấp. Tất cả 49 request và 58 lời gọi đều **chưa chạy**. Phân loại cú pháp chỉ dùng nội dung test event riêng để đối chiếu với `compileRules`. Không có bộ event đầy đủ nào qua được bộ biên dịch hiện tại.

| Phân loại | Đối chiếu theo thứ tự |
|---|---|
| 26 lời gọi trong event test khớp khi xét riêng | 1→1, 3→4, 6→9, 7→10, 9→13, 10→14, 12→16, 13→17, 17→20, 18→21, 19→22, 22→26, 23→27, 26→30, 27→31, 28→32, 30→34, 31→35, 33→37, 35→39, 38→43, 41→46, 43→49, 45→52, 47→55, 49→58 |
| 12 lời gọi trong event test đơn chưa tương thích | 11→15, 15→18, 16→19, 20→23, 24→28, 25→29, 29→33, 32→36, 34→38, 37→42, 39→44, 40→45 |
| 20 lời gọi trong 10 event có hai pm.test chưa tương thích | 2→2–3, 4→5–6, 5→7–8, 8→11–12, 21→24–25, 36→40–41, 42→47–48, 44→50–51, 46→53–54, 48→56–57 |
| Không có pm.test | Request 14 |

Đã chạy lại Typecheck, Build và `npm run test:crapi` thành công, 34/34 ca và preflight tĩnh 49/49. Docker cục bộ có 5 container crAPI đều dừng, 0 container, 0 volume và 0 network thử nghiệm Engine. Chưa có cấu hình v2 trong các biến môi trường đã kiểm tra. Mốc 439/439 thuộc lần nghiệm thu trước. [Demo Postman hiện có](../README.md#chạy-thử-g12-bằng-postman-desktop) chỉ dùng Backend thử nghiệm và hai body mẫu cố định.

## Checklist GĐ 10–12

- [x] 10.1 · Phân định Portal, bên phê duyệt, Engine. Mô tả Target, Approved Scope, Execution Policy và vòng đời. Có kiểu TypeScript riêng, ví dụ giả và 24 ca trong kế hoạch.
- [x] 10.2 · Nguồn phê duyệt giả lập và 6/6 ca TC-TS. Chỉ tra cứu bản hiện hành, chưa cấp quyền thực thi.
- [x] 10.3 · [Target Validator](../src/validators/target.validator.ts) ngoại tuyến, 7/7 TC-TV. Kết quả không cấp quyền thực thi.
- [x] 10.4 · [Scope Policy Validator](../src/validators/scope-policy.validator.ts) ngoại tuyến, 11/11 TC-SP. Chỉ xét quyền giả tại thời điểm kiểm tra.
- [x] 10.5 · [Input Integration](../src/validators/input-integration.validator.ts) ngoại tuyến, 12/12 TC-II. Đối chiếu toàn lô, không lập kế hoạch thực thi.
- [x] 10.6 · [Execution Plan](../src/services/execution-plan.ts) ngoại tuyến, 13/13 TC-EP. Giữ Policy và thứ tự tuyến đã xác thực, chưa cấp quyền chạy.
- [x] 10.7.1 · [Hợp đồng và phiên](TARGET-CONTRACT.md#10-runtime-policy-contract--session-binding) trong bộ nhớ. TC-GR-01–07 và 10 đạt 8/8.
- [x] 10.7.2 · [Runtime Authorization](TARGET-CONTRACT.md#11-runtime-authorization) trong cùng host. TC-GR-08 và 09 đạt 2/2, toàn bộ TC-GR ngoại tuyến đạt 10/10.
- [x] 10.7.3 · [Docker Control Channel PoC](TARGET-CONTRACT.md#12-docker-control-channel-poc). TC-CC-01–07 đạt 7/7. Tiến trình thử nghiệm riêng, chỉ dùng DENY.
- [x] 10.7.4.1 · [Runtime Contract & Key Binding v2](TARGET-CONTRACT.md#13-runtime-contract--key-binding-v2) trong bộ nhớ theo phương án B. RC-01–07 đạt 7/7.
- [x] 10.7.4.2 · [Gateway Runtime Process & Lifecycle](TARGET-CONTRACT.md#14-gateway-runtime-process--lifecycle). RL-01–06 đạt 6/6, HELLO v2 và một chủ socket, chưa chuyển tiếp HTTP v2.
- [x] 10.7.4.3 · [Host Control Channel Integration](TARGET-CONTRACT.md#15-host-control-channel-integration). HC-01–09 đạt 9/9. Dừng ở READY, đóng kênh thử nghiệm, chưa mở HTTP v2.
- [x] 10.7.4.4 · [Gateway Request Enforcement & Backend Evidence](TARGET-CONTRACT.md#16-gateway-request-enforcement--backend-evidence). RQ-01–10 đạt 10/10. Đã nghiệm thu tại `3437b2d`.
- [x] 10.7.4.5 · [Runtime Authorization & Controlled Forwarding](TARGET-CONTRACT.md#17-runtime-authorization--controlled-forwarding). RF-01–14 đạt 14/14 trên Docker mock. Đã nghiệm thu tại `32110c2`.
- [x] 10.7.4.6 · Hồi quy tích hợp và kiểm thử lỗi. TC-GR-11–24 đạt 14/14.
- [x] 10.7.5 · TC-GR-01–26 đạt trên mock theo hai lượt. Đã kiểm tra biên nhận sai ID và dừng Gateway giữa hai request.
- [x] 10.8 · Target Connector trong Gateway mock, 4/4 TC-CT.
- [x] 10.9 · Bằng chứng độc lập tại Receiver mock. TC-IE-01–02 đạt 2/2.
- [x] 10.10 · Một GET /health qua Newman v2, Gateway và Connector Unix đến crapi-web cô lập. HTTP 200, assertion PASSED, bằng chứng độc lập MATCH và cleanup đạt.
- [x] 10.11 · Dùng lại MATCH của R3. Typecheck, Build, Docker Build và 394/394 ca đạt, cleanup sạch.
- [x] 11.1 · Ma trận tính năng Postman đối chiếu đầu vào, plan, runtime v2, phạm vi hỗ trợ và tiêu chí kiểm tra trên mock.
- [x] 11.2–11.8 · Biến theo phiên, Query Parameters, Dynamic API Path, method, header, body, xác thực và dữ liệu giữa các bước.
- [x] 11.9–11.13 · Kịch bản có kiểm soát, assertion, bằng chứng runtime, chuẩn hóa và lọc.
- [x] 11.14 · Nghiệm thu bảo mật, giới hạn tài nguyên, hồi quy và cleanup. Bảo toàn 394 ca và bổ sung 24 ca.
- [x] 12.1–12.9 · Quyền độc lập, Target và mạng cô lập, Connector HTTP/HTTPS qua TCP, thu hồi giữa phiên, đối chiếu bằng chứng phía nhận và cleanup.
- [x] 12.10–12.12 · Nghiệm thu kỹ thuật Execution API v2 từ client HTTP với body của Postman và JSON theo hợp đồng Portal. Có tệp import và tài liệu bàn giao. Chưa nghiệm thu trực tiếp trên UI Postman hoặc ứng dụng Portal thật.

### Cập nhật triển khai G12

**Lượt nghiệm thu cuối ngày 21/12/2026 theo UTC** · Từ 16:37:42 đến 17:09:36 UTC, tương ứng 23:37 ngày 21/12 đến 00:09 ngày 22/12 tại Việt Nam. Kết thúc với mã thoát 0.

| Kiểm tra | Kết quả |
|---|---|
| Typecheck, Build, Docker Build, `git diff --check` | Đạt. Đã kiểm tra thêm khoảng trắng của 14 tệp mới |
| `npm run test:all` | 428/428. Bao gồm 407 ca cũ, 11 TC-VA và 10 TC-TC |
| `npm run test:suite -- lab-owner` | 11/11 trên fixture Windows bằng tài khoản thường, ngoài `test:all` |
| Tổng ca riêng biệt | **439 đạt, 0 trượt**. Bảo toàn 418 ca và thêm 21 ca G12 |
| Các bộ thành phần đã nằm trong hồi quy | Runtime Enforcement 20/20, Normalizer 32/32, Sanitizer 36/36, API v1 34/34, Portal mock 3/3, Newman Scenario 9/9 |
| Kiểm chứng bổ sung, không cộng vào tổng | Preflight tổng hợp 49/49, Docker Isolation đạt, 5/5 assertion fixture, kiểm tra tại Backend và đối chiếu TC-GR-01–26 đạt |
| Docker trước và sau | Cả hai lần đều có 0 container, 0 volume và 0 network kiểm thử theo tiền tố `vnpt-g` |

Giới hạn nghiệm thu là Target có một listener TCP trong container Docker cô lập đã duyệt. Cặp 1 cần xác nhận quyền và tích hợp Portal thật. Người vận hành kiểm tra trực tiếp bằng Postman Desktop. Không có lần chạy UI hoặc xác nhận của Cặp 1 trong số ca trên.

- 12.12 · HTTP và HTTPS mỗi phiên có 5 biên nhận thật tại Backend Docker và kết quả MATCH. Đạt toàn bộ 21 ca G12 trong lượt hồi quy cuối. Các lần chạy chọn lọc và demo không tính thêm.
- 12.10 · POST /api/v2/executions dùng lại router, controller, giới hạn body và lỗi của v1. Xác thực riêng trước khi đọc JSON.
- 12.11 · Service dùng chung một chỗ chạy giữa hai phiên bản. Gọi Newman TCP với quyền đã ghim, dừng cấp lượt sau khi mất client. Giữ chỗ cho đến khi đã dọn phiên.
- 12.7 · Mode CONTROLLED_TCP riêng, giữ xác minh phiên và quyền theo từng lượt, so payload, giới hạn deadline, có kiểm tra cô lập trong ba namespace trước kích hoạt.
- 12.8 · Đã thực thi trên hai Backend Docker chạy HTTP và HTTPS riêng, không xuất cổng ra host. Mỗi phiên thực thi GET, POST, PUT, PATCH và DELETE. Backend kiểm tra Bearer thử, dữ liệu thay biến, query, trace, JSON UTF-8 và text.
- 12.9 · Kiểm tra trực tiếp biên nhận và bộ đếm trên Target theo instance, giữ tiền tố và đối chiếu từng lượt. Thiếu nguồn bằng chứng trả UNAVAILABLE.
- 12.6 · Chuyển tiếp HTTP và HTTPS qua TCP ghim địa chỉ, cổng và hostname TLS. Không theo redirect, không retry. Giới hạn response 64 KiB, chỉ trích trường G11.
- 12.5 · Connector có container riêng, chỉ chia sẻ namespace của đúng Target Docker network none. Kiểm tra DNS, danh sách listener và đường ra trước khi cấp cấu hình.
- 12.2 · Nguồn chỉ đọc độc lập ngoài REST và interface ApprovalDirectory. Cấu hình do chủ hệ thống quản lý.
- 12.3 · Đối chiếu danh tính bên gọi, Project, Target, Scope và Grant. Từ chối bản ghi trùng, sai địa chỉ hoặc revision.
- 12.4 · Ràng buộc bản duyệt với digest của input, danh sách lượt và pin mạng. Đọc lại khi kiểm tra quyền, không dự phòng từ bản cũ.
- 12.1 · Định nghĩa Target TCP theo origin chuẩn, IP và cổng ghim, ID container đầy đủ, CA tùy chọn và chế độ biên nhận. Chỉ xét loopback của namespace Target không mạng.

Mốc trước khi triển khai là `c78f12d`. Chỉ dùng Backend kiểm thử Docker độc lập, không chạy crAPI hoặc cấp vé Local Lab.

**Bàn giao** · [Hướng dẫn Postman](../README.md#chạy-thử-g12-bằng-postman-desktop) · [Tệp import](Newman-Engine-v2.postman_collection.json) · [Hợp đồng v2](API-CONTRACT.md#execution-api-v2) · [Quyền và mạng](TARGET-CONTRACT.md#g12--target-tcp-đã-duyệt)

| Kiểm tra G12 | Bằng chứng trong bộ kiểm thử |
|---|---|
| TC-VA-01–05 | Đúng Project, Subject, revision và digest. Chặn origin mơ hồ, IP literal, DNS lẫn địa chỉ, quyền tự khai, bản duyệt trùng, thiếu hoặc khác phiên bản |
| TC-VA-06–09 | Đổi input hoặc pin, hết hạn, vượt quyền, script tùy ý, thay đổi và xóa bản ghi trong nguồn tệp |
| TC-VA-10–11 | Hai body Postman giữ nguyên template sau giải mã. REST tách khóa hai phiên bản, xác thực trước JSON, chặn body vượt giới hạn và sai revision |
| TC-TC-01–02 | REST loopback nhận nguyên body của tệp Postman hoặc JSON tương đương từ client Node. Newman chạy 5 request, HTTP phía nhận lần lượt 200, 200, 200, 200 và 403. Gateway cho phép đúng 5 lượt. Assertion thực có 4 đạt và 1 trượt có chủ đích. Báo cáo COMPLETED, evidence MATCH cho mỗi giao thức |
| TC-TC-03 | Sau biên nhận đầu, thu hồi trong khi Backend giữ phản hồi. Kiểm tra HTTP 429 cho phiên cạnh tranh, đọc lại quyền sau thu hồi, INCOMPLETE, MATCH và đúng 1 lần nhận |
| TC-TC-04–06, 10 | Sai tên trên chứng thư, CA không tin cậy, địa chỉ khác và một hostname có thêm IP ngoài pin. Không có request HTTP đến Backend |
| TC-TC-07–09 | Thiếu nguồn biên nhận trả INCOMPLETE cùng UNAVAILABLE. Redirect và response quá 64 KiB dừng ở 1 lượt, không retry |

Đã thử khởi động demo, nhận `V2_DEMO_READY`, dùng JSON raw HTTPS nguyên bản của tệp import và nhận đủ 5 kết quả, `COMPLETED`, `MATCH`. Dừng bằng Enter, nhận `V2_DEMO_STOPPED` và còn 0 container, volume, network thử nghiệm. Hai body mẫu khớp schema v2. Ví dụ báo cáo trong tài liệu qua Sanitizer bản build. Không cộng các lượt này thành ca mới.

**Lần hồi quy đầu** · `test:all` dừng ở TC-TC-03 sau khi vượt mốc 407 ca và đạt 11/11 TC-VA. Còn 0 container, volume và network kiểm thử. Bộ chạy chỉ lưu mã ca lỗi. Fixture cũ có khoảng thời gian giữa lúc Backend nhận lượt đầu và lúc Host đọc bộ đếm qua Docker, trong đó lượt kế tiếp có thể đã bắt đầu. Đã chuyển bộ đếm sang ghi nguyên tử và cho handler thử nghiệm chờ tín hiệu sau khi thu hồi, có hạn chờ và xác nhận đã đọc lại nguồn quyền. Không sửa logic cấp quyền hay tăng timeout của phiên. Sau sửa, typecheck, build, Docker Build, kiểm tra mạng và TC-TC-03 riêng đạt, cleanup sạch.

**Danh sách file của G12**

| Nhóm | Tạo mới | Chỉnh sửa |
|---|---|---|
| Gốc và tài liệu | `compose.tcp.yaml`, `docs/Newman-Engine-v2.postman_collection.json` | `AGENTS.md`, `README.md`, `package.json`, `docs/API-CONTRACT.md`, `docs/TARGET-CONTRACT.md`, `docs/POSTMAN-FEATURE-MATRIX.md`, `docs/ROADMAP.md`, `docs/PROGRESS.md` |
| REST và vận hành | `src/input-digest.ts` | `src/app.ts`, `src/server.ts`, `src/controllers/execution.controller.ts`, `src/routes/execution.routes.ts` |
| `src/services/` | `tcp-approval.ts`, `tcp-receiver.ts` | `backend-evidence.ts`, `docker-channel.ts`, `execution.service.ts`, `postman-scenario.ts`, `runtime-session.ts`, `scenario-variables.ts` |
| `src/isolation/` | `demo-receiver.ts`, `tcp-connector.ts`, `tcp-guard.ts`, `tcp-policy.ts`, `tcp-provision.ts` | `docker-project.ts`, `execution.ts`, `gateway.ts`, `newman-v2-adapter.ts`, `newman-v2.ts`, `runtime-contract.ts`, `runtime-evidence.ts`, `runtime-forwarding.ts`, `runtime-gateway.ts`, `runtime-request.ts`, `scenario-wire.ts`, `target-connector.ts` |
| Kiểm thử | `tests/e2e/test-target-v2.ts`, `tests/e2e/test-execution-v2.ts`, `tests/fixtures/demo-service.ts`, `tests/fixtures/tcp-target.ts` | `tests/run.ts` |

### Cập nhật triển khai G11

**Nghiệm thu ngày 21/12/2026, 10:46:19–11:25:42 UTC** · Typecheck, Build, Docker Build và Full Regression đạt. `npm run test:all` đạt **407/407**. `npm run test:suite -- lab-owner` bằng tài khoản Windows thường đạt **11/11**. Tổng **418/418**, 0 lỗi, 394 ca cũ và 24 ca mới. Các lần chạy chọn lọc trước đó không cộng lại.

| Phạm vi | Kết quả thực tế |
|---|---|
| G0–G10 trong `test:all` | 383/383 gồm 296 ca gốc, 7 Runtime Contract, 7 Local Lab và 73 ca Docker runtime |
| G11 trong `test:all` | [TC-NS-01–15](../tests/e2e/test-postman-scenario.ts) 15/15 ngoại tuyến và [TC-ND-01–09](../tests/e2e/test-newman-scenario.ts) 9/9 Docker |
| Kiểm tra thành phần trong các bộ trên | Runtime Enforcement 20/20, Normalizer 32/32, Sanitizer 36/36, Execution API 34/34, Portal E2E 3/3 |
| Bằng chứng riêng, không cộng vào tổng | Preflight 49/49 trên dữ liệu tổng hợp, Docker Isolation đạt, 5/5 assertion fixture G10, TC-GR 26/26 |
| Cleanup | Trước và sau hồi quy đều còn 0 container, 0 volume và 0 network thử nghiệm `vnpt-g` |

G11 chỉ có điểm vào nội bộ trên Docker mock. Giữ nguyên REST v1, Local Lab, Docker Isolation và thứ tự cấp quyền G10. Chưa triển khai G12. Không dùng Collection cá nhân, cấp vé hoặc gọi crAPI trong đợt này.

- 11.14 · Đã đăng ký `postman-scenario` và `newman-scenario` trong `tests/run.ts`. Trước khi chạy toàn bộ, đã đạt 15/15 ngoại tuyến, 7/7 Docker rồi 2/2 Docker bổ sung. Hai ca bổ sung kiểm tra path động ngoài quyền và body cùng độ dài bị đổi.
- 11.12 · Bổ sung NewmanScenarioResult, đối chiếu quan sát SDK với kết quả có chữ ký và tổng hợp assertion theo từng lượt.
- 11.13 · Chỉ xuất kết quả qua Sanitizer hiện có, giữ INCOMPLETE nếu mâu thuẫn. Docker lần đầu 3/4 do Adapter đòi Content-Length ở DELETE không body. Sau khi kiểm tra đúng định dạng Newman này và giữ đối chiếu toàn bộ byte đến FIN, TC-ND-01 đạt.
- 11.10 · Worker Newman chỉ sinh assertion từ mẫu cố định, kiểm tra tên, thứ tự, số liệu và lỗi SDK.
- 11.11 · Gateway đợi FIN và xác minh nội dung trước chuyển tiếp, Connector kiểm tra lại, Backend ghi dấu nội dung độc lập.
- 11.7 · Bearer cấp riêng từ Host, gắn với lượt đã duyệt, không nhận Authorization từ Collection.
- 11.8 · Truyền có kiểm soát id, ok, method theo phiên, ràng buộc query và path cụ thể trong quyền mock.
- 11.9 · Biên dịch điều kiện trước request theo cú pháp đóng. Không chuyển mã đầu vào cho Newman.
- 11.5 · Hợp đồng mock cho năm method, path chính xác và query có thứ tự, giới hạn 16 cặp.
- 11.6 · Schema header, JSON và text sau phân giải. So khớp byte sau FIN.
- 11.2 · Dùng lại buildVariableMap, kiểm tra kiểu, độ dài, ưu tiên và tên biến được bảo vệ.
- 11.3 · Biến phiên tách theo execution, giới hạn 128 khóa, xóa khi đóng.
- 11.4 · Bốn biến động được phép, chốt giá trị theo lượt và kiểm tra từng segment.

TC-ND-01 chạy 5 lượt Newman. Đã đối chiếu GET, POST, PUT, PATCH, DELETE tại Backend cùng 4 assertion đạt và 1 trượt theo chủ đích ở PATCH. HTTP 403 của DELETE được xác nhận là phản hồi Backend được phép. TC-ND-02–09 kiểm tra thu hồi quyền, query sai, script bị cấm, thay bản duyệt trong VERIFY, sai dấu nội dung ở receiver, redirect, path động sai và thay body cùng độ dài. TC-ND-09 dùng Host kiểm thử ký DENY sau khi so sánh dấu nội dung. Không coi kết quả ấy là bằng chứng về Target ngoài mock.

### G11.1 · Ma trận tính năng Postman

- [Ma trận](POSTMAN-FEATURE-MATRIX.md) ghi nhận 15 nhóm tính năng. Năm ví dụ query và path động là kỳ vọng cho mock, chưa triển khai. Số liệu Collection tham chiếu lấy từ kiểm kê tĩnh trong ROADMAP, không đọc lại dữ liệu cá nhân.
- Typecheck và Build đạt. Sau khi sandbox gặp lỗi `uv_os_get_passwd` khi khởi động tsx, đã chạy bằng token thường trên fixture tổng hợp. Năm suite ngoại tuyến đạt **71/71** gồm `postman-validation` 21/21, `variable-resolver` 14/14, `input-integration` 12/12, `scope-policy-validator` 11/11 và `execution-plan` 13/13. Các ca này thuộc mốc G10, không cộng thêm vào 394.
- Chỉ cập nhật tài liệu. Không đổi hợp đồng thực thi, không mở mạng, không chạy Docker, Local Lab hay Full Regression. G12 mới được chốt phạm vi. Thiết kế mạng và hợp đồng API có phiên bản còn cần duyệt trước khi tích hợp.

### Nghiệm thu G10.10 và G10.11 ngày 21/12/2026

- [Biên nhận R3](CRAPI-LAB-APPROVAL.md#kết-quả-phiên-r3). Đã xác minh hồ sơ và plan bằng tài khoản thường. Một phiên, một GET /health, không retry. Newman nhận 200 và assertion đạt. Access log riêng của crapi-web khớp một lượt. Kết quả chỉ xác minh handler sức khỏe trong instance tạm đã ghim. Chưa kiểm thử API nghiệp vụ hoặc Collection cá nhân.
- Hồi quy sau phiên thật, từ 06:19:20 đến 06:45:29 UTC. Typecheck, Docker Build và Build trong `npm run test:all` đạt. Chỉ dùng fixture tổng hợp. Không mở lại lab.
- `npm run test:all` đạt **383/383** ca riêng biệt. Bộ đếm chính 296 gồm 230 ca gốc, 59 ca qua G10.7.2 và 7 ca Docker Channel. Cộng 7 Runtime Contract, 7 Local Lab và 73 ca Docker runtime (6 RL, 11 HC, 14 RQ, 23 RF, 2 Gateway Acceptance, 4 Connector, 2 Receiver, 10 Newman v2, 1 Lab Transport).
- `npm run test:suite -- lab-owner` đạt **11/11** trên Windows. Tổng **394/394**. Ma trận TC-GR 26/26, Preflight 49/49, cô lập mạng và assertion fixture 5/5 đạt. Không cộng lại các tiêu chí hoặc phiên thật.
- Trước và sau lab, sau hồi quy đều còn 0 container, 0 volume và 0 network thử nghiệm `vnpt-g`. Vé R3 đã tiêu thụ. Dừng ở G10, giữ nguyên API mock.

### Cập nhật Local Lab trước R3 ngày 21/12/2026

- Chủ lab duyệt [revision động](CRAPI-LAB-APPROVAL.md#hợp-đồng-cấp-quyền-từ-r3). Công cụ C# chỉ chuyển từ R2 cũ hoặc N hiện hành sang N+1 sau xác nhận. Yêu cầu hết cả hai hạn, chưa tiêu thụ, chưa thu hồi và lịch sử hợp lệ. Công bố hồ sơ cùng chỉ mục, giữ Target 1, một phiên, một GET /health. Cả Host và Gateway ghim Scope 30 phút, Grant phía Host từ T+2 đến trước T+27.
- Đã khắc phục mất vé khi mã không khớp. Khóa độc quyền hồ sơ, kiểm tra lại mã vé, dấu nội dung và ngân sách trước khi mở vé bằng `DeleteOnClose`. Fixture chặn 119.999 ms, cho phép đúng 120.000 ms, chỉ một tiến trình lấy được vé. Mã lỗi CLI theo bước, không xuất hồ sơ.
- Typecheck, Build, Docker Build, `LAB_CONFIG_VALID` và Docker Network Isolation đạt. Sandbox không đọc được danh tính cho tsx, nên đã chạy bộ chọn lọc với token Windows thường. `lab-owner` **11/11**, `local-lab` **7/7**, `runtime-contract` **7/7**, `lab-transport` **1/1**, `newman-v2` **10/10**. Không cộng lượt kiểm tra lặp. Sau thử nghiệm còn 0 thư mục fixture Windows, 0 container, volume và network `vnpt-g`.
- Không chạy lại Full Regression. Không đọc, sửa hay cấp hồ sơ thật, chưa chạy GET hoặc xác nhận MATCH. Chuyển R2 thật bằng token quản trị là thao tác riêng của chủ lab. Không nghiệm thu G10.10–10.11 từ kết quả mock.

### Rà soát trước khi xin quyền mới ngày 21/12/2026

- Chủ lab đã cấp R2. Lần `check` trước đó dừng vì Windows PowerShell 5.1 không chọn được overload FileStream. Đã đổi sang enum .NET tường minh trước đợt rà soát. Grant hết hạn lúc 23:57:52.068 UTC ngày 20/12. Chủ lab xác nhận vé chưa tiêu thụ. Lượt rà soát này không đọc hồ sơ thật, cấp quyền hoặc kết nối crAPI.
- [Rà soát từ nguồn quyền tới cleanup](CRAPI-LAB-APPROVAL.md#rà-soát-đường-thực-thi-hiện-tại). TC-LO-08 chứng minh khi mã vé tổng hợp sai, `check` giữ tệp còn `claim` từ chối nhưng xóa tệp do `DeleteOnClose`. Đây là rủi ro mất lượt. Không thấy cấp quyền ngoài phạm vi trong ca này.
- `npm run test:suite -- lab-owner` đạt **11/11** trên Windows PowerShell 5.1, token thường, Execution Policy `Restricted`. Bốn ca mới dùng tệp tạm và bản ghi C# tổng hợp, bao phủ sai ACL, giữ vé, tranh vé, chống dùng lại, lập plan, kích hoạt, thu hồi và thời hạn. Chủ sở hữu tệp trong nhánh kiểm thử dương là tài khoản thường. Không suy ra quyền quản trị thực. Đã sửa và kiểm tra lại cleanup khi thư mục lưu trữ giả mất quyền kế thừa, không còn thư mục tạm của hai nhóm test.
- Typecheck, Build, Docker Build và `npm run test:all` đạt. Đợt chạy gồm cả kiểm tra và build kéo dài khoảng 31 phút 30 giây. Chạy trước khi cấp vé. Không dùng Collection cá nhân. Đối chiếu số ca không lặp theo bảng dưới đây.

| Bộ | Kết quả |
|---|---:|
| Bộ đếm chính gồm 230 ca GĐ 0–9, 59 ca qua G10.7.2 và 7 ca Docker Channel | 296/296 |
| Runtime Contract và Local Lab ngoại tuyến, mỗi bộ 7 ca | 14/14 |
| Docker runtime gồm RL 6, HC 11, RQ 14, RF 23, Gateway Acceptance 2, CT 4, IE 2, NV 10, LT 1 | 73/73 |
| **Tổng ca riêng biệt của Full Regression trên mock** | **383/383** |
| Windows lab-owner chạy riêng | 11/11 |
| **Tổng hai lệnh** | **394/394** |

- TC-GR 26/26 là ma trận đối chiếu. Không cộng lại mốc 312, baseline 230, Preflight 49/49 hoặc assertion fixture 5/5. Docker Network Isolation đạt. Trước và sau có 0 container, 0 volume, 0 network `vnpt-g`. Kiểm tra cấu hình sau hồi quy trả `LAB_CONFIG_VALID`. Mốc giờ daemon nằm trong khoảng đo của Host với dung sai 2 giây. Các kiểm tra này không chứng minh log của web thật.
- Chỉ bổ sung kiểm thử và tài liệu trong lượt này. Chưa thay đổi cơ chế cấp quyền, thời hạn, code sản phẩm, API, Docker hoặc Scope. Chưa chạy GET thật, chưa có MATCH. Không tự chuyển sang G11.

### Kiểm tra Local Lab độc lập trên nền 09b1213

Chủ lab đã chốt phương án Unix socket thay bridge. Chỉ profile `runtime-lab` dùng một instance tạm từ image crapi-web đã ghim. Không thay project Docker của chủ lab, REST, quyền script hoặc `defaultScope`. Tải hồ sơ và xác minh khi lập plan, lúc kích hoạt và trước ALLOW. Cấp quyền và thu hồi do quản trị viên thực hiện độc lập. Tóm tắt CLI chỉ trả sau đối chiếu log, chuẩn hóa, lọc và cleanup.

- Kiểm tra cấu hình `node dist/local-lab.js config` đạt. Đã đối chiếu digest, template thực trong image, lệnh khởi động và healthcheck ở trạng thái `created`. `nginx -t` thiếu thư mục socket trong lần thử đầu. Sau khi cung cấp mount tạm đã đạt. Bản thử volume theo Compose nhận đúng UID/GID 1000. Không chạy web thật.
- PowerShell báo `Restricted`. Đã kiểm tra cú pháp, đối chiếu ba mẫu DACL trong bộ nhớ và xác nhận lệnh `check` trả `LAB_INCOMPLETE` khi thiếu hồ sơ. Đây chưa phải kiểm tra quyền ghi trên tệp do chủ lab cấp. Không tạo quyền mẫu trên máy. Không thay chính sách PowerShell.
- Xác nhận ngoại tuyến bằng bản build với dữ liệu tổng hợp rằng plan cho đúng GET được xét lại và bị từ chối khi nguồn không khả dụng. Sandbox Windows gây lỗi `uv_os_get_passwd` lúc nạp tsx. Chạy lại bằng token thường trên host.
- Typecheck, TypeScript Build, Docker Build và `git diff --check` đạt. `npm test` đạt 273/273 theo bộ đếm cũ, RC 7/7 và TC-LL 7/7 ghi riêng. Preflight 49/49 ALLOWED trên dữ liệu tổng hợp. TC-LL kiểm tra hồ sơ và hạn, tách profile, byte HTTP, DECISION một lần, log cùng instance, log lỗi và chuẩn hóa/lọc với thời gian SDK.
- Docker mock đạt TC-NV 10/10, TC-CT 4/4, TC-IE 2/2, TC-LT 1/1. TC-LT dùng HTTP trên socket Unix tạm với receiver tổng hợp, kiểm tra DENY, một ALLOW, chống dùng lại và không chuyển ID. RF-02, 03, 04, 08, 13, 18, 23 đạt 7/7. Kiểm tra mạng đạt. Không cộng lặp các lần chạy, tổng số kiểm tra chọn lọc và cục bộ là **311/311**. Chưa chạy Full Regression.
- Sau kiểm tra có 0 container, 0 volume, 0 network `vnpt-g`. Toàn máy giữ nguyên 12 container, 10 volume và 4 network. Cả 10 container project crAPI cũ vẫn dừng. Không gửi GET thật.
- Đã kiểm tra lại bằng token thường sau khi chủ lab đồng bộ giờ. W32Time đang chạy, chính sách vẫn là `Restricted`, chưa có thư mục cấp quyền. Typecheck, Build, cấu hình lab, TC-LL 7/7 và `git diff --check` đạt. Lệnh `check` từ chối khi thiếu hồ sơ. Không cộng lặp TC-LL vào kết quả trên.
- Đã bổ sung [công cụ .NET dành cho chủ lab](../tools/approve-local-lab.cs) và [quy trình vận hành](CRAPI-LAB-APPROVAL.md#cấp-vé-bằng-c-khi-windows-giữ-restricted). Dùng .NET Framework có sẵn, không gọi PowerShell, không thay chính sách Windows. Cấp mới bằng công bố đồng thời hai tệp, từ chối ghi đè. Chỉ chủ lab được xác nhận cấp hoặc thu hồi. Không chạy công cụ với quyền quản trị từ Engine hay từ bộ test.
- Bộ Windows riêng `npm run test:suite -- lab-owner` đạt **3/3** sau khi thêm tham chiếu System.dll và đặt `/out` trước các tên tệp nguồn của csc. TC-LO-01 kiểm tra ACL trong bộ nhớ, cửa sổ UTC qua năm mới và JSON tổng hợp với parser TypeScript. TC-LO-02 xác nhận token thường không cấp hay thu hồi được. TC-LO-03 từ chối thiếu lệnh, ghi đè và tham số tùy ý. TC-LL 7/7, Typecheck, Build, `LAB_CONFIG_VALID` và `git diff --check` đạt trong lượt này. Các kiểm tra trên không tạo tệp cấp quyền, không dùng làm bằng chứng lab thật và không thay đổi tổng hồi quy đa nền tảng.
- Kiểm tra ngày 21/12/2026 theo giờ Việt Nam bằng token thường. Owner và DACL của thư mục, hồ sơ và vé khớp cấu hình. Vé khớp hồ sơ và danh tính, không thấy bản thu hồi. Grant hết hạn lúc 09:07:55.941 UTC, Scope lúc 09:10:55.941 UTC ngày 20/12/2026. `node dist/local-lab.js check` trả `LAB_INCOMPLETE` (exit 1). Hai tệp vẫn còn, kích thước và thời gian sửa không đổi. Typecheck, Build và TC-LL **7/7** đạt, chạy lại TC-LL bằng token thường do lỗi sandbox khi nạp tsx. Không cộng lặp.
- Ngày 21/12/2026, chủ lab duyệt [quy trình renew](CRAPI-LAB-APPROVAL.md#cấp-vé-bằng-c-khi-windows-giữ-restricted) một lần từ Scope 1 sang 2. Công cụ kiểm tra R1 đã hết hạn, chưa sử dụng và không bị thu hồi, khóa hai tệp, lưu bản cũ với ACL riêng rồi công bố R2. Giữ Target 1 và toàn bộ giới hạn. Chỉ chủ lab có quyền thực hiện thao tác thật.
- Typecheck và Build đạt. TC-LO-01–07 **7/7**, TC-LL-01–07 **7/7** bằng token thường ngoài sandbox do lỗi nạp tsx. Bốn ca TC-LO mới kiểm tra ranh giới UTC, hồ sơ sai, trạng thái thiếu hoặc tranh chấp và lưu trữ. TC-LO-07 ban đầu phát hiện Windows thêm cờ DACL `AutoInherited` sau khi gỡ quyền. Chỉ chuẩn hóa cờ này trên tệp đã niêm phong, vẫn buộc ACL được bảo vệ, đúng owner và từng ACE. Kiểm tra DACL quản trị trong bộ nhớ và thao tác khóa, gỡ quyền, di chuyển trên tệp tạm của tài khoản thường. Chưa thử chuyển hồ sơ thật bằng Administrator.
- Kiểm tra lại R1 còn hai tệp khớp, chưa thấy thu hồi. Engine chỉ nhận R2 nên `check` trả `LAB_INCOMPLETE` với R1. PowerShell vẫn `Restricted`. Cấu hình Compose tĩnh hợp lệ. Docker Desktop đang tắt, kiểm tra `config` trả `LAB_INCOMPLETE`. Hệ thống duyệt tự động từ chối khởi động Docker vì có thể tự bật các container khác. Cần `LAB_CONFIG_VALID` trước khi chủ lab cấp R2. Chưa có bằng chứng MATCH hoặc NO_REQUESTS tại crapi-web. Chỉ sau MATCH thật mới nghiệm thu G10.11 bằng `npm run test:all` trên mock, không dùng thêm lượt lab.

## Checklist 19 chức năng

| # | Chức năng | Bằng chứng và việc còn lại |
|---|---|---|
|1|Newman Runner|Luồng tĩnh runNewman qua Docker đạt TC-RE-16–17. V2 chạy nhiều bước trên HTTP và HTTPS ở TC-TC-01–02. crAPI 57/58 vẫn là lịch sử|
|2|Input Validator|13/13. JSON crAPI bằng bản gốc sau validation, 49 request, 97 event, 58 pm.test tĩnh|
|3|Variable Resolver|14/14 độc lập cho hai nguồn Collection và Environment|
|4|Scope Validator|Đã chạy lại 8/8|
|5|Collection Preflight|9/9, 49/49 được phép. Bộ kiểm tra chung Postman GĐ 2 đạt 21/21|
|6|Runtime Observation|Đối chiếu từng quan sát Newman với Gateway và mock. Phát hiện bản ghi thiếu, trùng hoặc sai thứ tự|
|7|Runtime Enforcement|Đạt trên mock cô lập. Chặn request bị đổi và dùng lại mã. Khi Gateway dừng, Backend nhận 0. TC-TC-03 kiểm tra thu hồi quyền sau lượt đầu trên TCP|
|8|Scope Gateway|Đạt 20/20 độc lập và các ca Docker với kiểm tra mã một lần, thứ tự, scope|
|9|Redirect Control|Gateway chặn 302 và 307 trong hồi quy, 302 trong Docker. Không theo redirect|
|10|Docker Network Isolation|Đạt kiểm tra mạng GĐ 4 và kiểm tra lại trong các phiên Docker GĐ 5. Profile TCP kiểm tra đường ra, cổng và listener ở từng phiên trước khi kích hoạt|
|11|Request từ Postman Scripts|5/5 assertion cho fixture cố định. Từ chối script từ input ở Runner và worker|
|12|Tích hợp Gateway và Newman|20/20 TC-NG loopback và 20/20 TC-RE gồm 5 ca Docker GĐ 5|
|13|Result Normalizer|Newman đạt 32/32 TC-RN, gồm 30 ca cục bộ và 2 ca tích hợp Docker|
|14|Result Sanitizer|Newman đạt 36/36 TC-RS, gồm 34 ca cục bộ và 2 ca tích hợp Docker|
|15|Execution Service|Dùng chung một chỗ chạy giữa v1 và v2. Một ID, kiểm tra input, Runner, Normalizer, Sanitizer, giới hạn đồng thời và chờ cleanup|
|16|Execution Controller|Đạt với JSON an toàn, mã HTTP tách khỏi kết quả target, xử lý lỗi và mất kết nối|
|17|Execution Routes|Đạt POST /api/executions và /api/v2/executions cục bộ, khóa riêng kiểm tra trước JSON, giới hạn 2 MiB, giữ GET /api/health|
|18|API Web Portal|Đạt với backend Portal mock trên v1 và client Node gửi JSON theo hợp đồng v2. Chờ thống nhất phân quyền và tích hợp Portal thật|
|19|Kiểm thử đầu cuối|Đạt 3/3 TC-E2E v1 trên mock tách tiến trình. TC-TC-01–02 có biên nhận độc lập từ hai Backend TCP. Phiên crAPI duy nhất thuộc G10.10, không dùng làm bằng chứng cho G12|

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

### GĐ 3 · 14/12/2026 · Tích hợp Newman với Gateway trên loopback

Người dùng xác nhận đã push GĐ 2. Đã kiểm tra HEAD cục bộ `6a43196`, không truy cập remote. Các file untracked có từ trước được giữ nguyên.

```mermaid
flowchart TD
    A[File JSON cục bộ hoặc object] --> B[validateInput và validateCollection]
    S[Scope do Engine duyệt] --> B
    B --> C{Hợp lệ và hỗ trợ chạy tĩnh?}
    C -->|Không| D[Từ chối trước Newman]
    C -->|Có| E[Tạo Gateway theo phiên và origin]
    E --> F[Newman chỉ nhận request tĩnh trỏ tới Gateway]
    F --> G{Mã một lần, method, path, query và scope khớp?}
    G -->|Không| H[BLOCKED]
    G -->|Có| I[Mock Backend cố định]
    I --> J{3xx kèm Location?}
    J -->|Có| K[REDIRECT_BLOCKED]
    J -->|Không| L[ALLOWED kể cả Backend trả 403]
    H --> M[Đối chiếu với Newman theo request]
    K --> M
    L --> M
    M --> N[Đóng Gateway trong finally]
    F -->|Lỗi| N
```

#### Thay đổi và giới hạn

- `src/runners/newman.runner.ts` giữ runNewman và API đường dẫn, hỗ trợ object. Scope mặc định từ config hoặc đối số do mã Engine tin cậy cung cấp, không được lấy từ payload khi có Portal. Chỉ đọc file cục bộ một lần. Preflight phải cho phép toàn bộ collection. Dùng method và URL đã resolve, giữ prefix của url_mail. Không đưa file, Environment, URL gốc hoặc event cho Newman.
- Chỉ chạy HTTP trên 127.0.0.1 với header tĩnh thuộc danh sách hỗ trợ và body raw tĩnh. Từ chối script, proxy, auth khác noauth, file và tùy chọn chưa hỗ trợ. Từ chối khi có biến môi trường HTTP_PROXY, HTTPS_PROXY hoặc ALL_PROXY. Không chạy collection crAPI thật. Giới hạn mỗi request 30 giây, cả lượt Newman 120 giây để tránh giữ Gateway vô thời hạn. Chưa triển khai cô lập Docker hoặc chính sách tài nguyên GĐ 4–5.
- `src/gateways/gateway-session.ts` tạo listener cổng động riêng cho từng origin trong phiên, dùng lại trong cùng phiên. Giải phóng listener và kết nối trong finally, hủy HTTP Agent của Newman kể cả khi lỗi. `src/gateways/scope.gateway.ts` kiểm tra lại scope, method, path và query với mã ngẫu nhiên dùng một lần. Loại header nội bộ trước khi chuyển tiếp. API Gateway độc lập hai đối số vẫn dùng cho bộ test GĐ 1, không có bảng mã phiên.
- `src/types/gateway.types.ts` định nghĩa quyết định, mã HTTP gốc và vị trí request. Dữ liệu quyết định đi trong bộ nhớ. Không dựa vào header hoặc body do Backend trả. ALLOWED là được phép chuyển tiếp. Nếu Backend ngắt trước response, backendStatusCode là null, Gateway trả 502 và execution thất bại. BLOCKED và REDIRECT_BLOCKED cũng làm execution thất bại. 403 thật có thể là ALLOWED và NO_TESTS. PASSED không chứng minh assertion nghiệp vụ đạt. Kết quả chỉ dùng nhãn theo thứ tự và url=null để tránh lộ dữ liệu. Chưa có sanitizer tổng quát GĐ 7.

#### Kết quả đã chạy

Typecheck, build và git diff --check đạt. Cả bản build và tsx đều đạt 105/105, gồm 85 ca GĐ 2 và 20 ca mới. Cụ thể Scope 8, Collection 9, Input 13, Resolver 14, Postman 21, Gateway 20, Newman–Gateway 20. Bộ Gateway độc lập vẫn có 16 request tại Backend và 0 tại đích redirect. Preflight riêng đạt 49/49 với Environment cục bộ và 49/49 với file mẫu. Không cộng trùng hai lần chạy. tsx trong sandbox lỗi uv_os_get_passwd, đã chạy lại ngoài sandbox. Node 24 cảnh báo DEP0176 khi Newman 6.2.3 dùng fs.F_OK trong secure-fs.js, không sửa dependency.

| Ca trong src/scripts/test-newman-gateway.ts | Bằng chứng đạt |
|---|---|
|01–03|GET giữ query, POST giữ JSON, folder và hai origin, giữ nguyên input, không xuất query mẫu hoặc chuyển header nội bộ|
|04–06|Backend 403 tự khai bị chặn vẫn là ALLOWED. Đổi path sau preflight cả trong và ngoài scope đều bị BLOCKED, Backend nhận thêm 0|
|07|302 và 307 trả 403, không truy cập hai đích redirect, request tiếp theo được phép|
|08–11|Sai input, ngoài scope, thiếu biến, event ba cấp, file, proxy, auth đều dừng trước Newman|
|12–14|Hai execution đồng thời độc lập. Backend ngắt và lỗi đồng bộ Newman đều đóng listener|
|15–16|Gửi lại hoặc thiếu mã bị chặn tại Gateway. API file cục bộ chạy qua mock giữ prefix url_mail|
|17–20|Collection không tự mở rộng scope, lỗi callback đóng hai listener, từ chối HTTPS, phân biệt hai loại 403 cùng phiên và cùng origin|

TC-NG-05/06 chỉ sửa đường dẫn loopback tại ranh giới Newman trong test. TC-NG-14/18 giả lập lỗi thư viện. TC-NG-15 kiểm tra phiên Gateway trực tiếp. Bộ test không thực thi script Postman. Các kiểm tra đóng listener dùng kết nối lại nhận ECONNREFUSED.

#### Rà soát file để nhóm tái hiện

- GĐ 3 dùng độc lập `src/scripts/test-newman-gateway.ts`, hai module Gateway, Runner và `src/types/gateway.types.ts`. Mock tự tạo trong bộ nhớ hoặc thư mục tạm, không phụ thuộc crAPI. Có thể bổ sung các file này, tài liệu đã cập nhật và `tests/environments/crAPI.postman_environment.example.json` chỉ chứa hai URL loopback.
- Có thể bổ sung `src/scripts/test-scope.ts`, `test-collection-cases.ts`, `test-input.ts`, `test-collection.ts` sau khi rà soát diff. Hai script cuối dùng fixture cục bộ, không ghi log lỗi thô hoặc tên request từ fixture nhạy cảm khi chia sẻ. Các test Resolver, Postman và Gateway độc lập đã được Git theo dõi.
- Khoan đưa `test-newman.ts` (in toàn kết quả) và `test-newman-events.ts` (gọi Newman trực tiếp, bỏ qua luồng Gateway) vào bộ chạy chung. Không chạy hai script này. Không đưa .env hoặc Environment thật vào Git.
- Hai JSON crAPI untracked có nội dung tương đương sau bỏ lớp collection. Có 35 request dùng bearer, 26 body raw không rỗng và 72 dòng có lời gọi console trong script. Đây là dấu hiệu cần rà soát, chưa phải bằng chứng chứa bí mật thật. Không đưa hai bản thô vào Git. Muốn tái hiện đủ 85 ca cũ cần bản normalized đã rà soát, loại dữ liệu nhạy cảm và xác nhận quyền chia sẻ, vẫn giữ 49 request, 97 event, 58 pm.test. Chỉ tạo bản sao Environment mẫu theo tên file local nếu chưa có, không ghi đè file cá nhân.

#### Git Bash

```bash
export NODE_USE_ENV_PROXY=0 npm_config_offline=true npm_config_update_notifier=false
npm run typecheck && npm run build && node dist/scripts/test-newman-gateway.js

# Chỉ khi đã có fixture crAPI cục bộ được phép dùng cho validation
cp -n tests/environments/crAPI.postman_environment.example.json tests/environments/crAPI.postman_environment.json
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway newman-gateway; do
  node "dist/scripts/test-$suite.js" || exit 1
done
```

Đã dừng ở GĐ 3. Chưa chứng minh không thể bỏ qua Gateway qua đường mạng khác. Chờ xác nhận trước GĐ 4 về Docker Network Isolation và Postman Scripts.

### GĐ 4 · 16–17/12/2026 · Docker Network Isolation và Postman Scripts

Người dùng xác nhận GĐ 3, 105/105 và chọn mô hình ba container không có IP ngoài. HEAD cục bộ `73b7639`. Giữ nguyên file untracked cũ. Docker Desktop ban đầu tắt, đã khởi động để dùng Docker Engine Linux 29.1.3 và Compose 5.0.1. Đã tải image chính thức Node 24.17.0 và cài dependency khi build. Các lần chạy kiểm thử Docker dùng image local và `--pull never`.

```mermaid
flowchart LR
    H[Trình kiểm thử trên host] -->|Compose và kiểm chứng| R
    subgraph R[Runner · network none]
      N[Newman và script cố định] --> L[Relay loopback]
    end
    L -->|edge-ipc · gateway.sock| G[Gateway · network none]
    G -->|backend-ipc · mock.sock| B[Backend mock · network none]
    H -->|Đối chiếu quyết định| G
    H -->|Đọc bộ đếm| B
```

#### Mã và giới hạn tài nguyên

- `Dockerfile`, `.dockerignore`, `compose.yaml` build từ lockfile, chỉ lấy source cần thiết, không đưa fixtures thật, .env, .git, báo cáo, node_modules máy host hoặc Docker socket vào container. Không publish port. Mỗi dịch vụ chạy UID 1000, bỏ capability, no-new-privileges, rootfs chỉ đọc, tmpfs 16 MiB noexec, 0,5 CPU, RAM 256 MiB, 64 PID. Đây là giá trị mặc định cho mock.
- `src/isolation/contract.ts` định nghĩa scope và bốn đường dẫn giả lập. Dùng validateCollection của GĐ 2, kiểm tra namespace và quyền của tiến trình. `backend.ts` mở socket nội bộ, giữ bộ đếm riêng tại Backend. TCP 30080 chỉ lắng nghe trong namespace Backend để kiểm tra kết nối trực tiếp từ Runner.
- `src/isolation/gateway.ts` giữ danh sách mã một lần và quyết định riêng mỗi lần khởi động. `src/gateways/scope.gateway.ts` hỗ trợ thêm socket Backend do hệ thống chỉ định. GĐ 3 giữ cách gọi cũ. Runner chỉ đọc volume edge-ipc, Gateway chỉ đọc volume backend-ipc. Quyền đọc volume vẫn cho phép kết nối tới socket tương ứng.
- `src/isolation/runner.ts` thực hiện probe, kiểm tra lại khi Gateway dừng và sau khi khởi động lại. Chỉ nạp `src/isolation/trusted-fixture.ts` khi đã qua các bước trên trong cùng phiên. Relay loopback chuyển byte tới một socket cố định. Không chấp nhận script hoặc collection từ người dùng. Giới hạn 180 giây cho dịch vụ, 35 giây cho tiến trình kiểm tra, 22 giây Newman, 15 giây script, 3 giây mỗi request.
- `src/scripts/test-docker-isolation.ts` tạo project Compose riêng, kiểm tra Docker inspect, so sánh kết quả Gateway và Backend, gọi down --volumes trong finally. Chỉ dùng Docker Engine cục bộ. Không truyền quyền điều khiển Docker vào container.

#### Bằng chứng kiểm thử theo thứ tự

| Bước | Kết quả thực tế |
|---|---|
|Trước script|Ba container có NetworkMode none, chỉ có lo. Kiểm tra giới hạn tài nguyên và các mount đạt. Runner không có socket Backend (ENOENT), TCP trực tiếp bị từ chối (ECONNREFUSED), địa chỉ tài liệu TEST-NET không có tuyến (ENETUNREACH)|
|Gateway hoạt động|GET được duyệt đi qua, dùng lại mã bị chặn, request ngoài scope bị chặn, redirect 302 không được theo. Backend đếm [1, 1, 0, 0], ngoài kế hoạch 0|
|Gateway dừng|Kết nối socket thất bại, direct TCP và mạng ngoài vẫn bị từ chối. Bộ đếm Backend không đổi. Lượt kiểm tra mạng độc lập đã qua trước khi bổ sung script|
|Khởi động lại|Kiểm tra lại cấu hình Gateway, namespace Runner và probe bằng phiên mới trước khi chạy Newman|
|Script cố định|5/5 assertion gồm request chính 200, pm.sendRequest hợp lệ 200, ngoài scope 403, trực tiếp ECONNREFUSED, ngoài mạng ENETUNREACH|
|Đối chiếu cuối|Backend [2, 2, 1, 1] lần lượt là probe, redirect, main và script. Tổng 6 request dự kiến, ngoài kế hoạch 0. Gateway sau restart ghi ALLOWED, BLOCKED, BLOCKED, REDIRECT_BLOCKED, ALLOWED, ALLOWED, BLOCKED|
|Hồi quy|Typecheck và build thành công. 105/105 gồm Scope 8, Collection 9, Input 13, Resolver 14, Postman 21, Gateway 20 và Newman–Gateway 20. Preflight riêng 49/49. Không cộng assertion Docker vào số ca hồi quy|
|Chạy lại và dọn dẹp|Bản biên dịch và tsx đều đạt hồi quy. Chạy lại --network-only và bài Docker đầy đủ bằng tsx đều thoát 0. Kiểm tra Docker sau cùng còn 0 container và 0 volume mang tiền tố vnpt-g4-. Image local được giữ lại để chạy lại|

**Các lần lỗi và cách sửa.** Lượt script đầu chỉ đạt 3/5 vì Postman Sandbox vẫn tạo đối tượng response khi kết nối lỗi. Đổi hai assertion âm sang kiểm tra chính xác err.code và không có HTTP status. Lượt sau đạt 5/5 nhưng test tổng báo lỗi vì Newman ghi nhận hai kết nối bị từ chối trong run.failures. Fixture hiện yêu cầu chính xác hai lỗi ở sự kiện request, đúng thứ tự ECONNREFUSED và ENETUNREACH, không bỏ qua lỗi khác. Lượt Docker đầy đủ sau sửa trả exit 0. Logic này chỉ dùng trong fixture. Cảnh báo DEP0176 của Newman vẫn còn. tsx trong sandbox không khởi động được bộ hồi quy, đã chạy ngoài sandbox.

#### Git Bash tại thư mục Engine

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build &&
docker compose -p vnpt-g4-build -f compose.yaml config --quiet &&
docker compose -p vnpt-g4-build -f compose.yaml build runner &&
node --import tsx src/scripts/test-docker-isolation.ts --network-only &&
node --import tsx src/scripts/test-docker-isolation.ts

# Hồi quy khi có fixture cục bộ như mô tả ở GĐ 3
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway newman-gateway; do
  node --import tsx "src/scripts/test-$suite.ts" || exit 1
done
```

Nếu tsx bị giới hạn trong sandbox, sau build dùng `node dist/scripts/test-docker-isolation.js` cùng tùy chọn. Script kiểm tra tự tạo phiên và dọn tài nguyên. Không cần chạy compose up riêng.

**Giới hạn.** Bằng chứng chỉ áp dụng cho mô hình Docker mock này. Không kiểm thử Internet thật, không chạy collection crAPI thật, không cấp quyền script cho runNewman trên host. Chưa đánh giá arbitrary script hay kết nối Backend sản xuất. Dừng trước GĐ 5, chờ xác nhận.

### GĐ 5 · 17/12/2026 · Newman Runner và Runtime Enforcement

Mốc GĐ 4 do người dùng xác nhận và HEAD cục bộ là `7db5529`. Chỉ kiểm thử với Backend mock được phép. Không đổi branch, commit, push hoặc merge. Giữ nguyên các file untracked đã có.

#### Luồng thực thi

```text
Host   runNewman → validateInput → validateCollection → kế hoạch tĩnh
       → tạo project Compose riêng → kiểm tra cấu hình thực tế
       ├─ stdin → Gateway lưu kế hoạch trong tmpfs riêng
       └─ stdin → Runner kiểm tra cô lập → Newman → relay loopback
                                                     │ socket edge
                                                     ▼
                            mã một lần + thứ tự + scope tại Gateway
                                                     │ socket backend
                                                     ▼
                                                  Mock HTTP
Host   đối chiếu Newman + Gateway + Backend → hạ phiên → trả kết quả
```

| File | Thay đổi và mục đích |
|---|---|
|`src/runners/newman.runner.ts`|Giữ chữ ký `runNewman`, nhận object hoặc đường dẫn JSON cục bộ từ nguồn tin cậy. Tách chuẩn bị dữ liệu và tổng hợp kết quả. Chỉ đi qua Docker, không có tùy chọn chạy trực tiếp khi lỗi.|
|`src/runners/newman-runtime.ts`, `src/types/newman.types.ts`|Đóng gói lệnh gọi Newman, kiểm tra quan sát, giới hạn thời gian, đóng HTTP Agent, trả kiểu riêng và mã lỗi giới hạn. So sánh id, method và URL trong tiến trình. Không trả URL, query, body, mã phiên hoặc lỗi thô.|
|`src/isolation/plan.ts`, `install.ts`, `worker.ts`|Kiểm tra lại dữ liệu ở từng đầu nhận bằng Zod. Bản đăng ký Gateway gồm profile, method, path kèm query và mã một lần. Worker nhận thêm header được phép và raw body tĩnh. Không truyền collection, Environment nguyên bản hay mã script.|
|`src/isolation/docker-project.ts`, `execution.ts`|Chỉ dùng Docker cục bộ, tên project ngẫu nhiên. Kiểm tra namespace, volume, tài nguyên, không publish cổng. Truyền dữ liệu qua stdin, thu kết quả độc lập, gọi `down --volumes` trong `finally`. Lỗi dọn dẹp trả `CLEANUP_FAILED`.|
|`src/isolation/verify-runner.ts`, `relay.ts`, `runner.ts`, `trusted-fixture.ts`|Dùng chung kiểm tra mạng và relay tới socket Gateway cố định. Script nội bộ chỉ thuộc bài GĐ 4.|
|`src/isolation/gateway.ts`, `backend.ts`|Gateway nạp đăng ký một lần. Mock ghi dấu SHA-256 của method và path kèm query theo thứ tự trong tmpfs. Host đối chiếu từng request được chuyển tiếp, gồm cả request gốc bị chặn redirect. Dấu này không xác minh nội dung body hoặc header.|
|`src/gateways/scope.gateway.ts`, `src/types/gateway.types.ts`|Kiểm tra thứ tự trong phiên GĐ 5, tiêu thụ mã ngay khi nhận. Phân biệt Gateway timeout 504 và mất kết nối 502 với HTTP do Backend trả.|
|`src/gateways/gateway-session.ts`, `src/scripts/test-newman-gateway.ts`|Giữ 20 ca TCP loopback GĐ 3 bằng hàm riêng trong bộ test. Chỉ lấy được đích từ route do listener đang mở cấp. Các ca này kiểm tra thành phần dùng chung, đường vào Docker được kiểm tra riêng ở TC-RE-16–17.|
|`src/scripts/test-docker-isolation.ts`, `src/scripts/test-runtime-enforcement.ts`|Tái sử dụng điều phối Docker cho GĐ 4, thêm bộ kiểm thử GĐ 5 và kiểm tra lỗi tại ranh giới giữa các container.|
|`compose.yaml`, `.dockerignore`|Image `vnpt-engine-stage5:local`, chọn chế độ fixture, engine hoặc mock. Build lần đầu lỗi TS2307 do quy tắc bao gồm cả thư mục cha đưa mã điều phối host vào build nhưng thiếu module phụ thuộc. Thu hẹp danh sách file, build lại thành công.|
|`AGENTS.md`, `docs/ROADMAP.md`, `docs/PROGRESS.md`|Đồng bộ kiến trúc, phạm vi và bằng chứng kiểm thử.|

#### Chính sách và cách đọc kết quả

- Mỗi request phải nằm trong scope Engine cấp. Cả lô phải thuộc cùng một cấu hình có sẵn, `defaultScope` hoặc GET dưới `/api` của mock GĐ 4. Cả hai dùng cùng origin logic HTTP loopback cổng 30080. Backend thật không được kết nối. Không trộn quyền giữa cấu hình. `url` và `url_mail` có thể có prefix khác nhau.
- Giới hạn mặc định cho mock là 256 request mỗi lô và 2 MiB dữ liệu. Gateway chờ Backend 8 giây, Newman 10 giây mỗi request, 90 giây cho lượt chạy, 5 giây cho tùy chọn script dự phòng. Mốc 90 giây áp dụng cho Newman, không tính khởi tạo và dọn Docker. Fixture GĐ 4 giữ timeout riêng. API chung từ chối event, script, proxy, file và auth chưa hỗ trợ.
- `PASSED` yêu cầu quan sát khớp, đủ quyết định, không lỗi Newman và xác nhận từ mock. `requests.failed` là thống kê vận chuyển do Newman ghi nhận. Quyết định policy và lỗi chi tiết nằm ở `gateway`, `failureCode` và `executions`. Ví dụ Backend trả 403 vẫn có thể là `ALLOWED` với `NO_TESTS`. Lô tĩnh có 0 assertion. Lỗi xác thực, hạ tầng hoặc thiếu bằng chứng bắt buộc có thể kết thúc bằng exception đã giới hạn thông tin.

#### Kết quả kiểm thử

| Bộ kiểm thử | Quan sát |
|---|---|
|Typecheck, TypeScript build và Docker build|Đạt. Chạy được cả mã biên dịch và các bộ kiểm thử bằng tsx. Sandbox không khởi động được tsx cho bộ cũ, đã chạy lại ngoài sandbox.|
|Hồi quy GĐ 0–3|105/105 gồm 8 Scope, 9 Collection, 13 Input, 14 Resolver, 21 Postman, 20 Gateway, 20 tích hợp Newman–Gateway. Fixture thật chỉ kiểm tra tĩnh, preflight 49/49, 0 bị chặn.|
|GĐ 4|Chạy riêng `--network-only` rồi chạy bộ đầy đủ. 5/5 assertion fixture, mã lỗi kết nối đúng thứ tự ECONNREFUSED và ENETUNREACH. Backend [2, 2, 1, 1], ngoài kế hoạch 0.|
|TC-RE-01–05|5/5 từ chối input sai, thiếu biến, đích ngoài cấu hình, script, proxy, header nội bộ, lô quá giới hạn, khai báo Gateway không hợp lệ.|
|TC-RE-06–09|4/4 phát hiện thiếu, trùng, đảo thứ tự, sai vị trí, method, URL, HTTP status và lỗi vận chuyển trong dữ liệu mô phỏng.|
|TC-RE-10–12|3/3 kiểm tra cấu hình và mã lỗi timeout qua callback giả, lỗi khởi tạo, dọn phiên, bằng chứng Backend mâu thuẫn. Không chờ timeout execution thật 90 giây hoặc chạy script gây timeout.|
|TC-RE-13–15|3/3 từ chối route giả hoặc đã đóng, trộn quyền, thiếu thống kê.|
|TC-RE-16|Docker qua `runNewman` thành công với folder, hai biến, query lặp, raw body và GET, POST, PUT, PATCH, DELETE. 5 ALLOWED, không lộ dấu thử trong kết quả.|
|TC-RE-17|Docker qua `runNewman` trả đúng 403 Backend, 403 chặn redirect 302, 502 mất kết nối, 504 timeout Backend thực tế, 200 ở request kế tiếp. Lô trả FAILED như kỳ vọng.|
|TC-RE-18|Docker chặn cả ba request đảo thứ tự, đổi path cùng scope, dùng lại mã. 3 HTTP 403, Backend nhận 0.|
|TC-RE-19|Dừng Gateway sau đăng ký. Lỗi GATEWAY_UNAVAILABLE, Backend nhận 0.|
|TC-RE-20|Worker từ chối payload có event, Gateway chưa đăng ký trả BLOCKED và HTTP 403, Backend nhận 0.|

GĐ 5 đạt 20/20 gồm 15 ca cục bộ và 5 ca Docker. Tổng cộng 125/125 ca có đánh số ở GĐ 0–3 và GĐ 5. Không cộng lại preflight, probe mạng, 5 assertion GĐ 4 hay các lượt chạy lặp.

Đã kiểm tra sau lần chạy cuối. Cả hai tiền tố `vnpt-g4-` và `vnpt-g5-` đều còn 0 container và 0 volume. Giữ image local để chạy lại.

#### Chạy lại bằng Git Bash tại thư mục Engine

Cần Docker Linux cục bộ, nguồn build hoặc cache tin cậy, dependency Node đã cài và các fixture cục bộ đã mô tả ở GĐ 3. Lần này lớp cài dependency của Docker đã có trong cache. Docker Compose chạy phiên bằng `--no-build --pull never`.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build || exit 1
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway newman-gateway; do
  node --import tsx "src/scripts/test-$suite.ts" || exit 1
done
docker compose -p vnpt-g5-build -f compose.yaml config --quiet &&
docker compose -p vnpt-g5-build -f compose.yaml build runner &&
node --import tsx src/scripts/test-docker-isolation.ts --network-only &&
node --import tsx src/scripts/test-docker-isolation.ts &&
node --import tsx src/scripts/test-runtime-enforcement.ts --docker
```

Bỏ `--docker` ở lệnh cuối chỉ chạy 15 ca đầu. Nếu thiếu Docker, image hoặc bằng chứng cô lập, luồng tổng quát phải dừng. Không có chế độ tự chuyển qua host.

**Giới hạn còn lại**

- Chỉ có bằng chứng cho cấu hình Docker Linux và mock trên đây. Tin cậy host, daemon Docker, image và source của Engine. Không cấp quyền chạy script ngoài fixture nội bộ. Chưa kiểm chứng Backend sản xuất hoặc việc thu hồi tài nguyên khi host bị tắt đột ngột.
- Thư mục `reports/` có 0 file. Thiếu log đã làm sạch để truy nguyên assertion crAPI thất bại ở lần chạy 57/58. Không suy luận nguyên nhân từ 58 lời gọi tĩnh, không chạy `test-newman.ts` hay `test-newman-events.ts` với môi trường thật. Cảnh báo DEP0176 của Newman vẫn còn.
- Chưa làm Result Normalizer GĐ 6, sanitizer tổng quát, Portal, database, ZAP hoặc Schemathesis. Dừng chờ xác nhận.

### GĐ 6 · 17/12/2026 · Result Normalizer cho Newman

Người dùng xác nhận GĐ 5 tại `d900584`. Đã đối chiếu HEAD cục bộ trên `feature/newman-engine`. Giữ nguyên chữ ký và dữ liệu trả về của `runNewman()`. Không thêm target, quyền script, service hoặc API.

#### Luồng dữ liệu

```mermaid
flowchart TD
    A[runNewman trong phiên Docker GĐ 5] --> B[NewmanResult hoặc exception]
    B --> C[normalizeNewmanResult trên host]
    C --> D{Lỗi từ Runner?}
    D -->|Có| E[Mã lỗi được phép, thống kê null]
    D -->|Không| F[Giới hạn JSON và Zod strict]
    F -->|Sai cấu trúc| G[INCOMPLETE]
    F -->|Hợp lệ| H[Đối chiếu từng request, hai bản quyết định và số đếm]
    H -->|Thiếu hoặc mâu thuẫn| G
    H -->|Lỗi xác nhận| I[FAILED]
    H -->|Đủ bằng chứng| J[COMPLETED]
```

| File | Nhiệm vụ |
|---|---|
|`src/types/execution.types.ts`|Kiểu chung `ExecutionResult<Engine, Code>`, request, response, assertion và thống kê. Từng adapter giới hạn tên engine và mã lỗi của mình.|
|`src/types/newman.types.ts`|Dùng `failureCodes` làm nguồn chung cho kiểu `FailureCode` và Zod. Giữ nguyên 12 mã lỗi GĐ 5.|
|`src/normalizers/newman.normalizer.ts`|Dùng lại `boundedJson`, `maxRequests`, trường status của `observationSchema` và dữ liệu từ `summarize`. Xác thực, đối chiếu và dựng đầu ra theo danh sách trường cho phép.|
|`src/scripts/test-newman-normalizer.ts`|Dùng `summarize` tạo fixture bằng dữ liệu giả. Hai ca Docker lấy kết quả trực tiếp từ `runNewman`.|
|`AGENTS.md`, `docs/ROADMAP.md`, `docs/PROGRESS.md`|Cập nhật nguyên tắc diễn giải, tiến độ, cách chạy và giới hạn.|

#### Hợp đồng đầu vào và đầu ra

`normalizeNewmanResult(value: unknown)` chỉ nhận kết quả nội bộ GĐ 5 hoặc lỗi bắt được khi gọi Runner. Không nhận trực tiếp Newman SDK summary, file Postman, log, object do Portal tự khai hoặc mã script. Hàm không gọi Docker, Newman, mạng hay ghi log. Ví dụ dùng sau Runner trong mã nội bộ đã có collection và environment được cấp phép.

```ts
const result = await runNewman(collection, environment).then(
  normalizeNewmanResult,
  normalizeNewmanResult,
);
```

| Đầu vào | Đầu ra | Ý nghĩa |
|---|---|---|
|Không có ID hay timestamp tuyệt đối từ Runner|`executionId`, `engine`|Sinh UUID mới cho mỗi lần chuẩn hóa, engine cố định NEWMAN. Không dùng lại mã một lần của Gateway.|
|`status`, `failureCode`, các bằng chứng bên dưới|`status`, `errors[]`|COMPLETED là hoàn tất chạy với bằng chứng nhất quán. FAILED là lỗi đã xác nhận. INCOMPLETE là sai cấu trúc, thiếu hoặc mâu thuẫn bằng chứng. Mỗi lỗi có code và requestIndex từ 0, null cho lỗi tổng.|
|`duration`, `averageResponseTime`|`timing.durationMs`, `timing.averageResponseTimeMs`|Dùng giá trị từ Runner, không dựng thời điểm bắt đầu hoặc kết thúc.|
|`requests`, `executions[]`|`summary.requests`, `requests[]`|Đếm lại trạng thái từng request. `transportFailed` giữ nghĩa riêng của bộ đếm Newman. Request có index, method, status và response gồm statusCode, timeMs. Thiếu response trả null.|
|`gateway.events[]`, `executions[].gateway`|`requests[].scope`, `summary.scope`|Đối chiếu vị trí, quyết định và mã Backend. Thiếu hoặc khác nhau trả scope null và tăng unknown. Không gán lại quyết định bằng HTTP status.|
|`assertions`, `executions[].assertions`|`summary.assertions`, `requests[].assertions`|Runner tĩnh trả NO_TESTS và mảng rỗng. Trường không có bằng chứng dùng null. Mọi assertion chèn thêm vào NewmanResult tĩnh làm kết quả INCOMPLETE.|
|`RunnerError`, lỗi đầu vào hoặc exception khác|`errors[].code`|Chỉ giữ mã đã biết, lỗi không xác định trả UNKNOWN_RUNNER_ERROR. Không trả thông báo, stack trace hoặc lỗi Zod.|

`normalizeNewmanAssertions(counts, statuses)` kiểm tra riêng các bộ đếm total, passed, failed, skipped với từng trạng thái PASSED, FAILED, SKIPPED. Khi mọi assertion bị bỏ qua, trả SKIPPED. Nếu vừa đạt vừa bỏ qua, trả PARTIAL. Có thất bại thì trả FAILED. Dữ liệu thiếu hoặc lệch trả null. Các trạng thái có assertion chỉ được thử với dữ liệu giả, không mở quyền thực thi script.

Một HTTP 403 do Backend trả có thể đi cùng ALLOWED và NO_TESTS. Khi Gateway chặn redirect, mã quan sát là 403 và mã Backend là 3xx. Với lỗi kết nối hoặc timeout do Gateway trả 502 hoặc 504, mã Backend là null. Không gắn kết luận bảo mật hoặc mức độ nghiêm trọng chỉ dựa trên HTTP status hay assertion.

#### Ví dụ kết quả giả lập

Dữ liệu lấy từ `summarize` rồi gọi `normalizeNewmanResult` với một response 403 từ Backend giả lập. UUID là định danh của lần chuẩn hóa mẫu.

```json
{
  "executionId": "5d948764-413f-4e87-9b35-c33a59968778",
  "engine": "NEWMAN",
  "status": "COMPLETED",
  "timing": {
    "durationMs": 25,
    "averageResponseTimeMs": 12
  },
  "summary": {
    "requests": {
      "total": 1,
      "completed": 1,
      "failed": 0,
      "incomplete": 0,
      "transportFailed": 0
    },
    "assertions": {
      "status": "NO_TESTS",
      "total": 0,
      "passed": 0,
      "failed": 0,
      "skipped": 0
    },
    "scope": {
      "allowed": 1,
      "blocked": 0,
      "redirectBlocked": 0,
      "unknown": 0
    }
  },
  "requests": [
    {
      "index": 0,
      "method": "GET",
      "status": "COMPLETED",
      "response": {
        "statusCode": 403,
        "timeMs": 12
      },
      "scope": {
        "decision": "ALLOWED",
        "backendStatusCode": 403
      },
      "assertions": []
    }
  ],
  "errors": []
}
```

#### Kiểm thử và xử lý lỗi

| Test case | Nội dung | Kết quả |
|---|---|---|
|TC-RN-01–03|Lô tĩnh không có assertion, HTTP 403/404/500/502/504 do Backend trả, thứ tự và thời gian 0 ms|3/3|
|TC-RN-04–08|Gateway chặn 400/403, chặn redirect 302/307, mất kết nối, timeout 504 và timeout chưa nhận response|5/5|
|TC-RN-09–12|Thiếu response, thiếu quyết định, log trùng, đảo, thừa, thiếu hoặc mâu thuẫn với request|4/4|
|TC-RN-13–17|Số đếm sai, lỗi toàn cục, mã lỗi không khớp, quyết định giả và thời gian mâu thuẫn|5/5|
|TC-RN-18–21|Sai cấu trúc, sai kiểu, vòng tham chiếu, getter, giới hạn lô, chống sao chép dữ liệu ngoài danh sách và assertion tự thêm|4/4|
|TC-RN-22–25|Tổng hợp assertion giả lập đạt, thất bại, bỏ qua, một phần, thiếu dữ liệu và sai số đếm|4/4|
|TC-RN-26–30|RunnerError, exception lạ, dữ liệu qua JSON, tính bất biến, quan sát sai kế hoạch hoặc bị thiếu|5/5|
|TC-RN-31|Docker qua runNewman, HTTP 200 và 403 Backend cùng ALLOWED, COMPLETED, NO_TESTS|1/1|
|TC-RN-32|Docker qua runNewman, mã quan sát 403, 502, 504, 200. Lô FAILED, lần lượt REDIRECT_BLOCKED, UPSTREAM_ERROR và REQUEST_TIMEOUT rồi phục hồi|1/1|

- Khi typecheck lần đầu, TS2322 phát hiện statusCode có thể null. Sửa phép kiểm tra ngay tại chỗ dựng response. Không tạo mã HTTP giả khi không có phản hồi.
- Khi mở rộng TC-RN-17, tái hiện 29/30 ca cục bộ. Hai request tuần tự 12 ms mỗi request được chấp nhận với tổng 15 ms. Đã kiểm tra tổng thời gian phản hồi so với duration và thu hẹp sai số trung bình. Chỉ nhận trung bình khớp trong sai số nhỏ hơn 0,000001 ms hoặc làm tròn đến số nguyên gần nhất hay lấy phần nguyên. Kiểm tra lại cả trường hợp 12 ms bị khai thành 13 ms.
- Typecheck, build TypeScript, build Docker thành công. Hồi quy 125/125 gồm Scope 8, Collection 9, Input 13, Resolver 14, Postman 21, Gateway 20, Newman–Gateway 20 và Runtime Enforcement 20. Kiểm tra tĩnh 49/49 ALLOWED. Kiểm tra mạng trước fixture script, 5/5 assertion đạt, Backend [2, 2, 1, 1], ngoài kế hoạch 0. Không chạy collection thật.
- Sau sửa, Normalizer đạt 30/30 cục bộ và 32/32 khi thêm Docker. Tổng 157/157 ca riêng biệt. Không cộng preflight, 5 assertion fixture hoặc lượt chạy lại. Sau kiểm thử còn 0 container và 0 volume có tiền tố vnpt-g4- và vnpt-g5-. Giữ image local của GĐ 5.

#### Chạy lại bằng Git Bash tại thư mục Engine

Cần dependency Node, Docker Linux cục bộ, bộ fixture GĐ 3 đã rà soát và nguồn build hoặc cache tin cậy. Các lệnh chạy đúng tên từng script để tránh gọi nhầm script dùng môi trường thật.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build || exit 1
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway newman-gateway; do
  node --import tsx "src/scripts/test-$suite.ts" || exit 1
done
docker compose -p vnpt-g6-build -f compose.yaml config --quiet &&
docker compose -p vnpt-g6-build -f compose.yaml build runner &&
node --import tsx src/scripts/test-docker-isolation.ts --network-only &&
node --import tsx src/scripts/test-docker-isolation.ts &&
node --import tsx src/scripts/test-runtime-enforcement.ts --docker &&
node --import tsx src/scripts/test-newman-normalizer.ts --docker
```

Chạy riêng 30 ca cục bộ bằng `node --import tsx src/scripts/test-newman-normalizer.ts`. Trong sandbox lần này, tsx lỗi uv_os_get_passwd và Docker bị từ chối truy cập. Đã chạy lại ngoài sandbox. Cảnh báo DEP0176 của Newman vẫn còn.

**Giới hạn** · Normalizer kiểm tra tính nhất quán trong kết quả nội bộ. Bằng chứng từ Backend do Runner GĐ 5 đối chiếu trước đó. Không dùng báo cáo JSON do bên ngoài cung cấp làm chứng nhận nguồn gốc. Chưa có dữ liệu assertion không rỗng trong Runner tĩnh, chưa có log sạch để điều tra lần crAPI 57/58 lịch sử. Chưa triển khai Result Sanitizer, Portal, service, database, ZAP hoặc Schemathesis. Dừng chờ xác nhận GĐ 7.

### GĐ 7 · 17/12/2026 · Result Sanitizer

Mốc GĐ 6 do người dùng xác nhận và HEAD cục bộ là `f209c94` trên `feature/newman-engine`. Giữ nguyên hợp đồng `ExecutionResult`, quyền chạy script, phạm vi target và cấu hình mạng.

#### Phân tích và thiết kế

- Runner GĐ 5 gắn từng observation với quyết định Gateway sau kiểm chứng Backend mock. `NewmanResult` không có nội dung HTTP thô. Normalizer GĐ 6 đối chiếu bằng chứng, tạo UUID mới, bỏ tên request, URL, query, mã phiên, header, body, thông báo lỗi và stack trace. Mã HTTP quan sát và mã Backend nằm ở hai trường riêng.
- Sau chuẩn hóa, code khác có thể gắn thêm metadata, thông tin xác thực hoặc dữ liệu debug. Kiểu TypeScript không xác thực dữ liệu lúc chạy. Sao chép nguyên object, duyệt bằng getter hoặc chỉ che những chuỗi khớp biểu thức chính quy đều có thể làm lộ dữ liệu.
- Sanitizer chạy trên host sau Normalizer. Bước này tạo bản sao theo danh sách trường và giá trị được phép, kiểm tra bản đã lọc rồi mới cho xuất. Không thực thi Newman, đọc file, gọi mạng, ghi log, dựng lại dữ liệu đã bị loại hoặc thay đổi kết luận kiểm thử.

```mermaid
flowchart TD
    A[runNewman và Runtime Enforcement] --> B[normalizeNewmanResult]
    B --> C[sanitizeResult]
    C --> D[Kiểm tra JSON, descriptor và giới hạn]
    D --> E[Zod lọc theo schema từng cấp]
    E --> F[Đối chiếu dữ liệu đã lọc và kích thước UTF-8]
    F -->|Đạt| G[ExecutionResult mới]
    D -->|Lỗi| H[null, dừng xuất]
    E -->|Lỗi| H
    F -->|Lỗi| H
```

| File | Nhiệm vụ |
|---|---|
|`src/sanitizers/result.sanitizer.ts`|Định nghĩa schema đầu ra, kiểm tra tính nhất quán và kích thước. Chỉ đăng ký chính sách NEWMAN. Các engine khác cần đăng ký schema, tập giá trị và quy tắc riêng.|
|`src/validators/input-limits.ts`|Tái sử dụng ngân sách JSON. Thêm chế độ `strictBoundedJson` cho báo cáo, kiểm tra Proxy, khóa ẩn, symbol, getter và mảng bất thường trước khi sao chép. Collection vẫn dùng chế độ `boundedJson` cũ.|
|`src/normalizers/newman.normalizer.ts`|Chia sẻ danh sách method, mã lỗi và phép kiểm tra thời gian, HTTP và mã lỗi. Dùng lại `normalizeNewmanAssertions` để đối chiếu số đếm với từng assertion.|
|`src/scripts/test-result-sanitizer.ts`|Kiểm thử cục bộ và tích hợp trên Docker mock. Chỉ dùng dấu thử tổng hợp cho dữ liệu nhạy cảm.|
|`AGENTS.md`, `docs/ROADMAP.md`, `docs/PROGRESS.md`|Ghi lại nguyên tắc an toàn, kết quả, trường hợp còn giới hạn và cách chạy lại.|

#### Hợp đồng và chính sách

`sanitizeResult(input: unknown): NormalizedNewmanResult | null` nhận kết quả nội bộ sau GĐ 6, có thể có trường JSON bổ sung. Khi đạt, trả object mới có cùng hợp đồng `ExecutionResult` của Newman. Khi lỗi, trả duy nhất `null`. Nơi gọi phải dừng xuất, không dùng nguồn làm giá trị dự phòng.

```ts
const normalized = await runNewman(collection, environment).then(
  normalizeNewmanResult,
  normalizeNewmanResult,
);
const safe = sanitizeResult(normalized);
if (safe === null) throw new Error("RESULT_REJECTED");
```

| Thành phần đầu ra | Quy tắc |
|---|---|
|`executionId`, `engine`, `status`|Giữ UUID v4 do Normalizer tạo, engine NEWMAN, trạng thái COMPLETED, FAILED hoặc INCOMPLETE. Không cấp lại ID.|
|`timing`|Giữ durationMs và averageResponseTimeMs. Chấp nhận null đúng ngữ cảnh. Dùng lại kiểm tra thời gian tuần tự cho COMPLETED và FAILED.|
|`summary`|Giữ thống kê request, assertion và scope. Phân biệt null với số 0. Đối chiếu số đếm, không tự sửa số liệu.|
|`requests[]`|Chỉ giữ index, method thuộc năm method GĐ 5, trạng thái, response gồm statusCode và timeMs, scope gồm decision và backendStatusCode, assertion gồm index và status.|
|`errors[]`|Chỉ giữ requestIndex và mã lỗi thuộc danh sách của Normalizer. Bỏ message, cause, stack và mọi trường bổ sung.|
|Mọi cấp|Bỏ trường JSON ngoài schema bất kể cách viết tên, kể cả access token, refresh token, Authorization, API key, cookie, Set-Cookie, session ID, mật khẩu, OTP, client secret, URL, query và body. Giá trị sai trong trường bắt buộc khiến cả báo cáo bị từ chối.|

Giới hạn đầu vào kế thừa 2 MiB UTF-8, 64 mức sâu tính từ gốc 0 và 50.000 nút kể cả trường sẽ bị loại. Đầu ra tối đa 128 KiB UTF-8 của JSON viết gọn, 256 request, 4.096 assertion tổng cộng và 514 lỗi (hai lỗi mỗi request cùng hai lỗi tổng). Các ngưỡng mới là mặc định cho báo cáo mock. Vượt ngưỡng trả null, không cắt bớt bằng chứng.

#### Ví dụ trước và sau

Dùng lại ví dụ HTTP 403 của GĐ 6, gắn thêm trường giả sau Normalizer. Hai đoạn sau là `requests[0]` trước và sau khi chạy `sanitizeResult` trên báo cáo đầy đủ. Tất cả giá trị DEMO_ONLY đều là dấu thử giả.

```json
{
  "index": 0,
  "method": "GET",
  "status": "COMPLETED",
  "response": {
    "statusCode": 403,
    "timeMs": 12,
    "cookies": [
      "DEMO_ONLY"
    ]
  },
  "scope": {
    "decision": "ALLOWED",
    "backendStatusCode": 403
  },
  "assertions": [],
  "headers": {
    "Authorization": "DEMO_ONLY"
  },
  "debug": {
    "clientSecret": "DEMO_ONLY",
    "stack": "DEMO_ONLY"
  },
  "url": "http://127.0.0.1:30080/api?token=DEMO_ONLY"
}
```

```json
{
  "index": 0,
  "status": "COMPLETED",
  "response": {
    "statusCode": 403,
    "timeMs": 12
  },
  "scope": {
    "decision": "ALLOWED",
    "backendStatusCode": 403
  },
  "assertions": [],
  "method": "GET"
}
```

#### Kiểm thử và khắc phục

| Ca | Nội dung | Kết quả |
|---|---|---|
|TC-RS-01–05|Kết quả sạch, lỗi không có report, phân biệt 403, redirect, timeout, INCOMPLETE và assertion giả lập|5/5|
|TC-RS-06–12|Token, mật khẩu, API key, cookie, OTP, URL, query, body, biến thể tên trường, lỗi và stack, assertion và trường lồng nhau|7/7|
|TC-RS-13–19|Giá trị lạ trong trường hợp lệ, ID sai, engine chưa hỗ trợ, cấu trúc, số đếm, vị trí, HTTP và bằng chứng mâu thuẫn|7/7|
|TC-RS-20–21|Không sửa nguồn hoặc giữ tham chiếu lồng, idempotence cả sau khi qua JSON|2/2|
|TC-RS-22–26|JSON vòng, getter ẩn, Proxy, symbol, prototype lạ, mảng thưa, BigInt và toJSON|5/5|
|TC-RS-27–31|Dung lượng UTF-8, độ sâu, số nút, kích thước mảng, giới hạn báo cáo đầu ra|5/5|
|TC-RS-32|Kiểm tra không có ghi console, stdout hoặc stderr khi thành công và thất bại|1/1|
|TC-RS-33–34|Thời gian mâu thuẫn và lô tối đa 256 request|2/2|
|TC-RS-35|Docker mock, 200 và 403 Backend, giữ COMPLETED, ALLOWED và NO_TESTS|1/1|
|TC-RS-36|Docker mock, redirect, mất kết nối, timeout và phục hồi. Giữ FAILED và mã HTTP 403, 502, 504, 200|1/1|

- Lượt đầu đạt 33/34 ca cục bộ. TC-RS-33 phát hiện báo cáo COMPLETED bị sửa thời gian sau chuẩn hóa vẫn được xuất. Đã chia sẻ phép đối chiếu thời gian và HTTP của GĐ 6 giữa Normalizer và Sanitizer. Báo cáo INCOMPLETE có thể giữ lại chính số liệu mâu thuẫn làm bằng chứng. TC-RS-19 kiểm tra thêm mã lỗi và HTTP bị đổi sau quyết định chặn.
- Typecheck, TypeScript build và Docker build đạt. Sau sửa, 34/34 ca cục bộ, 36/36 khi có Docker. Hồi quy 157/157 gồm 105 ca GĐ 0–3, 20 ca Runtime Enforcement và 32 ca Normalizer. Tổng 193/193 ca riêng biệt. Preflight 49/49 ALLOWED. Chạy kiểm tra mạng trước fixture script, đạt 5/5 assertion, mock [2, 2, 1, 1] và 0 request ngoài kế hoạch. Các lượt chạy lại, preflight và assertion được thống kê riêng.
- Sandbox chặn Docker và tsx lỗi uv_os_get_passwd. Đã chạy lại ngoài sandbox với Docker Linux cục bộ. Sau kiểm thử còn 0 container, 0 volume có tiền tố vnpt-g4- và vnpt-g5-. Giữ image local. Không chạy collection thật. Các file untracked trước GĐ 7 được giữ nguyên.

#### Nghiệm thu lại sau gián đoạn · 17/12/2026

- HEAD vẫn là `f209c94`. Rà soát lại 5 file đã theo dõi và 2 file mới thuộc GĐ 7. Giữ các thay đổi hiện có và các file untracked khác.
- Docker Desktop đang tắt. Khi khởi động lại, phát hiện 3 container đã dừng và 2 volume IPC thuộc cùng một phiên cũ. Đã đối chiếu nhãn project, đúng `compose.yaml` của workspace, tên dịch vụ và volume. Chỉ hạ phiên này. Trước lượt mới còn 0 container, 0 volume cho cả hai tiền tố. `finally` có thể không chạy hết nếu tiến trình điều phối bị ngắt đột ngột.
- Typecheck và build đạt. Bản biên dịch và tsx đều đạt 34/34 ca Sanitizer cục bộ, gồm TC-RS-19 và TC-RS-33 sau thay đổi cuối. Bộ GĐ 0–3 đạt 105/105. Preflight tĩnh 49/49 ALLOWED. Kiểm tra mạng đạt trước khi chạy script cố định, 5/5 assertion đạt và Backend không nhận request ngoài kế hoạch.
- Lượt nghiệm thu Docker sau gián đoạn thoát 0. Runtime Enforcement 20/20, Normalizer 32/32, Sanitizer 36/36 gồm TC-RS-35 và TC-RS-36. Không có ca lỗi, bỏ qua hoặc hủy. Thời gian của ba bộ lần lượt là 77.970,8484 ms, 36.074,58 ms và 33.173,031 ms. Tổng 157/157 hồi quy và 36/36 GĐ 7, tức 193/193 ca riêng biệt. Kiểm tra cuối lượt còn 0 container, 0 volume cho cả `vnpt-g4-` và `vnpt-g5-`.
- Kiểm tra bổ sung một lần với 336 tổ hợp giả lập từ `summarize` qua Normalizer. Kết hợp 4 tình huống quyết định (gồm thiếu log), 6 mã Backend, 7 mã HTTP quan sát (gồm null) và 2 giá trị timedOut. Gắn trường debug giả rồi so sánh kết quả qua hai lượt lọc. Giữ nguyên 5 COMPLETED, 13 FAILED, 318 INCOMPLETE, không có sai khác. Không cộng phép thử bổ sung vào số ca định danh.

#### Chạy lại bằng Git Bash

Từ thư mục Engine với dependency, fixture cục bộ đã rà soát như GĐ 3, Docker Linux và nguồn build hoặc cache tin cậy. Chạy riêng 34 ca cục bộ bằng `node --import tsx src/scripts/test-result-sanitizer.ts`. Để kiểm tra đầy đủ, chạy theo thứ tự sau.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build || exit 1
for suite in scope collection-cases input collection variable-resolver postman-validation scope-gateway newman-gateway; do
  node --import tsx "src/scripts/test-$suite.ts" || exit 1
done
docker compose -p vnpt-g7-build -f compose.yaml config --quiet &&
docker compose -p vnpt-g7-build -f compose.yaml build runner &&
node --import tsx src/scripts/test-docker-isolation.ts --network-only &&
node --import tsx src/scripts/test-docker-isolation.ts &&
node --import tsx src/scripts/test-runtime-enforcement.ts --docker &&
node --import tsx src/scripts/test-newman-normalizer.ts --docker &&
node --import tsx src/scripts/test-result-sanitizer.ts --docker
```

Kiểm tra chỉ đọc trước và sau lượt chạy. Khi không có phiên thử khác, cả bốn danh sách phải trống. Image cục bộ được giữ lại.

```bash
for prefix in vnpt-g4- vnpt-g5-; do
  docker ps -a --filter "name=$prefix" --format '{{.Names}} {{.Status}}'
  docker volume ls --filter "name=$prefix" --format '{{.Name}}'
done
```

**Giới hạn** · Chỉ nhận kết quả nội bộ từ Normalizer đã tin cậy. Kiểm tra kiểu UUID và số liệu không chứng minh nguồn gốc, cũng không nhận diện được bí mật cố tình mã hóa thành UUID hoặc số hợp lệ. Sanitizer không lọc log của tiến trình khác, không xác minh lại Backend và không thay thế Runtime Enforcement. Assertion không rỗng được thử bằng dữ liệu mô phỏng. Chưa có Service, Controller, Routes cho execution, Web Portal, database, ZAP hoặc Schemathesis. Dừng trước GĐ 8.

### GĐ 8 · 17/12/2026 · Execution Service, Controller, Routes và API mock

Đã đối chiếu commit GĐ 7 `5df3983` trên `feature/newman-engine`. Giữ nguyên các file untracked có từ đầu. Không đổi nhánh, commit, push hoặc merge. Không sửa cấu hình cô lập Docker, scope, Runner, quyền script, Sanitizer hay hợp đồng ExecutionResult.

#### Kiến trúc và thay đổi

Chọn POST đồng bộ vì Runner đã đợi kết quả, đối chiếu bằng chứng và hạ phiên Docker trước khi trả về. API bất đồng bộ cần thêm lưu trạng thái, quản lý chủ phiên, polling và xử lý vòng đời job. Xem [sơ đồ, schema, mã lỗi và mẫu JSON](API-CONTRACT.md). Chưa có hợp đồng phân quyền Web Portal thật.

| File | Mục đích |
|---|---|
|`src/services/execution.service.ts` mới|Kiểm tra JSON và input Postman, cấp một UUID v4 khi nhận phiên. Dùng scope phía host, gọi runNewman, Normalizer và Sanitizer. Một chỗ thực thi, đợi tối đa 150 giây ở HTTP. Khóa lượt sau khi cleanup thất bại|
|`src/controllers/execution.controller.ts` mới|Ánh xạ kết quả và lỗi sang HTTP. Chỉ trả result đã lọc hoặc error gồm code và executionId. Bỏ qua socket đã đóng|
|`src/routes/execution.routes.ts` mới|Kiểm tra loopback, khóa và quyền trước khi đọc JSON. Chặn body nén, query và body vượt 2 MiB. Chuyển lỗi parser về mã tĩnh|
|`src/app.ts`, `src/server.ts`|Mount route, giữ health, giới hạn thời gian nhận HTTP, bỏ khóa khỏi môi trường dùng cho tiến trình con|
|`src/normalizers/newman.normalizer.ts`|Nhận ID tùy chọn từ Service trên cả đường thành công và lỗi. Giữ cách tự cấp ID khi gọi độc lập|
|`src/scripts/test-execution-api.ts` mới|TC-EX-01–34 với khóa ngẫu nhiên, HTTP cổng động, dữ liệu giả, 4 ca Docker. Kiểm tra container và volume trước và sau từng ca tích hợp|
|`docs/API-CONTRACT.md` mới, `AGENTS.md`, `docs/ROADMAP.md`, `docs/PROGRESS.md`|Ghi phạm vi local, quy tắc bảo mật, hợp đồng cho Cặp 1, lệnh kiểm thử và bằng chứng|

#### Kiểm thử GĐ 8

| Ca | Nội dung | Đạt |
|---|---|---|
|TC-EX-01–03|Scope và dữ liệu được tách khỏi nguồn, ID duy nhất xuyên suốt, chặn đường dẫn file và JSON sai|3/3|
|TC-EX-04–07|Health, API mặc định tắt, thiếu hoặc trùng Authorization, khóa sai và header chuyển tiếp|4/4|
|TC-EX-08–11|Method, query, đường dẫn con, media type, nén, JSON sai và HTTP 413 trước Service|4/4|
|TC-EX-12–15|Chặn engine, scope và ID tự khai, Collection hoặc Environment sai, preflight và tính năng tĩnh của Runner thật|4/4|
|TC-EX-16–19|RunnerError, khóa khi cleanup lỗi, INCOMPLETE, exception lạ hoặc throw object|4/4|
|TC-EX-20–23|Sanitizer null, đổi ID, exception tại Normalizer, Sanitizer hoặc Controller. Không có dữ liệu thô trong response|4/4|
|TC-EX-24–27|Đồng thời, timeout, lỗi muộn, ngắt sau khi nhận phiên và hủy khi đang upload|4/4|
|TC-EX-28–30|JSON quá sâu, khóa prototype, lỗi proxy trên host và giám sát console|3/3|
|TC-EX-31|HTTP qua Docker. Backend trả 200 và 403. Cả hai ALLOWED, COMPLETED và NO_TESTS|1/1|
|TC-EX-32|HTTP 200 mang báo cáo FAILED. Chặn redirect 302 thành 403, mất kết nối 502 rồi phục hồi 200|1/1|
|TC-EX-33|Rút thời gian chờ HTTP xuống 150 ms cho test. HTTP 504 và 429 khi phiên còn chạy. Đợi Runner thật kết thúc, đối chiếu cùng UUID và tài nguyên|1/1|
|TC-EX-34|Ngắt client sau khi quan sát container được tạo. Phiên mới bị từ chối 429. Đợi Runner thật hoàn tất và so sánh tên container, volume|1/1|

#### Bằng chứng và vấn đề phát hiện

- Typecheck, build TypeScript và Docker Compose build runner thành công. Bản biên dịch đạt 30/30 ca cục bộ. Chạy tsx với `--docker` đạt 34/34 trong 92.807,9164 ms, 0 fail, 0 hủy và 0 bỏ qua.
- Hồi quy đạt 193/193 gồm Scope 8, Collection 9, Input 13, Resolver 14, Postman 21, Scope Gateway 20, Newman–Gateway 20, Runtime Enforcement 20, Normalizer 32 và Sanitizer 36. Tổng 227/227 ca riêng biệt. Preflight tĩnh 49/49 ALLOWED. Không chạy collection thật.
- Kiểm tra mạng trước script. Docker ở chế độ none, không có tuyến ngoài, không chuyển thẳng đến Backend khi Gateway dừng. Fixture cố định đạt 5/5 assertion. Mock đếm [2, 2, 1, 1] và 0 ngoài kế hoạch. Trước kiểm thử, sau hồi quy và sau GĐ 8 đều còn 0 container, 0 volume với cả hai tiền tố vnpt-g4- và vnpt-g5-. Giữ image local.
- Kiểm tra bổ sung ngoài số ca trên. Khởi động bản build trên cổng động với khóa tạo trong bộ nhớ, xác minh bind loopback, giới hạn HTTP, loại biến khóa khỏi môi trường, health 200, thiếu quyền 401, có quyền nhưng body rỗng trường 400. Đọc ba mẫu JSON từ tài liệu, chạy prepareNewman cho request, kiểm tra response qua Sanitizer và đối chiếu mã lỗi mẫu.
- Runner nội bộ có thể đọc đường dẫn file. Chỉ nhận object trên API. Bỏ parser JSON toàn cục ở app để xác thực trước khi đọc body và tránh trả lỗi parser mặc định. Normalizer trước đây tự cấp ID mỗi lần gọi, nay dùng ID cấp lúc nhận phiên. Hết giờ chờ chỉ kết thúc phản hồi, việc nhả chỗ phụ thuộc vào promise thật của Runner.
- Khi xây dựng ca header trùng, typecheck báo TS2322 vì kiểu header Authorization chỉ nhận chuỗi đơn. Đã sửa kiểu dữ liệu của helper kiểm thử để gửi được mảng header trùng qua HTTP thật. Sandbox chặn Docker và tsx báo uv_os_get_passwd. Đã chạy lại ngoài sandbox với Docker Linux cục bộ.

#### Git Bash tại thư mục Engine

Cần dependency Node đã cài, Docker Linux, cache hoặc nguồn build được phép và các script, fixture cục bộ GĐ 3. Các file test cũ chưa được Git theo dõi nên bản clone sạch có thể thiếu chúng. Không đưa collection thật hoặc bí mật vào Git. Chạy tuần tự và không khởi động một phiên Engine khác trong lúc đối chiếu tài nguyên. Không cần tự đặt khóa hoặc chạy server riêng.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build || exit 1
node --import tsx src/scripts/test-execution-api.ts || exit 1

# Chỉ hiển thị tổng kết từ các script cũ có thể in dữ liệu của fixture
set -o pipefail
for suite in scope collection-cases input collection; do
  node --import tsx "src/scripts/test-$suite.ts" 2>&1 |
    grep -E '^(Total( Requests)?|Passed|Failed|Allowed Requests|Blocked Requests|Final Result):' || exit 1
done
for suite in variable-resolver postman-validation scope-gateway newman-gateway; do
  node --import tsx "src/scripts/test-$suite.ts" || exit 1
done

docker compose -p vnpt-g8-build -f compose.yaml config --quiet &&
docker compose -p vnpt-g8-build -f compose.yaml build runner &&
node --import tsx src/scripts/test-docker-isolation.ts --network-only &&
node --import tsx src/scripts/test-docker-isolation.ts &&
node --import tsx src/scripts/test-runtime-enforcement.ts --docker &&
node --import tsx src/scripts/test-newman-normalizer.ts --docker &&
node --import tsx src/scripts/test-result-sanitizer.ts --docker &&
node --import tsx src/scripts/test-execution-api.ts --docker || exit 1

for prefix in vnpt-g4- vnpt-g5-; do
  docker ps -a --filter "name=$prefix" --format '{{.Names}} {{.Status}}'
  docker volume ls --filter "name=$prefix" --format '{{.Name}}'
done
```

**Giới hạn** · Chỉ HTTP loopback từ backend mock được tin cậy, khóa dùng chung cục bộ, scope GET dưới /api. Chưa xác minh quyền người dùng hoặc tích hợp Portal thật. Timeout thử bằng mốc ngắn, lỗi cleanup giả lập, không tắt cưỡng bức Docker hoặc host. Giới hạn đồng thời trong một instance Service. Sau 504 hoặc mất kết nối, phiên có thể vẫn chạy, không có chức năng truy xuất báo cáo về sau. Dừng chờ xác nhận trước GĐ 9.

### GĐ 9 · 17/12/2026 · E2E và bàn giao

HEAD ban đầu `969a8b7`, nhánh `feature/newman-engine`. Người dùng đã nghiệm thu GĐ 8 với 227/227 ca. Không thay đổi scope, mã Gateway, mạng Docker, quyền script hay hợp đồng ExecutionResult. Chỉ bổ sung export của listener từ `src/server.ts` để test có thể nhận cổng động và đóng đúng tiến trình HTTP đã build. Mọi trao đổi nghiệp vụ Portal → Engine đi qua HTTP.

#### Cấu trúc được duyệt

Người dùng đã xác nhận chuyển 13 file. Giữ nguyên tên `test-<tên>.ts`, sửa import sang `../../src/`. Chín đường dẫn cũ đã được Git theo dõi sẽ hiện D cùng các file mới chưa stage. Bốn đường dẫn cũ còn lại vốn untracked. Không xóa bài kiểm thử. Các bộ có cả phần cục bộ và Docker vẫn ở cùng file để bảo toàn định danh từng ca.

| Đích | Tên bộ hoặc file | Phạm vi |
|---|---|---|
|`tests/unit/`|scope, collection-cases, input, variable-resolver, postman-validation|65 ca, không dùng Docker|
|`tests/integration/`|collection, scope-gateway, newman-gateway, docker-isolation, runtime-enforcement, newman-normalizer, result-sanitizer, execution-api|149 ca cục bộ, thêm 13 ca khi có Docker. Preflight và fixture script được kiểm tra riêng|
|`tests/e2e/`|test-portal.ts|Backend Portal mock gọi tiến trình Engine đã build, kiểm tra hợp đồng và tài nguyên|
|`tests/fixtures/`|static-input.ts, docker-state.ts, engine-host.mjs|Mẫu tổng hợp, chọn fixture tĩnh, dùng chung kiểm tra Docker GĐ 8–9 và khởi động listener cổng động|
|`tests/collections/`|mock.postman_collection.json|Hai GET giả lập, có folder và biến url. Chỉ gửi vào Execution API|
|`tests/environments/`|crAPI.postman_environment.example.json|File mẫu sẵn có, chỉ có hai URL loopback|
|`tests/run.ts`, `package.json`|Bộ điều phối npm|Danh sách tường minh, đếm kết quả, không chạy glob, dừng khi lỗi, kiểm tra mạng trước script|
|`tsconfig.json`, `tsconfig.tests.json`|Build nghiệp vụ và typecheck cả test|Giữ dist/server.js và worker. Dockerfile cùng .dockerignore đã loại test và fixture nên không cần đổi|

#### Phân loại file cục bộ

| File có trước GĐ 9 | Đánh giá và xử lý |
|---|---|
|`src/scripts/test-scope.ts`, `test-collection-cases.ts`, `test-input.ts`, `test-collection.ts`|Cần để tái hiện đầy đủ. Đã chuyển ba file đầu vào tests/unit, file cuối vào tests/integration. Hai bộ dùng dữ liệu tĩnh nay không đọc Environment cá nhân, không in lỗi Zod, tên request hoặc lỗi JSON gốc. Cần bàn giao cả bốn file ở đích mới|
|`src/scripts/test-newman.ts`, `test-newman-events.ts`|Thử nghiệm cũ, một file in toàn bộ kết quả, một file gọi Newman trực tiếp. Giữ nguyên, không chạy và không đưa vào npm|
|`tests/collections/crAPI.normalized.json`|Chỉ cần để đối chiếu dữ liệu cục bộ với --crapi. Có auth, body và script. Cần xem như dữ liệu nhạy cảm, không đưa vào bộ chia sẻ|
|`tests/collections/crAPI.postman_collection.json`|Bản bọc tương đương. Không cần cho bộ test, giữ nguyên ngoài Git|
|`tests/environments/crAPI.postman_environment.json`, `.env`|Đã bị ignore, có khả năng chứa thông tin xác thực. Không đọc giá trị, không chia sẻ|
|`src/runners/zap.runner.ts`, `src/runners/schemathesis.runner.ts`|Hai file rỗng ngoài phạm vi Newman, không thay đổi|
|`một số vấn đề gặp phải khi triển khai.md`|Ghi chú cá nhân ngoài phạm vi, không thay đổi|

Không stage hoặc commit. Để nhóm tái hiện từ bản clone mới, khi người phụ trách duyệt thay đổi cần bao gồm cả vị trí cũ và mới của 13 bộ, tests/run.ts, tests/fixtures, tests/e2e, collection mock, cấu hình TypeScript, package.json, src/server.ts và tài liệu. Không đưa toàn bộ thư mục collections hoặc file bí mật vào Git.

#### Kiểm chứng thực tế

| Hạng mục | Quan sát |
|---|---|
|TypeScript và Docker|Node 24.17.0, npm 11.13.0, Docker Linux 29.1.3, Compose 5.0.1. Typecheck src và tests, build dist/server.js, kiểm tra cấu hình và build image đạt. Không đổi dependency, lockfile, Dockerfile, compose.yaml hay .dockerignore|
|Cục bộ mặc định|npm test với fixture tổng hợp đạt 214/214. Preflight mẫu 49/49 ALLOWED. Mẫu được sinh độc lập để tái hiện các phép kiểm tra, không phải bản sao hoặc bằng chứng nội dung của crAPI|
|Kiểm tra crAPI tĩnh|npm run test:crapi đạt 13/13 Input và 21/21 Postman, gồm TC-IV-13 và TC-PV-01 đọc bản normalized. Bảo toàn 49 request, 97 event, 58 dòng pm.test. Preflight 49/49 ALLOWED. Dùng Environment mẫu, không kết nối crAPI, không chạy script|
|Hồi quy GĐ 0–8|npm run test:regression -- --crapi đạt 227/227. Scope 8, Collection 9, Input 13, Resolver 14, Postman 21, Gateway 20, Newman–Gateway 20, Runtime Enforcement 20, Normalizer 32, Sanitizer 36, API 34. Đã đối chiếu mã ca cố định của các file theo dõi trước khi chuyển|
|Cô lập và script cố định|Bài mạng riêng đạt trước fixture script. Kiểm tra network none, dừng Gateway, kết nối trực tiếp, redirect, đối chiếu bộ đếm và 5/5 assertion đạt. Không cộng vào tổng ca có mã|
|TC-E2E-01|Portal gửi folder có request đầu hợp lệ và request sau thiếu URL. HTTP 422 INPUT_REJECTED. Sửa thành URL ngoài phạm vi nhận 403 PREFLIGHT_BLOCKED, không trả báo cáo từng phần|
|TC-E2E-02|Backend mock chậm gây timeout thực tế ở Gateway. Engine trả HTTP 200 với FAILED, lỗi REQUEST_TIMEOUT tại index 0, mã quan sát [504, 200, 403], mã Backend [null, 200, 403], 3 ALLOWED|
|TC-E2E-03|Portal hủy sau khi thấy Docker tạo container. Nhận 429 khi phiên đang chạy, chờ Service nhả chỗ bằng body không thể tạo phiên mới. Cùng tiến trình Engine nhận lô hợp lệ tiếp theo, COMPLETED, hai ALLOWED, NO_TESTS|
|Rò rỉ và cleanup|npm run test:e2e đạt 3/3. Không thấy khóa ngẫu nhiên hoặc dấu thử trong các phản hồi kiểm tra và stdout/stderr của Engine. So sánh danh sách tên tài nguyên trước và sau từng lượt. Sau hồi quy và sau E2E đều còn 0 container, 0 volume kiểm thử. Không xóa image|
|Kiểm tra bổ sung|Lệnh test:suite cho scope đạt 8/8. Tên bộ ngoài danh sách bị từ chối. Kiểm tra JSON tài liệu qua prepareNewman và Sanitizer, đối chiếu mẫu README, cú pháp JavaScript và liên kết file nội bộ đạt. Chưa thao tác giao diện Postman Desktop hoặc kết nối Portal thật|
|Nghiệm thu gộp|Đã chạy lại typecheck và npm run test:all trên fixture tổng hợp. Build đạt, mạng và 5/5 assertion fixture đạt, 227/227 hồi quy cùng 3/3 E2E, tổng 230/230. Lệnh thoát 0. Kiểm tra cuối cùng còn 0 container và 0 volume cho mỗi tiền tố vnpt-g4- và vnpt-g5-|

Các kết quả chạy lặp chỉ dùng đối chiếu. Không cộng 214 ca cục bộ, 34 ca tĩnh, preflight hay assertion fixture lần nữa. Xem [các lệnh kiểm thử Git Bash](../README.md#kiểm-thử) và [đánh giá crAPI](ROADMAP.md#khoảng-cách-tới-crapi-thật).

#### Vấn đề xử lý và giới hạn

- npm test trước đây chỉ báo chưa cấu hình. Danh sách chạy hiện tách dữ liệu tổng hợp và tùy chọn --crapi, chỉ in tổng hợp và mã ca lỗi, từ chối tên ngoài danh sách. Không tự động đọc Environment cá nhân. Sandbox chặn Docker và tsx gặp uv_os_get_passwd. Các lượt có Docker hoặc tsx được chạy lại ngoài sandbox trên host cục bộ.
- Bản cũ phụ thuộc đường dẫn src/scripts và JSON cá nhân. Tách typecheck test khỏi build ứng dụng, chuyển import, dùng lại fixture kiểm tra Docker và chạy đúng bản dist/server.js trong test E2E. Không xóa dist cũ hoặc file untracked ngoài phạm vi.
- Chỉ xác minh mô hình được duyệt. Thử dấu giả không bảo đảm phát hiện mọi loại bí mật. Không có thực thi script tài khoản thật, không cấp kết nối mới. Chưa kiểm tra tắt đột ngột host, chưa chốt danh tính và quyền Portal theo dự án. Chưa có log sạch để kết luận về 57/58 assertion crAPI lịch sử.

**Điểm dừng** · Hoàn tất kiểm thử GĐ 9 trên mock. Chờ người dùng nghiệm thu và xác nhận trước khi làm thêm.

#### Bổ sung GĐ 9 · 17/12/2026 · Nhận diện project TypeScript trong VS Code

Trên workspace GĐ 9, `npm run typecheck` chỉ định tường minh `tsconfig.tests.json`. Trước khi sửa, `tsserver` 6.0.3 đi kèm VS Code 1.151.0 xếp test-portal.ts và hai script cũ vào inferred project. Cấu hình gốc chỉ nhận mã nghiệp vụ và loại src/scripts. Mở riêng từng file bằng dịch vụ TypeScript 7.0.2 tái hiện 23 lỗi ở test-portal.ts (10 TS2591, 1 TS7006, 12 TS18047) và 1 TS2591 ở test-newman.ts. Thiếu kiểu Node ở project suy luận khiến callback mất kiểu và assert không thu hẹp được giá trị có thể null. Máy đã có @types/node 26.6.11.

| Cấu hình được nhận diện | Số file gốc | Vai trò |
|---|---:|---|
|`tsconfig.json`|37|Giữ nguyên build nghiệp vụ|
|`tests/tsconfig.json`|17|Kế thừa `../tsconfig.tests.json` để editor tự tìm được cấu hình. Tập file giống hệt lệnh CLI|
|`src/scripts/tsconfig.json`|2|Kế thừa cấu hình gốc với NodeNext, strict và types node. Đặt rootDir ở src cho các import nội bộ, ghi đè exclude kế thừa trong project con, chỉ kiểm tra kiểu bằng noEmit|

- Đã kiểm tra đủ 56/56 file. tsserver gán đúng cả ba project, không có lỗi cú pháp hoặc kiểu. Dịch vụ TypeScript 7.0.2 báo 0 lỗi, 0 cảnh báo và 7 gợi ý TS6385 mức Hint về req.aborted, Zod finite và url trong 5 file nghiệp vụ không đổi so với HEAD. Không sửa logic hoặc hạ strict.
- Kiểm tra riêng cả hai script cũ bằng tsc --noEmit đạt. Không chạy script. Danh sách input và output của build không có tests hoặc src/scripts. Hai bản JS cũ đã có sẵn trong dist/scripts vẫn còn vì tsc không dọn kết quả cũ. Không dùng thư mục dist tồn dư để đóng gói.
- Kiểm tra cấu hình bằng `npx tsc --noEmit -p tests/tsconfig.json` và `npx tsc --noEmit -p src/scripts/tsconfig.json` trên máy có hai script cá nhân. Giữ `tsconfig.tests.json` ở gốc cùng cấu hình mới khi bàn giao. Script cũ tiếp tục nằm ngoài npm test và build.
- Sau khi sửa, `npm run typecheck` và `npm run build` đạt. Sandbox gặp lỗi uv_os_get_passwd khi khởi động tsx và chặn Docker. Đã chạy lại ngoài sandbox trên host cục bộ. `npm test` đạt 214/214, `npm run test:all` đạt 230/230 gồm 227 hồi quy và 3 E2E. Preflight mẫu 49/49, kiểm tra mạng và 5/5 assertion cố định đạt. Cuối lượt còn 0 container và 0 volume ở cả hai nhóm vnpt-g4- và vnpt-g5-.
- Xác minh bằng dịch vụ ngôn ngữ chạy độc lập, chưa kiểm tra được bảng Problems trong cửa sổ VS Code đang mở. Dùng `TypeScript: Restart TS Server`, sau đó `TypeScript: Go to Project Configuration` từng file và kiểm tra Problems. Nếu cần, dùng `Developer: Reload Window`.

### GĐ 10.1 · 18/12/2026 · Target Contract & Approved Scope Model

Người dùng xác nhận mốc GĐ 9 tại `216de52`. Đợt này chỉ thêm [hợp đồng Target](TARGET-CONTRACT.md), [kiểu Target và Scope](../src/types/target.types.ts), [kiểu Execution Policy](../src/types/execution-policy.types.ts) và cập nhật quy tắc, lộ trình, tiến độ. Không sửa 19 chức năng cũ. Chưa thay đổi API, Docker, Gateway, Validator, Runner, kiểm thử hoặc dependency.

Đề xuất cho mô hình mới dùng tham chiếu dự án và phiên bản Target, Scope. Bản duyệt gắn một origin với từng cặp method và path chính xác. Engine còn phải kiểm tra quyền chủ thể và hiệu lực của nguồn. Kiểu tĩnh không quyết định quyền runtime. API nội bộ, cơ chế cấp và thu hồi quyền, Target Connector và môi trường lab còn chờ thống nhất.

| Kiểm tra lần này | Kết quả thực tế |
|---|---|
| Typecheck và Build | PowerShell chặn launcher `npm.ps1`. Dùng `npm.cmd run typecheck` và `npm.cmd run build` đạt, không đổi Execution Policy của PowerShell. Hai module mới chỉ xuất module rỗng khi biên dịch |
| Hợp đồng | Đọc 4 ví dụ JSON và đối chiếu kiểu bằng TypeScript strict, ghép một ExecutionPolicy giả hợp lệ. Kiểm tra kiểu xác nhận bản thu hồi và tham chiếu không đủ để dùng làm ApprovedScope, danh sách rỗng không hợp lệ và ApprovedScope không gán trực tiếp cho TestingScope. Đây là kiểm tra tạm thời, không đăng ký ca mới |
| Bộ cục bộ | Lượt đầu dừng khi tsx gặp `uv_os_get_passwd` trong sandbox. Chạy lại `npm.cmd test` trên host với fixture tổng hợp đạt 214/214, gồm 30/30 API cục bộ. Preflight mẫu 49/49 kiểm tra riêng |
| Phạm vi chưa chạy | Không chạy Docker Build, các bộ Docker, E2E hoặc crAPI trong đợt chỉ đổi tài liệu và kiểu. 230/230 là kết quả GĐ 9. 24 ca TC-TS, TC-TV, TC-SP mới nằm trong danh mục dự kiến |

Lệnh Git Bash kiểm tra lại tại thư mục Engine với dependency đã cài.

```bash
npm run typecheck
npm run build
npm test
git diff --check
git status --short --branch
```

**Điểm dừng** · Chờ xác nhận 10.2. Chưa có fixture nguồn phê duyệt, chưa phát sinh quyền truy cập Target mới.

### GĐ 10.2 · 18/12/2026 · Trusted Approval Source Mock

Người dùng xác nhận GĐ 10.1 tại `06ba7bc`. Đã thêm [interface chỉ đọc](../src/types/approval-source.types.ts), [nguồn giả lập trong bộ nhớ](../tests/fixtures/mock-approval-source.ts), [dữ liệu hai dự án](../tests/fixtures/approved-targets.ts) và [sáu ca ngoại tuyến](../tests/e2e/test-approval-source.ts). Không gắn nguồn giả vào API, Runner, Gateway hoặc Docker. Hai project cùng dùng ID cục bộ và revision, khác địa chỉ và route.

| Mã | Kết quả | Bằng chứng |
|---|---|---|
| TC-TS-01 | PASS | Chọn đúng bản hiện hành, thay riêng từng ID không còn tìm thấy bản tương ứng |
| TC-TS-02 | PASS | Đọc hai dự án trùng ID cục bộ trả đúng hai cặp Target và Scope |
| TC-TS-03 | PASS | Không có dữ liệu, mất nguồn sau khi đã đọc, trùng bản hiện hành hoặc Target và Scope mâu thuẫn đều trả mã riêng, không có bản dự phòng |
| TC-TS-04 | PASS | Bản tự khai APPROVED, thêm route hoặc getter bị từ chối. Bản được công bố vẫn giữ nguyên |
| TC-TS-05 | PASS | Sửa fixture đầu vào, bản công bố hoặc kết quả lồng nhau không làm đổi bản chụp đang giữ |
| TC-TS-06 | PASS | Đổi Scope, đổi Target và duyệt lại, sau đó thu hồi. Từ chối tham chiếu cũ, bản thu hồi không có route |

`tests/run.ts` kiểm tra đủ sáu mã TC-TS trong TAP. Giữ nguyên `test:regression` cho 227 ca GĐ 0–8 và `test:e2e` cho 3 ca Portal. Chỉ cộng bộ ngoại tuyến mới sau khi đối chiếu mốc cục bộ hoặc mốc đầy đủ.

- Typecheck và Build đạt. Đầu ra của interface không có logic chạy. Không thấy fixture hoặc test mới trong dist. Đối chiếu 6 mã ca với [danh mục](TARGET-CONTRACT.md) đạt.
- Sandbox gặp `uv_os_get_passwd` khi tsx khởi động. Chạy lại trên host với fixture tổng hợp. Bộ riêng đạt 6/6, `npm test` đạt 214/214 cũ và 6/6 mới, tổng 220/220. Preflight mẫu đạt 49/49.
- Docker Desktop ban đầu tắt. Đã khởi động Docker Linux, trước khi chạy có 0 container và 0 volume thử nghiệm tại mỗi tiền tố vnpt-g4- và vnpt-g5-. Docker Build đạt. Lượt `test:all` đầu tìm nhầm docker-isolation trong tests/e2e và dừng trước kiểm tra mạng. Đã sửa cách chọn thư mục để giữ bộ này trong tests/integration và chạy lại từ đầu.
- Lượt cuối `npm run test:all` thoát 0. Đạt 227/227 ca GĐ 0–8 gồm Runtime Enforcement 20/20, Normalizer 32/32, Sanitizer 36/36 và API 34/34. Portal 3/3 đưa tổng cũ lên 230/230. Thêm TC-TS 6/6 đạt **236/236**. Đạt kiểm tra mạng, đối chiếu Backend và 5/5 assertion fixture cố định, không cộng vào tổng. Cuối lượt cả hai tiền tố đều còn 0 container và 0 volume kiểm thử. Không dùng Collection hoặc Environment cá nhân.
- Nguồn mock chỉ trả bản ghi theo tham chiếu. FOUND không xác nhận quyền chủ thể, khoảng hiệu lực hoặc quyền từng route. Chưa xây dựng Target Validator, Scope Policy Validator, xác thực nguồn thật hoặc đường kết nối lab.

Chạy từ Git Bash tại thư mục Engine. Hai lệnh cuối cần Docker Linux cục bộ. Các bộ chạy lặp chỉ dùng để đối chiếu.

```bash
npm run typecheck && npm run build
npm run test:suite -- approval-source
npm test
npm run docker:build && npm run test:all
```

**Điểm dừng** · Chờ xác nhận GĐ 10.3 để triển khai Target Validator và 7 ca TC-TV.

### GĐ 10.3 · 18/12/2026 · Target Validator

Người dùng xác nhận GĐ 10.2 tại `6002a04`. [validateTarget](../src/validators/target.validator.ts) nhận `{ target, scopeReference }` và một TrustedApprovalSource tách riêng. Tái sử dụng strictBoundedJson, isStaticHttpUrl, MAX_RESOLVED_BYTES và kiểu GĐ 10.1–10.2. Chỉ đọc nguồn sau khi kiểm tra cấu trúc, origin và các trường chung. Kiểm tra độc lập phản hồi FOUND. Không xuất dữ liệu nguồn hoặc lỗi gốc. Xem [hợp đồng](TARGET-CONTRACT.md) và [mã kiểm thử](../tests/e2e/test-target-validator.ts).

| Mã | Kết quả | Nội dung đã quan sát |
|---|---|---|
| TC-TV-01 | PASS | Hai dự án, tên host dài tối đa, IPv6, cổng 1 và 65535. Đọc một lần với bản sao của tham chiếu, chỉ trả valid |
| TC-TV-02 | PASS | Từ chối sai cấu trúc, thiếu trường, ID hoặc revision rỗng, sai kiểu, có ký tự điều khiển, khoảng trắng biên hoặc khóa thừa trước khi gọi nguồn |
| TC-TV-03 | PASS | Từ chối protocol, nhãn host, IP, cổng và biểu diễn origin không chuẩn. URL.parse riêng vẫn nhận cổng 0 và một số nhãn sai nên đã thêm kiểm tra cụ thể |
| TC-TV-04 | PASS | Từ chối userinfo, path, dấu gạch cuối, query, fragment, mã hóa và placeholder. Không phản chiếu chuỗi giả |
| TC-TV-05 | PASS | Địa chỉ đổi mà bản tin cậy giữ nguyên bị từ chối. Bản mới đồng nhất được chấp nhận, tham chiếu cũ bị từ chối |
| TC-TV-06 | PASS | Từ chối sai định danh hoặc phiên bản kể cả khi nguồn trả FOUND. Không chấp nhận dữ liệu thiếu, thu hồi, mất nguồn, mâu thuẫn hoặc exception |
| TC-TV-07 | PASS | Kiểm tra ngân sách JSON hai phía, vòng, getter và proxy. Không kích hoạt getter hay trap được thử. Dữ liệu đóng băng giữ nguyên, nguồn sửa tham chiếu không làm lệch bản đối chiếu |

- `npm.cmd run typecheck` và `npm.cmd run build` đạt. Lần chạy bộ riêng trong sandbox dừng khi tsx gặp `uv_os_get_passwd`. Đã chạy lại trên host cục bộ với dữ liệu tổng hợp. `npm run test:suite -- target-validator` đạt 7/7.
- `npm test` đạt 214/214 cũ, TC-TS 6/6 và TC-TV 7/7, tổng **227/227**. Preflight mẫu 49/49 ghi riêng. Số 227 trùng với bộ `test:regression` GĐ 0–8 nhưng thành phần khác nhau.
- `tests/run.ts` đối chiếu mã và số lượng từng bộ ngoại tuyến. Không sửa ca cũ. Đã đối chiếu danh mục TC-TV, đọc 5 mẫu JSON và thử bản build với bản hiện hành, địa chỉ thay đổi và thu hồi. `git diff --check` đạt. Git cảnh báo chuyển dòng LF sang CRLF ở một số file trên Windows.
- Không chạy Docker vì chỉ thêm validator độc lập và đăng ký test ngoại tuyến. Không thay đổi đường chạy Docker, API, Runner, Gateway hoặc tích hợp nguồn mock vào ứng dụng. Không tra DNS hay kết nối đến Target. Không kiểm chứng lịch sử thay đổi nếu chính nguồn thay cả hai bản mà giữ nguyên revision.

Lệnh Git Bash với dependency đã cài tại thư mục Engine.

```bash
npm run typecheck && npm run build
npm run test:suite -- target-validator
npm test
git diff --check
git status --short --branch
```

**Điểm dừng** · Chờ xác nhận GĐ 10.4 để xét quyền chủ thể, thời gian, từng route và hạn mức theo 11 ca TC-SP.

### GĐ 10.4 · 18/12/2026 · Scope Policy Validator

Nền GĐ 10.3 tại `d46acd4`. [Target Validator](../src/validators/target.validator.ts) tách `readValidatedScope` và dùng chung schema với [Scope Policy Validator](../src/validators/scope-policy.validator.ts). Mỗi lần xét đến bước tra cứu chỉ đọc nguồn một lần. `validateTarget` vẫn trả đúng kết quả GĐ 10.3, không xuất bản chụp. Giữ nguyên kiểu dữ liệu GĐ 10.1–10.3 và các ca cũ.

`validateScopePolicy(input, context)` kiểm tra tham chiếu, Policy và lô request. Bên gọi tin cậy cung cấp nguồn, hàm đọc quyền độc lập với ID trong input và đồng hồ. Thiếu bằng chứng hoặc có mâu thuẫn thì từ chối cả lô bằng mã cố định. Xem [hợp đồng, ví dụ và mã lỗi](TARGET-CONTRACT.md) và [11 ca ngoại tuyến](../tests/e2e/test-scope-policy-validator.ts).

| Mã | Kết quả | Bằng chứng |
|---|---|---|
| TC-SP-01 | PASS | Hai dự án trùng ID cục bộ, một lần đọc cho mỗi lô hợp lệ, giữ nguyên input. Hỗ trợ năm method khi duyệt đúng cặp, kể cả hai method cùng path |
| TC-SP-02 | PASS | Từ chối quyền thiếu, lỗi đọc, sai chủ thể, sai dự án, Target, Scope, revision, sai hiệu lực và quyền tự khai |
| TC-SP-03 | PASS | Từ chối bản thiếu, trạng thái lạ, mất nguồn, exception, bản trùng và xung đột. Thu hồi ngay cả khi revokedAt ở tương lai |
| TC-SP-04 | PASS | Kiểm tra trước và đúng lúc bắt đầu, ngay trước, đúng lúc và sau khi hết hạn. Còn 1 ms chỉ đạt khi timeout phù hợp |
| TC-SP-05 | PASS | Loại ngày không tồn tại, UTC sai chuẩn, cửa sổ rỗng hoặc đảo, đồng hồ lỗi hoặc trả giá trị sai |
| TC-SP-06 | PASS | Sai ID hoặc revision, sửa origin, hạn dùng, thứ tự hay nội dung route đều bị từ chối. Không tự đổi phiên bản |
| TC-SP-07 | PASS | Không ghép method với path khác, không lấy quyền của Target mail hoặc dự án khác. Một request sai làm cả lô bị từ chối |
| TC-SP-08 | PASS | Không khớp ngầm path con, sai hoa thường, wildcard, biến, mã hóa, query, fragment hoặc path mơ hồ. Kiểm tra biên 8 KiB của origin cộng path |
| TC-SP-09 | PASS | Từ chối route rỗng, trùng, method sai, trường lạ, UUID sai, vượt ngân sách JSON, vòng, getter và proxy. Không kích hoạt getter hoặc trap được thử |
| TC-SP-10 | PASS | Đọc lại sau thu hồi, đổi revision, sửa route cùng revision, mất quyền hoặc mất nguồn. Phát hiện hết hạn trong lúc chờ nguồn |
| TC-SP-11 | PASS | Kiểm tra 256 và 257 request, số không dương, số lẻ, vượt trần, giới hạn chủ thể hẹp hơn và thời gian còn lại |

#### Nghiệm thu lại sau gián đoạn

- Đã đối chiếu HEAD, diff và hai file mới. Không phát hiện lỗi nghiệp vụ cần sửa thêm. Typecheck mã nguồn và kiểm thử, Build TypeScript đều thoát 0. Trong sandbox, tsx dừng ở `uv_os_get_passwd` trước khi chạy ca đầu. Chạy lại trên máy cục bộ, hai bộ riêng đạt 7/7 TC-TV và 11/11 TC-SP.
- `npm test` với fixture tổng hợp đạt **238/238** gồm 214/214 cũ, 6/6 TC-TS, 7/7 TC-TV và 11/11 TC-SP. [tests/run.ts](../tests/run.ts) đối chiếu mã ca trong từng bộ ngoại tuyến. Preflight 49/49 ALLOWED ghi riêng. Không cộng lượt chạy riêng vào tổng.
- Đối chiếu 6 mẫu JSON và đoạn input TypeScript trong hợp đồng với bản build. Kiểm tra 10 quyết định và 10 lần đọc, gồm sai origin, ghép sai method và path, path con, thiếu quyền, thiếu thời gian, hết hạn và thu hồi. Đây là kiểm tra bổ sung, không cộng vào số ca có mã.
- Không thay đổi đường thực thi Docker, API, Runner, Runtime hoặc Gateway. Không chạy Docker Regression, E2E Portal, DNS hay kết nối Target thật. Khi kiểm đếm chỉ đọc trước và sau lượt local, Docker Desktop Linux không có kênh kết nối cục bộ. Không khởi động Docker, chưa xác minh được số container hoặc volume còn lại.
- Đối chiếu đủ 11 mã TC-SP giữa hợp đồng, bộ kiểm thử, danh sách chạy và nhật ký. Cả 20 mã lỗi đều có trong hợp đồng và bộ TC-SP. Kiểm tra 82 liên kết đến file nội bộ và khoảng trắng ở hai file mới đạt. `git diff --check` đạt với cảnh báo chuyển LF sang CRLF trên Windows.

Kiểm tra bằng Git Bash từ thư mục Engine có sẵn dependency.

```bash
npm run typecheck && npm run build &&
npm run test:suite -- target-validator &&
npm run test:suite -- scope-policy-validator &&
npm test && git diff --check
git status --short --branch
```

**Giới hạn và điểm dừng** · Quyền trong test là dữ liệu tổng hợp. Chưa xác thực production hoặc đảm bảo hai nguồn cập nhật đồng thời. Một kết quả hợp lệ không cho phép chuyển tiếp request. Chờ xác nhận GĐ 10.5 trước khi liên kết dữ liệu Postman với phạm vi đã duyệt.

### GĐ 10.5 · 18/12/2026 · Input Integration

GĐ 10.4 đã được nghiệm thu tại `81d43ec`. [Validator mới](../src/validators/input-integration.validator.ts) kiểm tra dữ liệu theo [hợp đồng nội bộ](TARGET-CONTRACT.md#8-input-integration). Chỉ xuất thêm `policySchema` từ Scope Policy Validator để kiểm tra Policy của Engine trước khi lấy origin. Giữ nguyên API mock, profile, Runner, Gateway, Docker và các ca cũ.

- Preflight mock dùng `TestingScope` với các danh sách rời, đổi method sang chữ hoa và cho phép path con. GĐ 10.5 dùng lại schema Postman, ngân sách JSON, bộ phân giải biến và kiểm tra URL. Chỉ chuyển Target, method và path của toàn bộ lô cho GĐ 10.4. Mỗi quyết định có tối đa một lần đọc bản phê duyệt.
- Không chấp nhận Postman khai báo `url` và `url_mail`. Chỉ Engine gán `url` theo Policy cần xác minh. Dừng khi có lỗi, không trả dữ liệu từng request. `valid: true` không cho phép chạy Newman.
- [Bộ kiểm thử](../tests/e2e/test-input-integration.ts) dùng [fixture tổng hợp](../tests/fixtures/integrated-input.ts). [Danh sách chạy](../tests/run.ts) kiểm tra đủ 12 mã sau mốc cũ. Không gắn nguồn giả vào ứng dụng.

| Mã | Kết quả | Bằng chứng |
|---|---|---|
| TC-II-01 | PASS | Hai dự án trùng ID cục bộ, folder lồng, noauth, header và body raw tĩnh, không đổi input |
| TC-II-02 | PASS | Environment ưu tiên hơn Collection, bỏ qua biến tắt, thay biến method, URL chuỗi và có cấu trúc. Chặn path lẫn trong host hoặc tách segment sau phân giải |
| TC-II-03 | PASS | Chặn origin khác, hostname có cùng tiền tố, protocol, port, userinfo, URL không chuẩn, query và fragment |
| TC-II-04 | PASS | Chặn khai báo lại url và url_mail ở Collection, Environment, folder, item và URL, kể cả biến tắt |
| TC-II-05 | PASS | Chặn biến thiếu, động, lồng, vòng, object che biến trước, biến mail chưa cấp và biến cục bộ |
| TC-II-06 | PASS | Chặn ghép method và path, sai hoa thường, path con, wildcard và method không hỗ trợ |
| TC-II-07 | PASS | Lô hợp lệ và lô sai route đều đọc nguồn một lần mỗi lô. Sai origin dừng trước tra cứu. Không có kết quả từng phần |
| TC-II-08 | PASS | Đối chiếu Project, Target, các revision, thời hạn, Scope thay nội dung, thu hồi và mất nguồn |
| TC-II-09 | PASS | Từ chối thiếu quyền, quyền dự án khác và dữ liệu tự khai trong input |
| TC-II-10 | PASS | Kiểm tra giới hạn JSON, 16 cấp folder, 256 request, hạn mức Policy, timeout, URL 8 KiB, getter, proxy, vòng, script, tùy chọn, header, auth và body |
| TC-II-11 | PASS | So khớp toàn bộ kết quả lỗi khi có dấu thử giả trong exception, tên Collection, header, query, path và biến |
| TC-II-12 | PASS | Kiểm tra tĩnh sự khác biệt giữa prefix GET của mock cũ và từng cặp method, path của GĐ 10.5 |

#### Xác minh và khắc phục

- Trong sandbox, tsx dừng ở `uv_os_get_passwd`. Chạy lại trên máy cục bộ. Lượt đầu 11/12. TC-II-10 nhận `UNRESOLVED_VARIABLE` vì tổng giá trị thay thế đã vượt 8 KiB. Bổ sung trường hợp dùng origin literal để riêng URL cuối vượt 8 KiB và kiểm tra `INVALID_URL`. Giữ nguyên resolver và các ca cũ.
- Thử bổ sung bằng bản build cho thấy `host` sau thay biến có thể chứa cả prefix API mà vẫn khớp `raw`. Đã buộc host và cổng khi không tách protocol phải khớp đúng origin. TC-II-02 kiểm chứng từ chối trường hợp này. Không đổi cách phân giải trong profile mock.
- Sau sửa, `npm run typecheck` và `npm run build` thoát 0. `npm run test:suite -- input-integration` đạt **12/12**. `npm test` đạt **250/250** gồm 214 ca GĐ 0–9, 6 TC-TS, 7 TC-TV, 11 TC-SP và 12 TC-II. Preflight tổng hợp 49/49 ALLOWED ghi riêng. Không cộng lượt chạy lặp.
- Đã kiểm tra 6 ví dụ của mục 8 bằng bản build, đối chiếu số lần đọc và tính bất biến của input. Không cộng các phép kiểm tra tài liệu vào tổng ca. `git diff --check` đạt với cảnh báo LF sang CRLF trên Windows.
- Bộ mới chỉ dùng bộ nhớ. Theo xác nhận của người dùng, chỉ các bộ hồi quy cũ dùng HTTP loopback. Không tra DNS Target, không kết nối crAPI hoặc Internet. Không chạy Docker Regression hay E2E Portal vì chưa thay đổi đường thực thi Docker. 266 là số ca dự kiến khi chạy đầy đủ.

Chạy lại bằng Git Bash từ thư mục Engine có sẵn dependency.

```bash
npm run typecheck && npm run build &&
npm run test:suite -- input-integration &&
npm test && git diff --check
git status --short --branch
```

**Điểm dừng GĐ 10.5** · Đã nghiệm thu Input Integration tại `bfdde02`. Việc lập kế hoạch từ dữ liệu đã kiểm tra thuộc bước tiếp theo.

### GĐ 10.6 · 18/12/2026 · Execution Plan

**Phạm vi** · SCRUM-12 trên nền `bfdde02`. [Hợp đồng](TARGET-CONTRACT.md#9-execution-plan) mô tả đầu vào, kết quả và giới hạn. [Hàm lập plan](../src/services/execution-plan.ts) chỉ chạy trong bộ nhớ. Giữ nguyên API đồng bộ, Runner, Gateway, `defaultScope`, Docker và các ca đã nghiệm thu.

- GĐ 10.5 chỉ trả quyết định. Dùng chung `readValidatedInput` để lập plan từ đúng lô và Policy đã xét. Mỗi lần lập mới đọc bản hiện hành tối đa một lần. Không tin kết quả `valid: true` truyền vào hoặc đọc lại Collection sau khi chờ nguồn.
- Mỗi [ExecutionPlan](../src/types/execution-policy.types.ts) giữ một bản sao Policy đầy đủ. Danh sách request chỉ có index, method, origin, path và query rỗng. URL chứa query bị từ chối ngay tại GĐ 10.5. Khóa sâu từng cấp và nhận diện đối tượng gốc trong bộ nhớ. Không ghép profile hoặc đưa payload vào plan.
- [Bộ ngoại tuyến](../tests/e2e/test-execution-plan.ts) gồm 12 nhóm theo yêu cầu và một nhóm riêng cho dữ liệu nhạy cảm. [Trình chạy](../tests/run.ts) kiểm tra đủ mã và đúng số lượng.

| Mã | Kết quả | Bằng chứng |
|---|---|---|
| TC-EP-01 | PASS | Giữ ID, revision, Policy và tuyến sau phân giải. Nguồn, quyền chủ thể và đồng hồ đều đọc một lần |
| TC-EP-02 | PASS | Không nhận quyết định GĐ 10.5, plan tự khai, bản sao đóng băng, prototype hoặc proxy làm plan mới |
| TC-EP-03 | PASS | Sai Target hoặc đổi origin mà giữ revision |
| TC-EP-04 | PASS | Hai dự án trùng ID cục bộ và revision. Từ chối tráo tham chiếu hoặc bằng chứng quyền |
| TC-EP-05 | PASS | Sai chủ thể, lệch Scope, đổi revision Target hoặc Scope, hết hạn, thu hồi, mất nguồn sau lần đạt |
| TC-EP-06 | PASS | Sai method, origin, path, query. Từ chối dấu ? rỗng và query trong URL có cấu trúc |
| TC-EP-07 | PASS | Một cặp ngoài Scope trong folder làm cả lô bị từ chối |
| TC-EP-08 | PASS | Hạn mức Engine, Policy, chủ thể, timeout và biên thời hạn. Nhận 256 khi đủ quyền, chặn 257 |
| TC-EP-09 | PASS | Giữ thứ tự folder và request lặp. Chặn đảo tại chỗ, không nhận bản sao đảo, cắt hoặc chèn |
| TC-EP-10 | PASS | Thay đổi đầu vào và Policy trong khi chờ nguồn và sau khi lập plan. Kiểm tra khóa sâu |
| TC-EP-11 | PASS | Thiếu khóa, lô rỗng, UUID sai, URL mâu thuẫn, getter và vòng tham chiếu |
| TC-EP-12 | PASS | Không cho tự chọn profile, lấy route từ defaultScope hoặc mở rộng bản duyệt |
| TC-EP-13 | PASS | Dấu thử tổng hợp trong metadata, biến, header, body và exception không lọt ra plan hoặc lỗi |

**Nghiệm thu**

- Typecheck ban đầu báo TS2345 khi tra một object chưa biết trong `WeakSet<ExecutionPlan>`. Dùng `WeakSet<object>` riêng trong module, chỉ thêm plan đã kiểm tra và đóng băng. `npm run typecheck` và `npm run build` sau sửa đều thoát 0.
- Lần đầu chạy bộ mới trong sandbox, `tsx` dừng ở `uv_os_get_passwd` trước khi chạy test. Chạy lại cục bộ với quyền phù hợp. `npm run test:suite -- execution-plan` đạt **13/13**. `npm test` đạt **263/263** (214 + 6 + 7 + 11 + 12 + 13). Preflight tổng hợp 49/49 ALLOWED tính riêng.
- Dùng bản build kiểm tra 8 mẫu JSON trong TARGET-CONTRACT.md, quyết định GĐ 10.5, plan, bản sao JSON và lần lập lại sau thu hồi. Kiểm tra thêm path gốc, lô chỉ dùng một phần Scope và các lần lập plan độc lập. Đạt, không cộng vào số ca.
- Docker Desktop Linux có image nền và cache cài đặt. Lần chỉ định builder bằng biến tạm bị Docker từ chối. Chạy lệnh chuẩn `npm run docker:build` theo context cục bộ có sẵn đã thành công, bước `npm ci` dùng cache. Không thay đổi cấu hình Docker.
- `npm run test:all` đạt **279/279**. Mốc **230/230** gồm 227 ca GĐ 0–8 và 3 E2E Portal. Trong đó Runtime Enforcement đạt 20/20, Normalizer 32/32, Sanitizer 36/36, Execution API 34/34. Năm bộ ngoại tuyến đạt 6 TC-TS, 7 TC-TV, 11 TC-SP, 12 TC-II và 13 TC-EP. Tổng ca cũ 266, ca mới 13. Không cộng lượt riêng hoặc cục bộ vào tổng.
- Kiểm tra cô lập mạng đạt trước khi chạy fixture script cố định. Fixture 5/5 assertion và đối chiếu Backend đạt, ghi riêng. Docker Linux cục bộ có 0 container và 0 volume mang tiền tố `vnpt-g` cả trước và sau khi chạy. Không chạy Collection thật hoặc kết nối crAPI.
- `git diff --check` đạt. Đối chiếu đúng 13 mã TC-EP giữa mã kiểm thử, trình chạy và nhật ký.

**Điểm dừng** · Plan chỉ mô tả tuyến của một phiên. `isExecutionPlan` chỉ chứng minh nguồn gốc trong cùng tiến trình. Chưa có chống phát lại, xác minh quyền lúc chuyển tiếp hoặc tích hợp plan mới vào Gateway. Cần xác nhận GĐ 10.7 trước khi tiếp tục.

### GĐ 10.7.1 · 18–19/12/2026 · Runtime Policy Contract & Session Binding

SCRUM-12 trên nền `f3e01c5`. Người dùng xác nhận GĐ 10.6 đã nghiệm thu 263/263 cục bộ và 279/279 đầy đủ. Đợt này chỉ kiểm tra bằng bộ nhớ. Không sửa API, Runner, Gateway đang chạy, Docker hoặc dependency.

- [Input Integration](../src/validators/input-integration.validator.ts) ghi nhận lô không có payload từ bản sao đã xét. [Execution Plan](../src/services/execution-plan.ts) thêm dấu WeakSet riêng vì plan GĐ 10.6 đã bỏ header và body. Giữ nguyên hình dạng và tính bất biến của plan. [Scope Policy Validator](../src/validators/scope-policy.validator.ts) chia sẻ kiểm tra path, UTC và giới hạn.
- [Hợp đồng thông điệp](../src/isolation/runtime-policy.ts) kiểm tra schema, dung lượng, dạng JSON, digest và HMAC. [Phiên host](../src/services/runtime-session.ts) chỉ nhận plan gốc đúng Policy độc lập, giữ ID, cấp và nhận frame đăng ký một lần, xóa nội dung Buffer khóa khi hủy hoặc đóng. Xem [quy tắc và giới hạn](TARGET-CONTRACT.md#10-runtime-policy-contract--session-binding).
- [Trình chạy](../tests/run.ts) đối chiếu tường minh tám mã trong [bộ ngoại tuyến](../tests/e2e/test-gateway-runtime.ts). Không thay đổi kết quả mong đợi của ca cũ.

| Mã | Kết quả | Bằng chứng |
|---|---|---|
| TC-GR-01 | PASS | Đăng ký thành công, giữ cửa sổ Scope, giới hạn, thứ tự và tuyến GET lặp, mã riêng từng vị trí, plan không đổi |
| TC-GR-02 | PASS | Từ chối plan tự khai, bản sao JSON, bản đóng băng, proxy và quyết định rời |
| TC-GR-03 | PASS | Từ chối sửa đăng ký, kể cả tính lại digest, HMAC sai, khóa khác, sai phiên, sai loại, khóa JSON lặp hoặc cách viết khác. Kiểm tra định dạng VERIFY và DECISION |
| TC-GR-04 | PASS | Từ chối sai executionId, runId, subjectId, trường lạ và getter. Không gọi getter |
| TC-GR-05 | PASS | Đối chiếu Project, Target, Scope, hai revision, origin, thời hạn, route và hạn mức với Policy dự kiến |
| TC-GR-06 | PASS | Không dùng lại ID khi lập lại plan, đăng ký trùng, đăng ký chéo phiên, nhận trước khi phát hoặc dùng sau đóng |
| TC-GR-07 | PASS | Kiểm tra schema, ngân sách JSON, 256 và 257 tuyến, chỉ số, mã lặp, method, path, origin, query và các giá trị timeout tĩnh |
| TC-GR-10 | PASS | Từ chối profile khác, lô trộn, header và body kể cả khi nguồn đổi sau khi xét. Không thấy dấu thử giả trong frame hoặc trạng thái công khai của phiên |

**Kiểm tra đã chạy**

- `npm run typecheck` và `npm run build` thoát 0. Sandbox làm `tsx` dừng ở `uv_os_get_passwd` trước khi chạy test. Chạy lại trên máy cục bộ với dữ liệu tổng hợp. `npm run test:suite -- gateway-runtime` đạt **8/8**.
- `npm test` đạt **271/271** gồm 214 ca GĐ 0–9, 6 TC-TS, 7 TC-TV, 11 TC-SP, 12 TC-II, 13 TC-EP và 8 TC-GR. Giữ đủ 263 ca cục bộ trước đó. Preflight tổng hợp đạt 49/49 ALLOWED, ghi riêng. Chỉ bộ cũ dùng mock loopback.
- Kiểm tra bổ sung với bản build trong một tiến trình riêng. Đã đăng ký và đóng 4.096 phiên, sau đó từ chối ID mới và ID đầu tiên khi sổ đầy. Không cộng phép kiểm tra này hay lượt chạy riêng vào tổng.
- Đọc đủ 8 mẫu JSON trong hợp đồng. Với bản build, mẫu có POST bị từ chối đăng ký, lô chỉ giữ GET đã duyệt đăng ký đúng một tuyến. Đối chiếu đủ 8 mã TC-GR giữa bộ kiểm thử, trình chạy và nhật ký.
- Ngày 19/12 bổ sung đóng phiên trong `finally` ở bộ kiểm thử. Chạy lại Typecheck, Build, 8/8 TC-GR, 271/271 cục bộ và preflight 49/49 đều đạt. `git diff --check` và kiểm tra khoảng trắng riêng cho ba file mới đạt. Git cảnh báo chuyển LF sang CRLF trên Windows.
- Không chạy Docker Build, Docker Regression hoặc E2E Portal trong đợt ngoại tuyến. **279/279** là mốc GĐ 10.6, **287** là dự kiến của `test:all` sau GĐ 10.7.1. Chưa có bằng chứng mới về cấp khóa liên tiến trình, thực thi quyền ở Gateway hoặc cleanup Docker.

Chạy lại bằng Git Bash tại thư mục Engine có sẵn dependency.

```bash
npm run typecheck && npm run build &&
npm run test:suite -- gateway-runtime &&
npm test && git diff --check
git status --short --branch
```

**Điểm dừng** · REGISTERED chỉ xác nhận đăng ký trong tiến trình. Chưa xét quyền trước từng request, tính thời gian còn lại hoặc tiêu thụ nonce của quyết định. Chờ xác nhận GĐ 10.7.2.

### GĐ 10.7.2 · 19/12/2026 · Runtime Authorization

**Mốc nghiệm thu trước** · Người dùng xác nhận `c32a834`, Gateway Runtime 8/8, cục bộ 271/271, đầy đủ 287/287, cô lập và cleanup Docker đạt. Đợt này chỉ bổ sung kiểm tra quyền trong cùng tiến trình. [Hợp đồng mục 11](TARGET-CONTRACT.md#11-runtime-authorization) ghi đầu vào, thời hạn, trạng thái và giới hạn.

- [Runtime Session](../src/services/runtime-session.ts) nhận diện phiên gốc qua WeakMap, so lại tuyến đã đăng ký với plan bất biến. Chỉ kích hoạt một lần. Giữ chỗ trước khi chờ, kiểm tra VERIFY, phát DECISION và tiêu thụ theo thứ tự. Dừng phiên khi có cạnh tranh, hủy hoặc đóng. Giữ nguyên khóa theo phiên.
- [Runtime Authorization](../src/services/runtime-authorization.ts) đối chiếu Policy của host, đọc Scope hiện hành, sau đó kiểm tra Subject Grant khi kích hoạt và trước mỗi quyết định hợp lệ. Dùng UTC và thời gian đơn điệu, giữ hạn execution, tính cả thời gian chờ nguồn vào request, ngừng chờ khi hết giờ hoặc phiên dừng.
- [Scope Policy Validator](../src/validators/scope-policy.validator.ts) tách phần xét bản duyệt chung. GĐ 10.4 tiếp tục đòi đủ thời gian cho cả lô ở lúc lập kế hoạch. GĐ 10.7.2 dùng phần ngân sách còn lại và chỉ có thể rút ngắn hạn phiên. [Giao thức](../src/isolation/runtime-policy.ts) kiểm tra thêm nonce, index, requestKey của DECISION theo yêu cầu đang chờ. Không đổi schema thông điệp.
- [Bộ kiểm thử](../tests/e2e/test-gateway-runtime.ts) và [danh sách chạy](../tests/run.ts) bổ sung đúng hai mã TC-GR-08 và 09. Giữ nguyên kỳ vọng tám ca cũ. Bảng sau ghi các nhánh trong cùng hai ca, không cộng thêm vào tổng.

| Mã | Kết quả | Tình huống đã kiểm tra |
|---|---|---|
| TC-GR-08 | PASS | Quyền còn hiệu lực, kích hoạt và 3 lần đọc độc lập, gồm request lặp. Còn 1 ms của execution vẫn xét được khi hợp lệ |
| TC-GR-08 | PASS | Scope hoặc Grant chưa hiệu lực, hết hạn hoặc bị thu hồi. Đổi chủ thể, dự án, runId, executionId, giới hạn, origin, hai revision, nội dung hoặc thời hạn Scope cùng revision |
| TC-GR-08 | PASS | NOT_FOUND, CONFLICT, UNAVAILABLE, phản hồi sai schema, lỗi nguồn, mất quyền hoặc thay Policy khi đang chờ. Không dùng lại ALLOW của request trước |
| TC-GR-08 | PASS | UTC hoặc đồng hồ đơn điệu lùi, lỗi hoặc không hữu hạn. Hết hạn phiên, request, phản hồi muộn, nguồn không trả kết quả lúc kích hoạt hoặc xác minh, không đặt lại hay gia hạn deadline |
| TC-GR-09 | PASS | ALLOW, DENY, sai HMAC, sai khóa, thay nội dung, JSON sai dạng. Kiểm tra DECISION có HMAC hợp lệ bằng khóa giả riêng nhưng sai nonce, phiên, execution, challenge, digest, index hoặc requestKey |
| TC-GR-09 | PASS | Phiên giả, sai tuyến, sai thứ tự, phát lại VERIFY cũ và nonce cũ, phát lại DECISION, tráo phiên, nhân đôi yêu cầu kích hoạt hoặc xác minh, hủy hoặc đóng trong khi chờ, nhận sau hạn hoặc sau đóng |

**Kiểm tra đã chạy**

- Typecheck ban đầu báo TS2304 do thiếu import kiểu Target khi tách hàm dùng chung. Đã bổ sung `import type`. Typecheck nghiệp vụ và test cùng Build TypeScript sau sửa thoát 0. Sandbox chặn Docker và làm tsx dừng tại `uv_os_get_passwd`. Đã chạy lại trên host cục bộ với quyền phù hợp.
- `npm run test:suite -- gateway-runtime` đạt **10/10**. `npm test` đạt **273/273** gồm 214 ca GĐ 0–9, 6 TC-TS, 7 TC-TV, 11 TC-SP, 12 TC-II, 13 TC-EP và 10 TC-GR. Preflight tổng hợp 49/49 ALLOWED ghi riêng.
- Kiểm tra bổ sung với bản build, 8 mẫu JSON và đồng hồ đơn điệu `performance.now()`. Một lần đọc không phản hồi có giới hạn request 250 ms. Bộ hẹn giờ của Node kết thúc chờ và phiên về ABORTED, không trả quyết định cho phép. Không cộng phép kiểm tra này vào tổng.
- Đã kiểm tra thêm nhánh thành công của ví dụ mục 11 trên bản build. Lô GET một tuyến có ba lần đọc Scope gồm lập plan, kích hoạt và VERIFY. Đã đối chiếu nguyên nội dung tám ca TC-GR cũ với HEAD và đủ 10 mã trong bộ mới cùng danh sách chạy.
- Docker Linux 29.1.3 cục bộ có sẵn image nền. `npm run docker:build` thành công, bước `npm ci` dùng cache. `npm run test:all` thoát 0 và đạt **289/289**. Mốc 227 ca GĐ 0–8 gồm Runtime Enforcement 20/20, Normalizer 32/32, Sanitizer 36/36 và Execution API 34/34. Portal E2E 3/3 đưa tổng GĐ 0–9 lên 230/230. Cộng 59 ca ngoại tuyến, bảo toàn 287 ca GĐ 10.7.1 và bổ sung đúng 2 ca. Không cộng số lượt chạy lặp.
- Cô lập mạng đạt trước khi chạy fixture cố định. Fixture 5/5 assertion và đối chiếu Backend đạt. Trước và sau lượt Docker, tiền tố `vnpt-g` đều có 0 container và 0 volume. Không chạy Collection cá nhân hoặc kết nối crAPI. Đây là hồi quy đường Docker đã có. Chưa có TC-GR-11–26, chưa kiểm chứng việc Gateway sử dụng quyết định mới.
- `git diff --check` và kiểm tra khoảng trắng riêng file mới đạt. Git cảnh báo chuyển LF sang CRLF trên Windows.

Git Bash tại thư mục Engine có sẵn dependency. Hai lệnh Docker cuối yêu cầu Docker Linux cục bộ. Kiểm tra tài nguyên trước và sau theo [README](../README.md#kiểm-thử).

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build &&
npm run test:suite -- gateway-runtime &&
npm test && git diff --check &&
npm run docker:build && npm run test:all
```

**Điểm dừng GĐ 10.7.2** · ALLOW chỉ có giá trị trong mô phỏng ngoại tuyến. Việc nhận quyền và đọc nguồn chưa nguyên tử. Hủy chỉ dừng chờ, không bảo đảm hủy I/O ở adapter. Chờ xác nhận trước GĐ 10.7.3. Chưa triển khai kênh Docker Exec, thay đổi Gateway hoặc hoàn thành toàn bộ GĐ 10.7.

### GĐ 10.7.3 · 19/12/2026 · Docker Control Channel PoC

**Phạm vi** · Nền `d0806c9`, GĐ 10.7.2 đã được người dùng nghiệm thu 289/289. Chỉ dùng project Docker mock tạm và dữ liệu tổng hợp. [Host kiểm thử](../tests/fixtures/docker-channel.ts) dùng `spawn` và `docker exec -i` không TTY. [Tiến trình riêng](../src/isolation/control-peer.ts) không sở hữu socket chuyển tiếp. Giữ nguyên Dockerfile, Compose, defaultScope, API, Runner và Gateway. [Hợp đồng và sơ đồ](TARGET-CONTRACT.md#12-docker-control-channel-poc).

| Ca [PoC](../tests/e2e/test-docker-channel.ts) | Tình huống và bằng chứng | Kết quả |
|---|---|---|
| TC-CC-01 | Project, image, lần khởi động, PID, bootstrap. Ba lượt VERIFY theo thứ tự với nonce riêng, DENY khớp HMAC, kết thúc mã 0. Kiểm tra các bề mặt có thể chứa seed hoặc khóa | PASS |
| TC-CC-02 | Sửa tag và ký đúng DECISION cho sessionId khác. Peer dừng mã 42 ở cả hai trường hợp | PASS |
| TC-CC-03 | Cắt giữa header và payload, gộp nhiều frame, đọc đúng biên 2 MiB. Kiểm tra chunk xác định trong bộ nhớ và thử ghi tách, gộp qua Docker | PASS |
| TC-CC-04 | Quá 2 MiB, độ dài 0, JSON sai, UTF-8 lỗi, thiếu payload ở EOF. Từng tiến trình từ chối | PASS |
| TC-CC-05 | Không bootstrap sau HELLO khiến peer hết hạn mã 41. Chờ phản hồi khi cố ý giữ lại DECISION khiến host hết hạn 100 ms và không cho ghi lại | PASS |
| TC-CC-06 | Đóng stdin giữa lượt và dừng đúng PID PoC sau khi kiểm tra lại lệnh cùng mốc khởi động. Mã 42 và 137 | PASS |
| TC-CC-07 | Dừng Gateway, từ chối dùng lại kênh cũ. Khởi động lại cùng container với StartedAt khác. Phiên mới có challenge, ID, seed và khóa mới. Hoàn tất ba lượt | PASS |

- Trong cả bảy nhóm, `verifyProject` kiểm tra cấu hình ba container. Kiểm tra không còn `control-peer.js` trong /proc, gỡ listener do host gắn, Gateway events và Backend counts đều là mảng rỗng. Mỗi nhóm so sánh danh sách container, volume tạm trước và sau.
- Kiểm tra trong bộ nhớ seed và khóa dạng byte, hex, Base64 trên cấu hình ba container, cấu hình image, argv, môi trường của peer và log Gateway. Kiểm tra đúng socket và manifest rỗng trên volume, đọc lại manifest từ Runner. Không phát hiện bí mật trên các bề mặt đó. Không kiểm chứng hệ thống đã bị chiếm quyền, nội dung RAM, mọi bản sao do OS quản lý hoặc toàn bộ layer image.
- Giới hạn của công cụ một lượt là đóng stdin sau khi gửi. Vì vậy dùng tiến trình Docker CLI riêng trong fixture. Bổ sung kiểm tra thời gian đơn điệu sau khi chờ để không nhận kết quả muộn nếu timer chạy trễ. Không đổi cơ chế cấp quyền của GĐ 10.7.2.

**Kết quả thực chạy** · Windows PowerShell, Node 24.17.0 và Docker Linux 29.1.3 cục bộ. Lệnh npm trên Windows dùng `npm.cmd`. Không đọc Collection cá nhân, không kết nối crAPI.

- Typecheck, TypeScript Build, Docker Build và `git diff --check` đạt. Kiểm tra riêng khoảng trắng của bốn file mới. Git cảnh báo LF sang CRLF trên Windows.
- `npm run test:suite -- gateway-runtime` đạt **10/10**. `npm test` đạt **273/273** gồm 214 ca cũ và 59 ca ngoại tuyến. Preflight tổng hợp **49/49**.
- `npm run test:suite -- docker-channel` đạt **7/7** sau khi bổ sung đối chiếu byte thô và kiểm tra khóa mới sau khởi động lại. `npm run test:all` đạt **296/296** gồm 227 ca GĐ 0–8, 3 Portal E2E, 59 ngoại tuyến và 7 TC-CC. Đối chiếu độc lập mốc 289 trước khi cộng PoC. Không cộng lặp các lượt chạy riêng.
- Cô lập mạng đạt trước fixture cố định, fixture 5/5 assertion và đối chiếu Backend đạt. Runtime Enforcement 20/20, Normalizer 32/32, Sanitizer 36/36, Execution API 34/34. Trước PoC, giữa hai bộ Docker và sau Full Regression, tiền tố `vnpt-g` đều có 0 container và 0 volume.

Git Bash tại thư mục Engine với Docker Linux cục bộ và dependency đã cài. Xem [lệnh kiểm tra tài nguyên](../README.md#kiểm-thử).

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build &&
npm run docker:build && npm run test:suite -- docker-channel &&
npm run test:suite -- gateway-runtime && npm test &&
npm run test:all && git diff --check
```

**Điểm dừng GĐ 10.7.3** · GO cho bước thiết kế GĐ 10.7.4 sau khi người dùng nghiệm thu. Tiến trình chuyển tiếp HTTP chưa nhận quyết định của PoC. Cần duyệt và kiểm chứng riêng cách nối hai tiến trình trong Gateway. Chưa cấp quyền chuyển tiếp, chưa triển khai TC-GR-11–26 và chưa hoàn tất GĐ 10.7.

### GĐ 10.7.4.1 · 19/12/2026 · Runtime Contract & Key Binding

**Phạm vi** · Nền `b135964`. Phương án B đã được duyệt. Chỉ triển khai [hợp đồng v2 và ràng buộc khóa trong bộ nhớ](TARGET-CONTRACT.md#13-runtime-contract--key-binding-v2). Không có Gateway Runtime Process mới, không mở HTTP forwarding v2, không thay đổi Dockerfile, Compose, API, Runner hoặc scope.

- [Runtime Session](../src/services/runtime-session.ts) kiểm tra nguồn gốc plan và Policy riêng. V1 và v2 giữ chỗ executionId trên cùng tiến trình. Host nhận đúng một challenge HELLO v2. Tách policyKey khỏi seed sinh channelKey để tính policyBinding và planDigest trước khi dẫn xuất khóa kênh. Handle dừng ở REGISTERED và xóa khóa.
- [Codec v2](../src/isolation/runtime-contract.ts) kiểm tra schema, canonical JSON, HMAC, chiều gửi, thứ tự từng chiều, nonce, requestKey, route, giới hạn và thứ tự loại thông điệp. Dùng chung quy tắc REGISTER với [v1](../src/isolation/runtime-policy.ts). Không dùng frame v1 làm phương án dự phòng.
- [Bộ kiểm tra hợp đồng](../tests/e2e/test-runtime-contract.ts) dùng fixture giả lập. [Trình chạy](../tests/run.ts) yêu cầu đủ bảy mã RC và tách khỏi số ca baseline. RC hỗ trợ chuẩn bị TC-GR-12, 13, 21, chưa phải nghiệm thu tích hợp Gateway.

| Nhóm | Nội dung | Kết quả |
|---|---|---|
| RC-01 | Plan gốc, HELLO, tuyến lặp, ACK, bất biến, không đưa khóa và thông tin chủ thể vào đăng ký | PASS |
| RC-02 | Bản sao plan, Policy khác, origin, POST, payload, dùng lại ID giữa v1 và v2 | PASS |
| RC-03 | HELLO trùng hoặc sai, getter, vòng, đăng ký chéo phiên, đóng và hủy | PASS |
| RC-04 | Chuỗi thông điệp hai chiều giả lập gồm ALLOW, DENY, phản hồi 403, COMPLETE và ABORT | PASS |
| RC-05 | Tính lại HMAC độc lập, ký đúng nhưng sai binding hoặc thứ tự, sai khóa, không hạ phiên bản | PASS |
| RC-06 | Sửa frame, phát lại, nhầm chiều, trường tự khai, JSON sai và quá kích thước | PASS |
| RC-07 | Sai nonce, index, requestKey, tuyến, ngân sách, quan hệ giữa quyết định và kết quả | PASS |

**Kết quả kiểm tra** · Typecheck, TypeScript Build và Docker Build thành công. Chạy bằng PowerShell trên Windows, Node 24.17.0. Sandbox làm `tsx` dừng tại `uv_os_get_passwd` trước khi chạy ca đầu. Chạy lại trên host cục bộ đạt `runtime-contract` 7/7 và `gateway-runtime` 10/10. `npm test` đạt 273/273 cùng RC 7/7 riêng. Preflight tổng hợp đạt 49/49. Docker Desktop ban đầu chưa chạy. Sau khi khởi động, Docker Linux 29.1.3 có sẵn image nền và 0 container, 0 volume `vnpt-g`.

- `npm run test:all` thoát 0. **296/296** gồm 230 ca GĐ 0–9, 59 ca ngoại tuyến và 7 TC-CC Docker v1. Kiểm tra riêng RC-01–07 đạt **7/7**. Không cộng lặp các lượt chạy riêng. Runtime Enforcement 20/20, Normalizer 32/32, Sanitizer 36/36, Execution API 34/34 và Portal E2E 3/3.
- Kiểm tra mạng, fixture 5/5 assertion và đối chiếu Backend của đường thực thi cũ đều đạt. Sau hồi quy, `vnpt-g` còn 0 container và 0 volume. `git diff --check` và kiểm tra khoảng trắng hai file mới đạt, có cảnh báo LF sang CRLF trên Windows.

Git Bash tại thư mục Engine với Docker Linux cục bộ và dependency đã cài.

```bash
export COMPOSE_DISABLE_ENV_FILE=1 NODE_USE_ENV_PROXY=0
npm run typecheck && npm run build &&
npm run test:suite -- runtime-contract &&
npm run test:suite -- gateway-runtime &&
npm test && npm run docker:build && npm run test:all &&
git diff --check
```

**Điểm dừng GĐ 10.7.4.1** · Chưa xác minh PID hoặc truyền seed v2 giữa các tiến trình. Các ngân sách trong frame chỉ qua kiểm tra cấu trúc và tính nhất quán. Chưa tích hợp kiểm tra quyền runtime vào HTTP. Dừng chờ người dùng nghiệm thu trước 10.7.4.2.

## GĐ 10.7.4.2 · Gateway Runtime Process & Lifecycle

Baseline `bd94f6e`. Phương án B giữ nguyên Compose, Dockerfile, Runner, Execution API và các chế độ v1. Trong project mới `runtime-mock`, [supervisor](../src/isolation/gateway.ts) tạo manifest `[]` cho healthcheck. [Tiến trình Docker Exec](../src/isolation/runtime-gateway.ts) giữ socket độc quyền, phát HELLO v2 và đóng kết nối từ Runner trước khi đọc HTTP. [Hợp đồng vòng đời](TARGET-CONTRACT.md#14-gateway-runtime-process--lifecycle) ghi rõ điều kiện dừng và yêu cầu tạo project mới.

| [Kiểm tra Docker mock](../tests/e2e/test-runtime-lifecycle.ts) | Bằng chứng | Kết quả |
|---|---|---|
| RL-01 | Ban đầu không có listener, đúng PID và inode sau HELLO, từ chối tiến trình thứ hai, đóng sau EOF | PASS |
| RL-02 | Nhận dữ liệu điều khiển sớm, đóng kênh và không nhận lại phiên | PASS |
| RL-03 | Hết ngân sách 10 giây, thoát 41 và không mở lại socket | PASS |
| RL-04 | SIGKILL tiến trình runtime, không có listener hoặc Gateway dự phòng | PASS |
| RL-05 | Dừng container, từ chối khởi động lại với volume đã dùng | PASS |
| RL-06 | Từ chối nhầm Gateway mock v1 và không phát HELLO v2 | PASS |

Cả sáu nhóm xác nhận 0 request qua bộ đếm riêng của Mock Backend. RL-01–05 đối chiếu cùng container Backend và thời điểm khởi động trước, sau từng kịch bản.

**Đã chạy** · Typecheck, Build, Docker Build, kiểm tra mạng trước hai bộ Docker, RC-01–07 **7/7**, RL-01–06 **6/6**, TC-CC-01–07 v1 **7/7**. Docker Linux cục bộ có **0 container, 0 volume** thử nghiệm trước và sau. `git diff --check` đạt.

```bash
npm run typecheck && npm run build &&
npm run test:suite -- runtime-contract &&
npm run docker:build &&
npm run test:suite -- runtime-lifecycle &&
npm run test:suite -- docker-channel &&
git diff --check
```

**Giới hạn** · Theo phạm vi yêu cầu, không chạy `npm test` hoặc `npm run test:all`. Mốc 273/273 và 296/296 là kết quả lịch sử. RC và RL được kiểm tra riêng, không cộng vào baseline hoặc công nhận thay cho TC-GR-11–26. Chưa bootstrap v2 qua Docker, chưa READY, ALLOW hay chuyển tiếp HTTP v2. Dừng chờ nghiệm thu trước GĐ 10.7.4.3.

## GĐ 10.7.4.3 · Host Control Channel Integration

Baseline `18820c7`. [Kênh Host](../src/services/docker-channel.ts) dùng lại phần kiểm tra Docker Exec trước đây trong fixture. [Runtime Session](../src/services/runtime-session.ts) giữ chỗ cùng sổ executionId với v1 và cùng sổ challenge với mô phỏng v2. Host chỉ gửi seed nhị phân sau khi đối chiếu container, PID, lệnh, thời điểm khởi động và inode socket. [Gateway Runtime](../src/isolation/runtime-gateway.ts) giữ duy nhất socket nhưng đóng ngay mọi kết nối HTTP.

`HELLO → BOOTSTRAP → seed → REGISTER → REGISTERED → xét lại quyền → ACTIVATE → READY → ABORT → EOF`. [Hợp đồng mục 15](TARGET-CONTRACT.md#15-host-control-channel-integration) quy định HMAC, giới hạn thời gian và điều kiện đóng sạch. Không reconnect, không fallback.

| [Kiểm tra Docker mock](../tests/e2e/test-runtime-channel.ts) | Kết quả |
|---|---|
| HC-01 · Plan gốc, Policy đúng, một lần giữ chỗ, xác minh READY và đóng sạch | PASS |
| HC-02 · Thu hồi Subject Grant trước ACTIVATE | PASS |
| HC-03 · Hết hạn khi chờ nguồn, bỏ kết quả muộn | PASS |
| HC-04 · BOOTSTRAP sai challenge | PASS |
| HC-05 · Seed thiếu byte | PASS |
| HC-06 · REGISTER sai HMAC | PASS |
| HC-07 · REGISTER đúng HMAC nhưng sai sessionId | PASS |
| HC-08 · Chặn HTTP sau READY, kiểm tra seed và khóa thử nghiệm trên các bề mặt quan sát, chặn phát lại ACTIVATE | PASS |
| HC-09 · Hết ngân sách phiên khi còn thời gian bắt tay | PASS |

Cả 9 nhóm đối chiếu cùng Backend, thời điểm khởi động và 0 request. HC-01–03 dùng Host của Engine. HC-04–09 dùng Host thử nghiệm gửi frame đến tiến trình Gateway thật. RL, HC và RC được đếm riêng.

**Lỗi đã xử lý** · Lần Docker Build đầu không tìm thấy `docker-project.js` do `.dockerignore` loại mã điều khiển Docker khỏi image. Đặt module Host mới trong `src/services/` để giữ nguyên ranh giới này. Docker Build lại thành công. Không thay đổi Dockerfile, Compose, quyền Docker, API hoặc Runner. Sandbox Windows báo `uv_os_get_passwd` khi nạp tsx, chạy lại bộ liên quan ngoài sandbox thành công.

**Đã chạy** · Typecheck, Build, Docker Build, kiểm tra cô lập mạng trước từng bộ Docker và `git diff --check` đạt. Gateway Runtime **10/10**, Runtime Contract **7/7**, Runtime Lifecycle **6/6**, Runtime Channel **9/9**, Docker Channel v1 **7/7**. Docker Linux 29.1.3 có 0 container và 0 volume thử nghiệm trước và sau. Không chạy `npm test` hoặc `npm run test:all`. Các mốc 273/273 và 296/296 là kết quả các lần trước.

```bash
npm run typecheck && npm run build &&
npm run test:suite -- runtime-contract &&
npm run test:suite -- gateway-runtime &&
npm run docker:build &&
npm run test:suite -- runtime-lifecycle &&
npm run test:suite -- runtime-channel &&
npm run test:suite -- docker-channel &&
git diff --check
```

**Điểm dừng** · READY xác minh bắt tay, không cấp quyền HTTP. Chưa tích hợp VERIFY, DECISION hoặc chuyển tiếp v2. Chưa nghiệm thu TC-GR-11–26. Chờ xác nhận trước GĐ 10.7.4.4.

## GĐ 10.7.4.4 · Gateway Request Enforcement & Backend Evidence

Baseline `0aa3074`. [Gateway](../src/isolation/runtime-request.ts) giữ chỗ trước khi đọc request tổng hợp trên socket sau READY. Kiểm tra byte gốc, thứ tự, hạn mức và timeout theo [hợp đồng mục 16](TARGET-CONTRACT.md#16-gateway-request-enforcement--backend-evidence). Kể cả khi MATCHED, Gateway đóng socket, không tiến sang vị trí tiếp theo vì chưa có RESPONSE. Chưa phát VERIFY, DECISION hoặc ALLOW.

Hai đầu codec v2 tính evidenceId theo phiên và vị trí, giữ nguyên frame. [Mock Backend](../src/isolation/runtime-evidence.ts) ghi nhận độc lập trong tmpfs riêng. [Host](../src/services/backend-evidence.ts) xác nhận đúng instance và đối chiếu bộ đếm cũ. Chỉ kết luận NO_REQUESTS khi cả hai bản ghi hợp lệ, rỗng và không kỳ vọng lần gọi nào. Mất bằng chứng trả UNAVAILABLE, đối chiếu sai trả MISMATCH.

| [Kiểm tra](../tests/e2e/test-runtime-request.ts) | Kết quả |
|---|---|
| RQ-01 · Method, origin, path chính xác, từ chối query kể cả dấu hỏi rỗng | PASS |
| RQ-02 · Thứ tự, requestKey, header, body, kích thước và hạn mức | PASS |
| RQ-03 · ID theo phiên và vị trí khi lặp cùng tuyến | PASS |
| RQ-04 · Request khớp vẫn bị chặn, không dùng lại vị trí | PASS |
| RQ-05 · Từ chối key của vị trí kế tiếp | PASS |
| RQ-06 · Từ chối byte thừa sau header | PASS |
| RQ-07 · Hai kết nối đồng thời đều bị chặn | PASS |
| RQ-08 · Hết hạn khi chưa đọc đủ request | PASS |
| RQ-09 · Đối chứng dương tại Backend, phát hiện đảo thứ tự và sai phiên | PASS |
| RQ-10 · Phân biệt rỗng với mất tệp, hỏng JSON, sai instance và lệch bộ đếm | PASS |

RQ-01–03 dùng bộ nhớ. RQ-04–08 dùng fixture trong Runner qua socket thật và đối chiếu độc lập **0 request** tại Backend. RQ-09 tạo hai lần gọi cùng tuyến ngay trong container Backend riêng để kiểm tra bộ ghi nhận. RQ-10 chỉ tác động vào tmpfs của Backend thử nghiệm dùng một lần.

**Kết quả thực tế** · Typecheck, Build, Docker Build, kiểm tra cô lập mạng trước mỗi bộ Docker và `git diff --check` đạt. Runtime Contract **7/7**, Runtime Lifecycle **6/6**, Runtime Request **10/10**, Runtime Channel **9/9**, Runtime Enforcement v1 với Docker **20/20**. Tổng **52/52** kiểm tra thuộc năm bộ đã chọn. Lần chạy kênh Host trước gián đoạn không còn mã thoát nên chỉ tính kết quả chạy lại. Docker Linux 29.1.3 có 0 container và 0 volume thử nghiệm trước, khi tiếp tục và sau kiểm thử.

```bash
npm run typecheck && npm run build &&
npm run test:suite -- runtime-contract &&
npm run docker:build &&
npm run test:suite -- runtime-lifecycle &&
npm run test:suite -- runtime-request &&
npm run test:suite -- runtime-channel &&
npm run test:suite -- runtime-enforcement --docker &&
git diff --check
```

**Giới hạn** · Fixture phải đóng chiều ghi sau header để kiểm tra byte thừa. Chưa xác minh tương thích với HTTP client của Newman. Chưa tích hợp vào Runner hoặc API, chưa mở đường mạng mới. Không chạy `npm test` hoặc `npm run test:all`. Không cộng RQ vào mốc 296 ca lịch sử hoặc TC-GR-11–26. Dừng chờ nghiệm thu trước GĐ 10.7.4.5.

## GĐ 10.7.4.5 · Runtime Authorization & Controlled Forwarding

Baseline `3437b2d`. [Host](../src/services/runtime-session.ts) chọn chế độ trên ACTIVATE đã ký, kiểm tra lại quyền cho từng VERIFY và đối chiếu phản hồi fixture với REQUEST_RESULT cùng hai bản ghi tại Backend. [Gateway](../src/isolation/runtime-forwarding.ts) chỉ chuyển tiếp sau khi nhận và tiêu thụ ALLOW còn hạn. Xem [luồng và điều kiện kết thúc](TARGET-CONTRACT.md#17-runtime-authorization--controlled-forwarding).

**Đóng chiều ghi** · Đã kiểm chứng FIN rồi nhận HTTP 200 qua socket Unix trong image cục bộ cô lập trước khi bật chuyển tiếp. [Client tổng hợp](../src/isolation/runtime-client.ts) đóng chiều ghi sau header, Gateway giữ chiều phản hồi mở. RF-01 kiểm tra lại trên hai socket thật của project. Giữ kiểm tra EOF để phát hiện byte thừa.

| [Kiểm tra Docker mock](../tests/e2e/test-runtime-forwarding.ts) | Bằng chứng và kết quả |
|---|---|
| RF-01 | PASS · Ba lần gọi đúng thứ tự, gồm hai GET cùng path có ID riêng, 403 Backend vẫn là RESPONSE |
| RF-02 | PASS · Scope bị thu hồi giữa phiên, Backend chỉ nhận lần đầu |
| RF-03 | PASS · Subject Grant bị thu hồi sau kích hoạt, DENIED và 0 lượt tại Backend |
| RF-04 | PASS · Chặn 302, không gọi landing hoặc thực thi tuyến tiếp |
| RF-05 | PASS · Upstream ngắt phản hồi, một lượt tại Backend, không thử lại |
| RF-06 | PASS · Upstream chậm bị hủy, TIMEOUT rồi ABORT, một lượt tại Backend |
| RF-07 | PASS · Nguồn trả sau hạn, 0 lượt tại Backend |
| RF-08 | PASS · Nguồn không khả dụng, DENIED và 0 lượt tại Backend |
| RF-09 | PASS · Làm hỏng bản ghi trong tmpfs riêng sau lần gửi đầu, Host trả null |
| RF-10–14 | PASS từng ca · Quyết định trùng trong cùng lượt, sai HMAC, kết nối đồng thời, EOF sau VERIFY và thiếu ngân sách. Mỗi phiên đều xác minh NO_REQUESTS độc lập |

**Nghiệm thu theo phạm vi** · 76/76 kiểm tra thuộc bảy bộ đã chạy. Typecheck, Build, Docker Build và `git diff --check` đạt. Mỗi bộ Docker đều qua kiểm tra mạng trước khi chạy. Docker Linux 29.1.3 có 0 container và 0 volume thử nghiệm trước và sau. Không tính lại các lần kiểm tra cô lập mạng hoặc phép thử FIN vào tổng.

| Bộ | Kết quả |
|---|---:|
| gateway-runtime | 10/10 |
| runtime-contract | 7/7 |
| runtime-request | 10/10 |
| runtime-forwarding | 14/14 |
| runtime-channel | 9/9 |
| runtime-lifecycle | 6/6 |
| runtime-enforcement với Docker, v1 | 20/20 |

```bash
npm run typecheck && npm run build && npm run docker:build &&
npm run test:suite -- gateway-runtime &&
npm run test:suite -- runtime-contract &&
npm run test:suite -- runtime-request &&
npm run test:suite -- runtime-forwarding &&
npm run test:suite -- runtime-channel &&
npm run test:suite -- runtime-lifecycle &&
npm run test:suite -- runtime-enforcement --docker &&
git diff --check
```

**Phạm vi** · Không thay đổi v1, Docker Isolation, Newman, API hay quyền kết nối. Chưa xác minh tương thích với client HTTP của Newman. Quyền được kiểm tra trước từng lượt, không thể hoàn tác một request Backend đã nhận. Chưa chạy `npm test` hoặc Full Regression. Không cộng RF vào baseline 296 hay nghiệm thu TC-GR-11–26. Chờ xác nhận trước GĐ 10.7.4.6.

## GĐ 10.7.4.6 · Hồi quy tích hợp Docker và kiểm thử lỗi

Trên nền `32110c2`, đối chiếu các mục tiêu TC-GR-11–24 từ thiết kế với [ma trận kiểm tra](TARGET-CONTRACT.md#18-nghiệm-thu-gateway). Bổ sung 15 kiểm tra thực gồm HC-10–11, RQ-11–14 và RF-15–23. Kiểm tra hạn mức đăng ký, phát lại qua hai project, HTTP trước VERIFY, đổi quyền và revision giữa phiên, frame sai nhưng có HMAC đúng, dừng Gateway khi đang chờ. Không sửa kỳ vọng cũ.

Typecheck, Build, Docker Build và `npm run test:all` đều đạt. Lượt này chạy thật 296 ca nền, RC 7, RL 6, HC 11, RQ 14, RF 23, tổng 357/357. Đạt 14/14 tiêu chí tích hợp, tương ứng mốc kế hoạch 310. Không cộng 14 vào 357. Đã kiểm chứng cô lập trước script, 5/5 assertion fixture và preflight tĩnh 49/49. Mốc 296 gồm 230 ca qua GĐ 9, 59 kiểm tra ngoại tuyến và 7 TC-CC. Docker Linux 29.1.3 có 12 container và 10 volume có sẵn trước và sau. Tài nguyên `vnpt-g` gồm container, volume và mạng đều bằng 0 ở hai lần kiểm kê. Không khởi động crAPI.

## GĐ 10.7.5 · Gateway Acceptance

Dùng TC-GR-01–10 và ma trận 11–24 đã chạy thành công ở G10.7.4.6. Kiểm tra riêng `npm run test:suite -- gateway-acceptance` đạt 2/2. TC-GR-25 giữ nguyên cấu trúc, bộ đếm, dấu vết nhưng đổi ID sau lượt đầu, Host trả null. TC-GR-26 dừng Gateway đang hoạt động trước khi cho phép lượt hai. Chỉ có một lần gọi Backend, không còn listener hoặc tài nguyên theo nhãn project. Kiểm tra cùng RF-01, 02, 05, 06, 09, 23 và RQ-09, 10 cho bằng chứng khi thành công, timeout, abort, mất biên nhận, sai phiên, đảo thứ tự và lỗi tiến trình.

Đã khắc phục thiếu import kiểu `Change` khi tách fixture. Typecheck, Build, kiểm tra mạng và cleanup đạt. Docker giữ nguyên 12 container và 10 volume có sẵn, không còn tài nguyên `vnpt-g`. Đã đối chiếu 26/26 tiêu chí bằng kết quả thực của hai lượt. Không ghi nhận đã chạy lại `test:all` tại bước này. Chỉ xác nhận fixture, chưa xác minh Newman trên v2.

## GĐ 10.8 · Target Connector trong phạm vi mock

[Thiết kế trước khi tách thao tác gửi GET](TARGET-CONTRACT.md#19-target-connector-mock--thiết-kế-g108). [Connector](../src/isolation/target-connector.ts) chỉ nhận đúng lượt từ codec Gateway, kiểm tra danh tính socket và ngân sách. Hủy lượt nếu sai đối tượng DECISION, đã dùng, sai phiên hoặc đóng kênh. Chưa có kết nối IP từ Runner hoặc Gateway.

Typecheck, Build đạt. Lần xuất image đầu báo thiếu parent snapshot. Chạy lại `npm run docker:build` thành công, không xóa cache hoặc tài nguyên. [TC-CT](../tests/e2e/test-target-connector.ts) đạt 4/4 về tiêu thụ một lần, sai giao thức, host, port, Policy, mất socket và thay bằng liên kết. `gateway-integration` đạt 61/61 trên image mới gồm RC 7, RL 6, HC 11, RQ 14, RF 23. Kiểm tra lại `gateway-acceptance` đạt 2/2. Không cộng lặp vào Full Regression. Kiểm tra cô lập mạng đạt. Container, volume và mạng `vnpt-g` sau kiểm thử đều bằng 0, giữ nguyên 12 container và 10 volume có sẵn.

## GĐ 10.9 · Independent Receiver Evidence

[Hợp đồng mục 20](TARGET-CONTRACT.md#20-independent-receiver-evidence) và [kiểm tra Receiver](../tests/e2e/test-receiver-evidence.ts). Host kiểm tra định dạng bộ đếm, giữ phần biên nhận đã quan sát trong cùng instance. Xóa cả hai bản ghi sau GET đã được chứng minh trả MISMATCH. Khởi động lại Backend mock trả UNAVAILABLE. Chưa áp dụng cho crAPI.

Đạt Typecheck, Build, kiểm tra mạng và 3 bộ Docker liên quan. `receiver-evidence` 2/2, `gateway-acceptance` 2/2, `runtime-request` 14/14. Dùng image G10.8 vì bước này chỉ đổi Host, test và tài liệu. Không cộng lặp các lượt chạy. Kiểm kê sau cùng không còn container, volume hoặc network thử nghiệm, không còn tiến trình Node và Docker CLI. Vẫn có 12 container và 10 volume ban đầu. Không thay đổi tài nguyên cá nhân.

### Phạm vi hồi quy và điểm dừng

- G10.7.4.6 đã chạy `npm run test:all` khi đó với 357 ca thực. Sau đó bổ sung 2 TC-GR, 4 TC-CT và 2 TC-IE và chạy từng bộ liên quan. Không có kết quả `test:all` trên toàn bộ cây mã cuối cùng, không báo 365/365. Chưa chạy lại `npm test` riêng hoặc vòng nghiệm thu G10.11.
- Kiểm tra metadata cục bộ cho thấy crAPI đang dừng. Chưa có quyền lab, nguồn cấp quyền thật, bằng chứng phía crAPI hoặc phê duyệt mạng mới. Không khởi động lab. Chờ người dùng xác nhận [hồ sơ và phương án](CRAPI-LAB-APPROVAL.md) trước khi tiếp tục.
- Giới hạn còn lại gồm khả năng xác minh FIN và framing của Newman qua relay v2, độ mới và thu hồi của nguồn thật, tính liên tục của bằng chứng lab, ràng buộc TLS và kiểm soát egress. Không mở rộng Postman, không chuyển sang G11.

## GĐ 10.10 · Authorized Lab Connectivity

Lượt chẩn đoán trên nền `a9f4dda`. Typecheck, Build, Docker Build và kiểm tra mạng trước suite đạt. `npm run test:suite -- newman-v2` đạt 2/2 kiểm tra chẩn đoán trên Docker Linux. [TC-NV-01](../tests/e2e/test-newman-v2.ts) đo Newman thật dùng Host động, hơn ba header, chưa phát FIN trong 300 ms trước phản hồi 200 từ bên đo. TC-NV-02 dùng worker và relay v1 với Gateway v2, dừng trước VERIFY, mã thoát Gateway 42, không HTTP status, xác minh NO_REQUESTS. Lượt này chỉ kiểm tra hành vi relay cũ. Không ghi request, khóa hoặc header thô.

Trước và sau thử nghiệm có 12 container, 10 volume có sẵn, không còn container, volume hay mạng `vnpt-g`. Không khởi động lab, không mở đường mạng mới. Chờ xác nhận theo [mục 6 của hồ sơ](CRAPI-LAB-APPROVAL.md#6-điều-kiện-trước-g1010). Chưa có kết quả lab hoặc bằng chứng phía crAPI. G10.11 và Full Regression nghiệm thu cuối chưa chạy.

**Adapter Newman v2 trên mock, 20/12/2026.** [Host](../src/services/runtime-session.ts) dùng chung plan, quyền hiện hành, hạn phiên, kênh xác thực và bằng chứng độc lập. Một [worker](../src/isolation/newman-v2.ts) cho mỗi lượt. [Adapter](../src/isolation/newman-v2-adapter.ts) nhận đủ byte đến khi đóng chiều ghi rồi mới đổi định dạng GET. Không sửa Gateway, Connector, Docker, API hay đường thực thi v1. [Hợp đồng mục 21](TARGET-CONTRACT.md#21-adapter-newman-v2-trên-docker-mock).

Lượt đầu TC-NV-03 trượt. Đo riêng hai tiến trình Docker Exec thành công mất 4.410 và 4.326 ms, gần hạn 5.000 ms của fixture tổng hợp. Không đủ thông tin để kết luận nguyên nhân duy nhất của lần trượt. Dùng ngân sách fixture Newman riêng 10.000 ms mỗi lượt và 25.000 ms mỗi phiên, nằm trong Grant giả lập, chốt trước khi lập plan. Không tăng giới hạn Engine, không thay đổi fixture cũ. TC-NV-06 chủ động đẩy đồng hồ qua deadline để kiểm tra từ chối.

Typecheck, Build, Docker Build đạt. Đã chạy riêng `execution-plan` 13/13, `gateway-runtime` 10/10 và `runtime-contract` 7/7. Không chạy Full Regression trong lượt triển khai adapter.

[TC-NV-01–10](../tests/e2e/test-newman-v2.ts) đạt **10/10** trong một lượt `npm run test:suite -- newman-v2` sau khi kiểm tra Docker Network Isolation. Hai ca chẩn đoán cũ tính đúng một lần.

| Ca | Kết quả đối chiếu thực tế |
|---|---|
| 01–02 | Phát hiện khác biệt header và FIN của v1. Relay thô bị từ chối trước VERIFY, Backend không nhận lượt nào. |
| 03 | Hai GET theo thứ tự. Hai biên nhận, RESPONSE 200 và 403. Newman có một assertion đạt và một assertion trượt đúng kỳ vọng. |
| 04–05 | Mất Grant trước lượt đầu trả DENIED 403, Backend không nhận request. Thu hồi Scope sau lượt đầu chỉ có một biên nhận. |
| 06 | Quyền đến muộn, không có lượt chuyển tiếp. Host trả `null`. |
| 07–08 | Chặn query, header nghiệp vụ, body, byte sau header và header trùng. Bác cả plan mang payload có giá trị trùng header mặc định SDK. Backend chứng minh NO_REQUESTS. |
| 09 | Backend trả 302, Gateway chặn redirect. Newman nhận 502 và assertion trượt. Chỉ có biên nhận đầu tiên. |
| 10 | Dữ liệu bằng chứng hỏng sau lượt đầu. Host trả `null`, không xuất kết quả một phần. |

Các lượt kiểm tra liên quan đạt `runtime-enforcement --docker` 20/20, `gateway-acceptance` 2/2, `receiver-evidence` 2/2 và hai ca chọn lọc RF-01, RF-02 của client tổng hợp 2/2. Tổng cộng **66/66 ca chọn lọc** tính cả 30 ca ngoại tuyến và 10 TC-NV. Không cộng lại lượt chẩn đoán, assertion hoặc kiểm tra mạng. Docker Linux 29.1.3 trước và sau đều có 12 container, 10 volume và 4 mạng. Không còn container, volume hay mạng thử nghiệm `vnpt-g`.

Kiểm tra lại bằng Git Bash từ thư mục Engine với Docker Linux cục bộ.

```bash
(
  set -e
  npm run typecheck
  npm run build
  npm run docker:build
  for suite in execution-plan gateway-runtime runtime-contract newman-v2 gateway-acceptance receiver-evidence; do
    npm run test:suite -- "$suite"
  done
  npm run test:suite -- runtime-enforcement --docker
  node --import tsx --test-reporter=tap --test-name-pattern='^RF-0[12] ' tests/e2e/test-runtime-forwarding.ts
  git diff --check
)
```

**Mốc trước khi duyệt lab.** Chỉ kiểm chứng fixture một GET tĩnh mỗi worker với một assertion cố định. Chưa có kết nối hoặc biên nhận crAPI.

**Chuẩn bị hồ sơ crAPI tại `09b1213`.** Người dùng xác nhận 34/34 ca khi nghiệm thu adapter. Đây là kết quả đã báo, không cộng vào các lượt cũ hoặc kiểm tra dưới đây.

- Đọc metadata Docker và mẫu cấu hình web cục bộ. Cả 10 container thuộc project `docker` đều dừng trước và sau kiểm kê. Không khởi động dịch vụ, không đọc log thô, không mở mạng, không gửi request. Hai mẫu Nginx có `/health` trả 200 tại web. Healthcheck nền cũng gọi path này. Chưa kiểm chứng cấu hình trên instance chạy thật.
- Đã đề xuất một lượt duy nhất, thời hạn, nguồn quyền và cách đối chiếu riêng của Connector trong [hồ sơ](CRAPI-LAB-APPROVAL.md). Dải đề nghị không trùng hai subnet bridge Docker được đối chiếu. Chưa xác minh mạng Host/VPN, quyền vận hành, hiệu lực egress, cách thu biên nhận hoặc nguồn duyệt thật.
- Kiểm tra ngoại tuyến lần này đạt `npm run typecheck`, `npm run build`, `approval-source` 6/6, `target-validator` 7/7 và `scope-policy-validator` 11/11. Tổng 24/24 ca chọn lọc. Đối chiếu thêm ba khối JSON bằng validator đã build. Target, năm khóa và hạn mức nhất quán, bản nháp không cấp quyền, origin và path lab vẫn bị profile mock từ chối. Chưa chạy Full Regression và chưa triển khai Connector lab.

**Đối chiếu sau khi chủ lab chấp thuận phạm vi, 20/12/2026.** Một phiên và tối đa một `GET /health` tới web, TCP 80 trên mạng riêng, thời hạn theo [hồ sơ](CRAPI-LAB-APPROVAL.md). Chỉ được khởi động khi các điều kiện bảo mật được kiểm chứng.

- Không thấy xung đột trong 14 tiền tố route Windows đang hoạt động ngoài default, 7 tiền tố giao diện và 2 subnet Docker. Chưa đọc được HNS. Chưa xác minh chính sách chặn lưu lượng ngoài đích ngay trên bridge hoặc nguồn biên nhận có thể tách healthcheck nền.
- Token Windows của tiến trình kiểm kê khớp tài khoản desktop cùng phiên. Chưa xác minh liên kết với `subjectId`, nguồn quyền độc lập hoặc thời điểm cấp quyền thật. Không lưu SID. Đã bổ sung [cách đối chiếu mốc UTC](CRAPI-LAB-APPROVAL.md#danh-tính-và-thời-điểm-cấp-quyền). Kiểm tra tính ngày chuyển tháng và sáu đầu vào không hợp lệ chỉ phục vụ kiểm tra tài liệu.
- Typecheck và Build đạt. Kiểm thử ngoại tuyến `approval-source` 6/6, `target-validator` 7/7, `scope-policy-validator` 11/11 và `gateway-runtime` 10/10. Tổng **34/34 ca ngoại tuyến** trong lượt này, tách khỏi kết quả nghiệm thu adapter do người dùng báo. Không cộng lại 24 ca đã chạy trước.
- Không khởi động stack, mở mạng hay gửi GET. Chưa đủ điều kiện thực thi G10.10 và nghiệm thu G10.11. Chưa chạy Full Regression cuối.
