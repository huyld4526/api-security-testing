# Z1 · Nghiên cứu OWASP ZAP Docker cho N5.2

Ngày 27/12/2026 · `feature/zap-engine` · HEAD `0bb35f53abb4c6b9576ce0491ec4acc5df8374d5` · [Tiến độ Engine](PROGRESS.md)

**GO cho Z2 trong phạm vi phân tích thụ động ngoại tuyến.** ZAP 2.17.1 đã đọc hai mẫu HAR tổng hợp, xử lý hàng đợi thụ động và tạo báo cáo JSON trong các container không có mạng ngoài. Đề xuất dùng **Automation Framework (AF)** với kế hoạch YAML cố định do Host quản lý. Chưa có ZAP Runner, Execution API cho ZAP hay kết nối đến ứng dụng đích. Bắt đầu Z2 cần phê duyệt riêng.

## 1. Cài đặt và phạm vi xác minh

- Khi bắt đầu, nhánh trùng ref theo dõi cục bộ `origin/feature/zap-engine` (lệch 0/0). Working tree có sẵn mục Z0 chưa commit trong `engine/docs/PROGRESS.md` và hai đường dẫn chưa theo dõi `docs/SYSTEM-ASSESSMENT.md`, `api-security-testing-engine/`. Giữ nguyên các nội dung đó.
- Windows, Docker client và server 29.1.3, daemon Linux cục bộ `linux/amd64`, Docker Compose 5.0.1. Ban đầu chưa có tag `stable` này trên máy. Pull từ [GHCR chính thức của ZAP](https://www.zaproxy.org/docs/docker/about/) thành công, Docker báo đã tải image mới. Ba lệnh dưới đây đều trả mã 0. Chỉ trích các trường cần thiết từ inspect.

```powershell
docker pull ghcr.io/zaproxy/zaproxy:stable
docker image inspect ghcr.io/zaproxy/zaproxy:stable
docker run --rm ghcr.io/zaproxy/zaproxy:stable zap.sh -version
```

- Lệnh xem phiên bản dùng mạng mặc định của Docker, không publish cổng. Các phép thử tính năng sau đó dùng RepoDigest, `--pull=never`, `--rm`, `--network none`, `--cap-drop ALL`, `--security-opt no-new-privileges`, 2 CPU, 1536 MiB RAM và tối đa 256 PID. Không mount thư mục máy, không gắn Docker socket. Chỉ có `lo` trong các phép thử HAR và daemon. Xem [mạng none của Docker](https://docs.docker.com/engine/network/drivers/none/).
- Trước và sau Z1 đều có 12 container, 10 volume, 4 mạng và 0 container từ image ZAP trên máy. Giữ lại image. Fixture, YAML, log và báo cáo thử nằm trong container dùng một lần. Không chạy Active Scan, không thử trên crAPI, Juice Shop, Mobile Demo hoặc bất kỳ đích thật nào.
- `npm.cmd run typecheck` và `npm.cmd run build` trong `engine/` đạt. **452/452** là kết quả [Z0](PROGRESS.md#z0--xác-minh-newman-sau-tích-hợp-monorepo-ngày-27122026) gồm 441 ca hồi quy và 11 ca `lab-owner`. Z1 không sửa mã nguồn và không chạy lại bộ đó. Các phép thử bên dưới không cộng vào 452.

## 2. Định danh image và khả năng tái lập

| Thuộc tính | Giá trị quan sát tại máy |
|---|---|
| Image | `ghcr.io/zaproxy/zaproxy:stable` |
| ZAP / Java | `2.17.1` / `17.0.21.1` từ `zap.sh -version`. Container khởi động thành công |
| Image ID | `sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c` |
| RepoDigest | `ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c` |
| `Size` | 1.082.959.885 byte, xấp xỉ 1,009 GiB theo inspect. Chưa đo lưu lượng tải hoặc dung lượng đĩa tăng thêm |
| `Created` | `2026-11-29T16:25:32.838029769Z` |
| Nền tảng và tiến trình | `linux/amd64`, user `zap`, UID 1000, thư mục `/zap` |

Digest do pull trả về khớp `RepoDigests`. Trên daemon này, phần SHA-256 của hai trường ID và RepoDigest trùng nhau. Khi triển khai, dùng **tên kho kèm digest** và nền tảng đã duyệt. Các container kiểm chứng đã chạy được bằng digest từ máy cục bộ. Có thể kiểm tra lại phiên bản khi image còn trên máy bằng lệnh sau.

```powershell
docker run --rm --pull=never --platform linux/amd64 --network none ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c zap.sh -version
```

[ZAP cập nhật stable](https://www.zaproxy.org/docs/docker/about/) theo đợt phát hành và tái tạo hàng tháng, kể cả khi chỉ đổi image nền hoặc add-on. Chỉ ghim số phiên bản core vẫn có thể thay đổi rule. [Ghim digest](https://docs.docker.com/reference/cli/docker/image/pull/) và lưu cả danh sách add-on, phiên bản kế hoạch, mẫu báo cáo, định danh fixture. Duyệt lại digest khi cập nhật để nhận bản vá và đối chiếu thay đổi kết quả.

## 3. Tính năng và mức kiểm chứng

`zap.sh -cmd -addonlist` trả mã 0. Các add-on liên quan trong image gồm `automation 0.62.0`, `exim 0.22.0`, `openapi 58.0.0`, `authhelper 0.44.0` (beta), `pscan 0.6.0` (alpha), `pscanrules 79.0.0`, `ascanrules 84.0.0`, `reports 0.46.0`, `spider 0.20.0` và `spiderAjax 23.33.0` (release). Đã đối chiếu trợ giúp CLI, cấu hình mẫu do `-autogenmax` sinh và tài nguyên template trong image. Mức **có sẵn** chỉ xác nhận thành phần và giao diện đã cài.

| Chức năng gốc của ZAP | Bằng chứng Z1 và giới hạn |
|---|---|
| [Passive Scan](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/) | **Đã chạy** trên HTTP đã ghi trong HAR. ZAP phân tích thông điệp nền, AF [chờ hàng đợi](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/automation/) trước khi tạo báo cáo. Không đo độ bao phủ API thật |
| [Active Scan](https://www.zaproxy.org/docs/desktop/start/features/ascan/) | **Có sẵn** qua `ascanrules` và job AF. Có thể tạo lưu lượng và thay đổi trạng thái đích. Không chạy, không thuộc MVP |
| [Baseline Scan](https://www.zaproxy.org/docs/docker/baseline-scan/) | **Có sẵn**, `zap-baseline.py -h` trả 0. Spider mặc định chạy một phút rồi chờ phân tích thụ động. Spider vẫn gửi request. Chưa chạy script trên đích |
| [API Scan](https://www.zaproxy.org/docs/docker/api-scan/) | **Có sẵn**, `zap-api-scan.py -h` trả 0. Nhận mô tả OpenAPI, SOAP hoặc GraphQL. Mặc định chạy Active Scan. Tùy chọn bỏ phần active vẫn có thể phát sinh lưu lượng khi nhập mô tả. Chưa chạy scan |
| [OpenAPI Import](https://www.zaproxy.org/docs/desktop/addons/openapi-support/) | **Đã kiểm tra kế hoạch** chứa job `openapi` và `apiFile` cục bộ. Tài liệu liệt kê Swagger/OpenAPI 1.2, 2.0, 3.0 và 3.1. Chưa thực thi import hay kiểm chứng từng phiên bản |
| [ZAP Daemon API](https://www.zaproxy.org/docs/desktop/start/features/api/) | **Đã gọi** duy nhất thao tác đọc phiên bản qua loopback có xác thực. Chưa thử thao tác điều khiển phiên hoặc điều khiển quét |
| [Automation Framework](https://www.zaproxy.org/docs/desktop/addons/automation-framework/) | **Đã chạy** `-cmd -autorun` với 3 job tuần tự. `-autocheck` nhận ra tên job sai. Không nhận YAML từ người dùng |
| [JSON Report](https://www.zaproxy.org/docs/desktop/addons/report-generation/automation/) | **Đã sinh và đọc** `traditional-json`. Image cũng có [`traditional-json-plus`](https://www.zaproxy.org/docs/desktop/addons/report-generation/templates/) kèm request/response, loại khỏi MVP |
| [Authentication](https://www.zaproxy.org/docs/desktop/addons/automation-framework/authentication/) | **Có sẵn** trường cấu hình xác thực, user và session theo Context, ví dụ HTTP, form, JSON và các hỗ trợ của `authhelper`. Chưa đăng nhập ứng dụng. Khóa API quản trị daemon là cơ chế riêng |
| [Context](https://www.zaproxy.org/docs/desktop/start/features/contexts/) và [Scope](https://www.zaproxy.org/docs/desktop/start/features/scope/) | **Đã nạp** Context chứa origin tổng hợp. Context có thể nhóm URL theo biểu thức chính quy, Scope mặc định rỗng. Chưa kiểm chứng chặn vượt phạm vi trên mạng. Host vẫn phải xác nhận quyền và từng route |

### Kết quả trên dữ liệu tổng hợp

Mỗi lượt tạo một HAR 1.2 có đúng một GET và phản hồi HTTP 200 trên cùng URL giả thuộc miền `.invalid`. Kế hoạch dùng một Context, `failOnError` bật, giới hạn kế hoạch 90 giây, hạn ngoài tiến trình 165 giây. Thứ tự đã chạy là [`import`](https://www.zaproxy.org/docs/desktop/addons/import-export/automation/) kiểu HAR với `sendRequests: false` và `maxMessages: 1` → `passiveScan-wait` tối đa 1 phút → `report` kiểu `traditional-json` với `displayReport: false`. Không có job OpenAPI, spider hay active trong hai lượt này.

| Nội dung phản hồi HAR | Mã thoát AF | Thời gian job chờ | JSON | Site | Alert | Instance |
|---|---:|---:|---:|---:|---:|---:|
| HTML tổng hợp | 0 | 3 giây | 10.425 byte | 1 | 5 | 5 |
| JSON tổng hợp | 0 | 1 giây | 6.782 byte | 1 | 3 | 3 |

Mỗi lượt có một tệp JSON đọc được. Mọi instance đều khớp method và URI đã cho. Hai lượt chứng minh ZAP xử lý được mẫu tĩnh và tạo cảnh báo. Số alert phụ thuộc mẫu và bộ rule, không đại diện cho lỗ hổng đã xác nhận, số endpoint đã kiểm thử hoặc số ca PASS. Mẫu JSON có dùng thêm [`-silent`](https://www.zaproxy.org/docs/desktop/cmdline/) để ngăn yêu cầu nền. Căn cứ cô lập là cấu hình Docker, giao diện mạng và chế độ nhập HAR. Không thu gói tin.

### Chẩn đoán và đối chứng

- **Daemon** chỉ lắng nghe `127.0.0.1:8080` bên trong container. Hai lượt dò `GET /JSON/core/view/version/` thiếu khóa hết thời gian chờ sau khoảng 115 và 207 giây, kể cả khi thêm `-silent`. Trong lượt đối chứng, daemon bắt đầu lắng nghe sau khoảng 16 giây. Yêu cầu chưa xác thực bị ngắt và log API báo thiếu khóa. Cùng endpoint với khóa mặc định của chính phiên trong bộ nhớ trả HTTP 200 và `2.17.1`. Giữ nguyên [yêu cầu khóa API](https://www.zaproxy.org/docs/desktop/ui/dialogs/options/api/), không mở cổng ra Host, không ghi khóa vào tài liệu.
- **OpenAPI** dùng kế hoạch chỉ tham chiếu tệp 3.0.3 tổng hợp có `paths` rỗng. `-autocheck` trả 0, đối chứng đổi tên job thành tên không tồn tại trả 1 kèm thông báo không nhận diện job, đúng dự kiến. Chỉ kiểm tra kế hoạch. Chưa xác minh việc đọc nội dung spec hoặc gửi request.
- **Hostname** trong container `--network none` không phân giải được tên máy cục bộ khi kiểm tra bằng `getent hosts`. Java ghi `UnknownHostException` và `Could not determine local host name` trong cả hai phép đối chứng. Mã thoát của kế hoạch hợp lệ và không hợp lệ vẫn khác nhau. Không bật DNS hay nới mạng. Cần kiểm tra theo từng job, trạng thái kết thúc và tính đầy đủ của báo cáo trước khi công nhận kết quả.

## 4. So sánh các phương án tích hợp

Đánh giá thiết kế dựa trên [hướng dẫn tự động hóa ZAP](https://www.zaproxy.org/docs/automate/), [script Docker](https://www.zaproxy.org/docs/docker/about/), [API](https://www.zaproxy.org/docs/api/) và [AF](https://www.zaproxy.org/docs/desktop/addons/automation-framework/). Z1 chưa triển khai cả ba vào Node.js.

| Tiêu chí | Script đóng gói | Daemon qua API | AF bằng YAML |
|---|---|---|---|
| REST API | API Scan tiện khi có mô tả. Baseline phụ thuộc khả năng tìm URL | Host điều khiển việc nạp, chờ và lấy kết quả theo phiên | Phân tích được thông điệp REST trong HAR, chọn job theo mục tiêu |
| OpenAPI | API Scan nhận tệp hoặc URL, mặc định có active | Host gọi API nhập và theo dõi kết quả | Job [`openapi`](https://www.zaproxy.org/docs/desktop/addons/openapi-support/automation/) nhận `apiFile` hoặc `apiUrl`. Có thể loại hẳn job này |
| Node.js / TypeScript | Gọi một tiến trình, phân loại tham số và exit code | Cần HTTP client, xác thực, chờ sẵn sàng, quản lý trạng thái và xử lý lỗi từng bước | Một tiến trình cho một kế hoạch được duyệt, kiểm tra đầu ra theo schema |
| Target và Scope | Context, user và các cờ cố định. Khó kiểm soát từng lượt phát sinh | Có thể thay đổi Context giữa các bước, phải ngăn trạng thái sót từ phiên khác | Host chốt Context và danh sách job trước khi chạy. Dễ giới hạn MVP vào dữ liệu đã có |
| Docker Isolation | Container dùng một lần, các luồng scan thông thường cần đường đến đích | Cần kênh điều khiển được bảo vệ và cách ly giữa các phiên | Dùng được `--network none` với HAR. Không cần công bố API quản trị |
| Timeout và tài nguyên | `-T` giới hạn thời gian chờ khởi động và thụ động. Cần hạn tổng ở Host | Đặt hạn từng thao tác, xử lý treo, hủy cả phiên | Đặt hạn kế hoạch và job, thêm hạn cứng của Host. Cả ba cần giới hạn CPU, RAM, PID và dung lượng |
| Authentication | Context và user có sẵn qua script | Quản lý riêng khóa daemon, người dùng đích và phiên đăng nhập | [Environment](https://www.zaproxy.org/docs/desktop/addons/automation-framework/environment/) mô tả Context và user. MVP không đưa thông tin đăng nhập vào plan |
| JSON | Tùy chọn `-J` xuất báo cáo | Đọc JSON từ API, cần phân trang hoặc chờ báo cáo tùy endpoint | Job `report` ghi tệp xác định trước, đã đọc thành công hai mẫu |
| Cleanup | Thu tệp và xóa container cùng dữ liệu tạm | Dừng phiên, đóng kênh, xử lý daemon treo và dữ liệu tồn dư | Chờ tiến trình kết thúc, thu tệp trong giới hạn và xác minh xóa tài nguyên từng phiên |
| Bảo trì | Ít mã cho luồng chuẩn, ít lựa chọn khi cần đổi thứ tự | Phức tạp nhất, phù hợp khi cần tương tác lúc chạy | Ít mã điều phối, cần kiểm soát phiên bản YAML, add-on và schema báo cáo |

**Mã thoát có nghĩa khác nhau.** [API Scan](https://www.zaproxy.org/docs/docker/api-scan/) và [Baseline](https://www.zaproxy.org/docs/docker/baseline-scan/) phân biệt 0 thành công, 1 có FAIL, 2 có WARN và không FAIL, 3 lỗi khác. AF chạy `-cmd -autorun` mặc định dùng 0 thành công, 1 lỗi, 2 cảnh báo kế hoạch, có thể thay đổi bằng job `exitStatus`. HTTP 200 của daemon chỉ xác nhận thao tác tương ứng. Hai lượt AF ở trên đều trả 0 dù báo cáo có alert.

## 5. Lựa chọn đề xuất

**Chọn AF và một container dùng một lần cho mỗi phiên.** Đây là phương án đã chứng minh được đường đi từ HTTP lưu sẵn đến JSON với mạng ngoài bị chặn. ZAP cung cấp bộ nhập, bộ phân tích thụ động, rule, hàng đợi và mẫu báo cáo. Node.js chỉ cần xác minh quyền, chuẩn bị dữ liệu, quản lý container và kiểm tra kết quả. Không cần duy trì daemon dùng chung hoặc cài thêm trình quét trong TypeScript.

Giữ kế hoạch trong quyền kiểm soát của Host, chỉ cho phép ba job đã thử và các giá trị tường minh. Không nhận nội dung YAML, tham số CLI, URL, đường dẫn hay script do client cung cấp. Nếu mục tiêu sau này là kiểm thử trực tiếp từ OpenAPI, phải duyệt lại mô hình mạng và quyền thực thi trước. [Job OpenAPI có thể đi theo redirect](https://www.zaproxy.org/docs/desktop/addons/openapi-support/automation/) và `maxMessages` chỉ là giới hạn mềm trong trường hợp này.

## 6. Tái sử dụng Newman Engine

Đây là đối chiếu tĩnh với nhánh hiện tại. Chưa có bằng chứng các thành phần Newman đã chạy với ZAP.

| Thành phần và căn cứ | Mức tái sử dụng | Ranh giới cho ZAP |
|---|---|---|
| [Execution Contract](../src/types/execution.types.ts) | **Dùng trực tiếp một phần** | Dùng `ExecutionStatus` gồm `COMPLETED`, `FAILED`, `INCOMPLETE` và quy ước ID do Host cấp. `ExecutionResult` có generic nhưng gắn với request, thời gian HTTP và assertion. Cần kiểu kết quả có findings và trạng thái xử lý dữ liệu |
| [Target Validator](../src/validators/target.validator.ts), [kiểu Target](../src/types/target.types.ts) | **Dùng trực tiếp với đúng hợp đồng** | `validateTarget` đối chiếu project, Target, origin, tham chiếu và revision với nguồn tin cậy. Không tự cấp quyền phân tích HAR. Cần liên kết fixture và chủ thể đã duyệt |
| [Scope Validator](../src/validators/scope.validator.ts), [Scope Policy Validator](../src/validators/scope-policy.validator.ts) | **Cần mở rộng phần đầu vào và chính sách** | `validateScope` chỉ lọc sơ bộ origin, method và tiền tố path. Tách từng entry HAR để so khớp đúng cặp method và path. Dùng `validateScopePolicy` khi thỏa schema, quyền chủ thể, thời hạn và giới hạn hiện có. Không tự đổi giới hạn Newman sang giới hạn xử lý tệp |
| [Giới hạn JSON](../src/validators/input-limits.ts) | **Dùng trực tiếp khi phù hợp** | `strictBoundedJson` giới hạn cấu trúc chung. Cần chặn số byte trước parse và giới hạn riêng số entry, alert, instance, độ dài trường và tổng đầu ra |
| [Docker Isolation](../compose.yaml), [docker-project](../src/isolation/docker-project.ts), [withProject](../src/isolation/execution.ts) | **Cần cấu hình và kiểm tra riêng** | Giữ nguyên nguyên tắc xác minh container, cách ly, thu hồi tài nguyên trong mọi nhánh lỗi. Các hàm hiện kiểm tra dịch vụ, volume và tiến trình của dự án Newman. ZAP cần image, user, vùng ghi và ngân sách JVM riêng |
| [Result Normalizer](../src/normalizers/newman.normalizer.ts) | **Viết riêng** | `normalizeNewmanResult` xử lý Newman execution, assertion và quyết định Gateway. Bộ đọc ZAP phải hiểu site, alert, instance, risk và confidence |
| [Result Sanitizer](../src/sanitizers/result.sanitizer.ts) | **Schema riêng** | `sanitizeResult` chỉ chấp nhận `NEWMAN`, đối chiếu các bộ đếm và áp giới hạn 128 KiB. Giữ cách dựng bản sao theo danh sách trường cho phép, kiểm tra tính nhất quán và ngừng xuất khi lỗi. Không nới schema hiện tại |
| [Execution Service](../src/services/execution.service.ts) | **Cần mở rộng khi được duyệt** | Schema khóa `NEWMAN`, đường chạy gắn `runNewman` và `runNewmanTcpV2`. Có thể giữ quy tắc cấp UUID, một phiên dùng chung, hủy, timeout và giữ chỗ đến hết cleanup. Chưa có cơ chế chọn ZAP |
| [Runtime Authorization](../src/services/runtime-authorization.ts), [Runtime Gateway](../src/isolation/runtime-gateway.ts) | **Không phù hợp để dùng nguyên trạng** | `isRouteOnlyPlan`, `createControlledIngress` và [hợp đồng runtime](TARGET-CONTRACT.md) ràng buộc lượt, thứ tự, kênh và bằng chứng. Không có bằng chứng ZAP đáp ứng giao thức này. MVP ngoại tuyến không cần chuyển tiếp, không cấp đường mạng thay thế |

### Khác biệt dữ liệu cần giải quyết trước khi nối hệ thống

Trong hai báo cáo `traditional-json`, mảng cảnh báo nằm ở `site[].alerts[]`. Mỗi alert có `pluginid`, `alertRef`, `riskcode`, `riskdesc`, `confidence` và `instances[]`. Mỗi instance có thể chứa `method`, `uri`, `param`, `attack` và `evidence`. Không lưu nguyên các trường này vào log hoặc trả nguyên văn cho Portal.

- [Bộ chuẩn hóa KPI](../../kpi-evaluation/scripts/normalize_results.py) dòng 5–15 nhận dữ liệu đã có `scan` và `findings`, hoặc đọc `alerts` cấp gốc/danh sách cùng `pluginId` và `risk`. Đối chiếu mã cho thấy đưa thẳng object có `site` vào sẽ tạo danh sách findings rỗng. Chưa chạy KPI. Cần kiểm thử ánh xạ và đối chiếu số lượng trước khi công bố.
- [Hợp đồng báo cáo chung](../../shared/report.ts) yêu cầu `rule_id` bắt đầu bằng chữ thường, category xác định, severity thuộc `CRITICAL/HIGH/MEDIUM/LOW` và kết quả `PASS/FAIL/ERROR/SKIPPED`. Chưa có quy ước cho Informational, độ tin cậy hoặc alert chưa xác minh. Giữ mức gốc, không tự nâng mức, gán category thiếu căn cứ hoặc đổi cảnh báo thành FAIL.
- `alert` có thể có nhiều instance. Phân biệt số nhóm cảnh báo, số lần xuất hiện và số finding sau ánh xạ. Không lấy số nhóm làm số request đã xử lý. Báo cáo không đủ dữ liệu đối chiếu phải được nhận diện riêng.

## 7. Phạm vi MVP đề xuất

Mục tiêu là phân tích thụ động một tập thông điệp REST tổng hợp đã ghi sẵn, không cần ứng dụng đích hoạt động. Đây là đề xuất thiết kế trong `engine/`, chưa bổ sung module hoặc endpoint.

| Phần | Phạm vi |
|---|---|
| Đầu vào | Tham chiếu Target và Scope có revision, mã fixture tổng hợp do Host quản lý, định danh nội dung đã duyệt. Bắt đầu bằng HAR 1.2, một origin, một GET và phản hồi JSON, không query, credential, cookie, dữ liệu cá nhân hoặc tham chiếu ngoài |
| Thẩm quyền | Host xác định chủ thể, nguồn duyệt, ID phiên và ngân sách. Xác minh hiệu lực, ràng buộc đúng dữ liệu với Target, kiểm tra từng method, origin và path trước xử lý. Bác cả lô nếu có điểm sai hoặc mơ hồ |
| Thực thi | Một container được ghim digest, user không đặc quyền, không mạng ngoài, không port hoặc Docker socket. Chỉ đọc đầu vào đã duyệt, ghi vào vùng tạm riêng có hạn mức. Dùng `-silent` và AF theo kế hoạch cố định. Host kiểm soát hạn cứng kể cả khởi động và thu dọn |
| ZAP cung cấp | Nhập HAR không phát lại, bộ rule thụ động, chờ xử lý, xuất JSON. Dùng trực tiếp add-on chính thức, không viết lại scanner hay rule |
| Node.js / TypeScript cần có | Kiểu dữ liệu phiên, xác minh fixture và quyền, chọn kế hoạch tĩnh, điều phối Docker, theo dõi kết thúc và cleanup, bộ đọc báo cáo, chuẩn hóa và lọc kết quả. Tận dụng các thư mục `src/types`, `src/validators`, `src/isolation`, `src/runners`, `src/normalizers` và `src/sanitizers` hiện có |
| Đầu ra nội bộ | `executionId`, `engine` bằng `ZAP`, trạng thái, thời lượng, phiên bản, số thông điệp đã xác minh, số alert và instance, findings đã lọc, mã lỗi hữu hạn và tình trạng cleanup. Mỗi finding chỉ giữ định danh rule đã kiểm tra, mức rủi ro, độ tin cậy, method, mã route đã duyệt và số lần xuất hiện |
| Ngoài MVP | Active Scan, Baseline/API Scan trên mạng, spider, phát lại HAR, OpenAPI runtime, đăng nhập đích, daemon thường trực, dữ liệu cá nhân, tùy biến YAML/script, kết nối Portal, DB, Kiwi hoặc KPI thật. Chưa đánh giá logic phân quyền nghiệp vụ hoặc độ bao phủ toàn API |

**Điều kiện kết luận phiên.** Chỉ đề xuất `COMPLETED` khi đủ bằng chứng xử lý đúng fixture, hàng đợi kết thúc, kết quả nhất quán, lọc thành công và cleanup được xác minh. Lỗi khởi động hoặc thực thi xác định dẫn tới `FAILED`. Khi thiếu bằng chứng xử lý, dữ liệu mâu thuẫn hay báo cáo bị cắt, dùng `INCOMPLETE` và không xuất findings chưa được xác minh. Phân biệt từ chối trước thực thi với trạng thái phiên. Số cảnh báo bằng 0 tự nó không chứng minh dữ liệu đã được xử lý hay hệ thống an toàn.

## 8. Rủi ro và giới hạn bảo mật

| Rủi ro | Kiểm soát cần giữ hoặc kiểm chứng |
|---|---|
| Vượt phạm vi từ nguồn dữ liệu, URL, redirect, import hay job mới | Chỉ tiếp nhận fixture được duyệt, không phát lại. Cấm tải tài liệu bên ngoài và kiểm tra cấu hình Docker trước khi chạy. Context, `-silent` và `maxMessages` riêng lẻ không bảo đảm cách ly |
| Rò rỉ qua HAR, log hoặc báo cáo | Không chuyển khóa, cookie, header, body, query, URI thô, bằng chứng, lỗi gốc hay trường tự do ra ngoài. Loại tệp tạm sau xử lý. Không chọn mẫu kèm thông điệp đầy đủ |
| Hết tài nguyên hoặc treo JVM | Giới hạn dung lượng, độ sâu JSON, CPU, RAM, PID và thời hạn từng bước. Hạn AF và thời gian chờ thụ động dùng đơn vị khác nhau. Kiểm chứng hủy khi bị treo và thu dọn sau khi mất client |
| Kết quả sai do thiếu thông điệp, đổi template, rule hoặc lỗi hostname | Ghim phiên bản, xác minh schema, đối chiếu số lượng và trạng thái các job. Cần bằng chứng xử lý độc lập với số alert, nhất là fixture không sinh cảnh báo. Không bỏ qua lỗi chung chỉ dựa vào exit code |
| Trạng thái tồn dư hoặc truy cập trái phép | Container riêng theo phiên, không publish API. Duy trì khóa xác thực mặc định khi kiểm tra quản trị. Xác minh tài nguyên theo phiên trước khi nhả chỗ, khóa phiên kế tiếp nếu `CLEANUP_FAILED` theo [AGENTS.md](../AGENTS.md) |

## 9. Công việc đề nghị cho Z2, chờ phê duyệt

1. Chốt hợp đồng nội bộ của phiên ngoại tuyến, nguồn duyệt fixture và quyền xử lý dữ liệu. Phân biệt quyền đọc HAR với quyền gửi lưu lượng. Chốt quy tắc từ chối khi sai origin, method, path, revision, nội dung hoặc thời hạn.
2. Chốt mẫu AF ba job, digest, các add-on cần thiết, quyền đọc/ghi tối thiểu và hạn mức. Xác định cách kiểm chứng số entry được nhập và hàng đợi đã xử lý xong, kể cả khi không có alert. Kiểm tra ảnh hưởng của lỗi hostname trong mạng cô lập.
3. Thống nhất ánh xạ `site → alerts → instances`, mức Informational, confidence và quy tắc nhóm. Xác định phần tương thích với báo cáo chung và KPI, cách xử lý dữ liệu thiếu hoặc schema lạ. Không tự chuyển alert thành kết luận lỗ hổng.
4. Đề nghị bộ kiểm tra trên dữ liệu tổng hợp gồm mẫu dương, mẫu không sinh cảnh báo, nhiều instance, sai Scope, dữ liệu nhạy cảm giả, JSON lỗi hoặc quá lớn, thiếu báo cáo, timeout và cleanup thất bại. Xác nhận không có mạng ngoài, không có trường thô trong đầu ra và không để lại tài nguyên.
5. Chỉ xem xét ghép vào Service sau khi thống nhất hợp đồng và chứng minh cách ly. Bảo toàn hành vi Newman. Quyền chạy Z2, mở mạng, thử đích thật và thay đổi API chưa được cấp trong Z1.

## 10. Nguồn chính thức

Tra cứu cho Z1 ngày 27/12/2026. Tài liệu trực tuyến mô tả sản phẩm. Bảng ở mục 3 giới hạn kết luận theo đúng image đã thử.

- **Phân phối và CLI** · [ZAP Docker User Guide](https://www.zaproxy.org/docs/docker/about/), [Command Line](https://www.zaproxy.org/docs/desktop/cmdline/), [Docker pull theo digest](https://docs.docker.com/reference/cli/docker/image/pull/), [Docker network none](https://docs.docker.com/engine/network/drivers/none/).
- **Phương án vận hành** · [Automate ZAP](https://www.zaproxy.org/docs/automate/), [Baseline Scan](https://www.zaproxy.org/docs/docker/baseline-scan/), [API Scan](https://www.zaproxy.org/docs/docker/api-scan/), [API Reference](https://www.zaproxy.org/docs/api/), [API Options](https://www.zaproxy.org/docs/desktop/ui/dialogs/options/api/).
- **Kế hoạch và dữ liệu** · [Automation Framework](https://www.zaproxy.org/docs/desktop/addons/automation-framework/), [Import/Export](https://www.zaproxy.org/docs/desktop/addons/import-export/automation/), [Passive Scanner](https://www.zaproxy.org/docs/desktop/addons/passive-scanner/automation/), [OpenAPI](https://www.zaproxy.org/docs/desktop/addons/openapi-support/automation/), [Report Templates](https://www.zaproxy.org/docs/desktop/addons/report-generation/templates/).
- **Quyền và phạm vi** · [Context](https://www.zaproxy.org/docs/desktop/start/features/contexts/), [Scope](https://www.zaproxy.org/docs/desktop/start/features/scope/), [Authentication](https://www.zaproxy.org/docs/desktop/addons/automation-framework/authentication/), [Active Scan](https://www.zaproxy.org/docs/desktop/start/features/ascan/).
