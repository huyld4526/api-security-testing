# Local Lab crAPI · hồ sơ và quy trình vận hành

**G10.10 đạt ngày 21/12/2026. Vé R3 đã tiêu thụ.** Không chạy lại `run`, không gia hạn, không cấp thêm vé cho đợt này. Các lệnh cấp và sử dụng vé bên dưới lưu lại quy trình đã thực hiện.

### Kết quả phiên R3

- Chủ lab cấp R3 với Target Revision 1. Scope từ 06:16:36.636 đến 06:46:36.636 UTC và Grant từ 06:18:36.636 đến 06:43:36.636 UTC ngày 21/12/2026.
- Token Windows thường, chính sách `Restricted`. Lúc 06:18:37.804 UTC bắt đầu `check`, kết quả `APPROVAL_AND_PLAN_VALID`. Lúc 06:18:39.015 UTC bắt đầu `run`, Grant còn 24 phút 57 giây trước khi lập lại plan. Engine kiểm tra lại ngưỡng 120 giây khi claim.
- Đúng một GET /health qua Gateway v2 và Connector Unix. [Bộ đối chiếu](../src/services/lab-receiver.ts) xác minh log riêng từ rỗng thành đúng một dòng HTTP 200 trong cửa sổ đo, cùng instance, socket và inode log. Đã dừng Gateway trước lần đọc cuối. CLI chỉ xuất kết quả sau cleanup.
- Trước và sau phiên có 0 container, 0 volume và 0 network thử nghiệm `vnpt-g`. Dùng lại kết quả sau cho G10.11, không cộng phiên thật vào số ca mock.

```json
{"requests":1,"httpStatus":200,"assertion":"PASSED","evidence":"MATCH"}
```

## Điều kiện vận hành

Chủ lab cần có quyền quản trị tách biệt, kiểm tra đồng hồ máy và xem lại [công cụ cấp quyền C#](../tools/approve-local-lab.cs) trong môi trường tin cậy. Cùng tài khoản Windows dùng token nâng quyền để cấp và token thường để chạy. Tách ở mức ACL và token của tiến trình. Quản trị viên, Windows, Docker daemon cục bộ, mã Engine đã kiểm tra và image ghim thuộc miền tin cậy. Mô hình này không chống lại quản trị viên độc hại. Nếu cần tách hai người, nguồn danh tính tập trung hoặc chữ ký độc lập, cần phê duyệt mô hình mới.

Chỉ dùng **một instance web tạm** từ đúng digest crAPI có trên máy, trong project Compose riêng của Engine. [Override](../compose.lab.yaml) lấy nguyên block HTTP **từ image**, không viết lại phản hồi. Chỉ bật handler đã duyệt trên listener Unix. Không khởi động hay đổi cấu hình project `docker` hiện có. Bằng chứng chỉ xác nhận kết nối tới handler sức khỏe của web trong instance này. Không chứng minh truy cập stack đang triển khai, API nghiệp vụ hoặc mạng TCP. Nếu cần đúng container đã có sẵn, dừng và duyệt lại. Không dùng cổng publish hoặc tự chuyển sang bridge.

### Kiểm tra độc lập trong Git Bash

Từ thư mục dự án, dùng Windows với Docker Linux cục bộ và image đã có trên máy. Cấu hình ghim cả digest, SHA-256 template, lệnh khởi động và healthcheck không HTTP. Nếu cấu hình khác, dừng để xem xét bản thay đổi.

```bash
npm run typecheck && npm run build && npm run docker:build
node dist/local-lab.js config
npm run test:suite -- local-lab
npm run test:suite -- lab-transport
```

`config` chỉ đối chiếu cấu hình Compose và metadata image. `local-lab` dùng dữ liệu tổng hợp trong bộ nhớ. `lab-transport` dùng đầu nhận HTTP tổng hợp trên tmpfs của một container Engine không mạng. Không chạy web thật.

### Kiểm tra Windows trước khi cấp quyền

Chạy `npm.cmd run test:suite -- lab-owner` bằng tài khoản thường trên Windows. Bộ 11 ca độc lập với `test:all`. [Fixture](../tests/fixtures/lab-windows.ts) đặt tệp dưới thư mục tạm riêng, dùng dữ liệu tổng hợp của C# với danh tính giả và các mốc UTC từ năm 2000–2001. Không nạp hồ sơ trên máy. Không chạy CLI lab, Docker hoặc lệnh cấp quyền thật.

| Ca | Bằng chứng cần có |
|---|---|
| TC-LO-01–07 | C# biên dịch, hợp đồng và ACL đúng, token thường không thể cấp hoặc thu hồi, chặn sai vé, thiếu tệp, sai hạn, tranh chấp và cấp trùng |
| TC-LO-08 | Từ chối owner sai, quyền ghi dư và mã vé sai. Đọc bằng `check` giữ nguyên vé. Không chấp nhận `current` trước khi tiêu thụ. Kiểm tra cả dấu nội dung, chỉ mục và ngân sách 119.999 ms. Mọi lỗi trước khi lấy vé đều phải giữ tệp |
| TC-LO-09 | Hai tiến trình PowerShell tranh cùng một tệp khi còn đúng 120.000 ms. Chỉ một `claim` thành công, `DeleteOnClose` xóa vé tổng hợp, sử dụng lại bị chặn |
| TC-LO-10 | Qua `check`, lập plan và kích hoạt. Mất bản duyệt trước VERIFY phải từ chối |
| TC-LO-11 | Đọc lại quyền khi kích hoạt và khi xét request. Không còn ngân sách tại hạn Grant |

Các ca 08–11 dùng đoạn PowerShell lấy từ [bộ đọc](../src/services/local-approval.ts). Bản kiểm thử thay đường dẫn gốc bằng thư mục tạm. Ca 08 giữ điều kiện owner Administrators để chứng minh bị từ chối trước khi dùng owner tài khoản thường cho fixture. Giữ kiểm tra ACE, quyền ghi và xử lý FileStream. Parser từ chối ghép danh tính thật với dữ liệu giả. Các bước dương dùng danh tính và thời gian tổng hợp khi gọi validator. Phiên R3 ở trên đã kiểm chứng riêng đường chạy thật với ACL của Administrators và biên nhận web.

### Rà soát đường thực thi hiện tại

| Điểm kiểm tra | Hành vi và giới hạn |
|---|---|
| [Nguồn quyền Windows](../src/services/local-approval.ts) | Kiểm tra token thường, chủ sở hữu, ACE, quyền ghi, đường dẫn, danh tính, mã vé, revision và thời gian. `check` lập kế hoạch ngoại tuyến. `run` lập lại kế hoạch từ nguồn hiện hành. CLI chỉ xuất mã lỗi cố định. |
| [Lập kế hoạch](../src/services/execution-plan.ts) | Kiểm tra bản duyệt, Subject Grant, tuyến chính xác, hạn mức và số thời gian còn lại. Plan gốc bất biến chỉ chứa một GET không query hoặc payload. |
| [Giữ chỗ](../src/services/runtime-session.ts) | Host kiểm tra cấu hình, đối chiếu lại hồ sơ đã lập plan rồi gọi `claim`. Khóa độc quyền `approval.json` xuyên suốt. Đọc mã vé với `FileShare.None`, kiểm tra chủ thể, chỉ mục, dấu hồ sơ và ngân sách trước khi mở `ticket` với `DeleteOnClose`. Lỗi sau điểm này có thể mất lượt kể cả khi Docker chưa sẵn sàng. |
| [Kênh điều khiển](../src/services/docker-channel.ts) và [quyền runtime](../src/services/runtime-authorization.ts) | Xác minh instance Gateway, tiến trình, socket, phiên và thông điệp. Đọc lại quyền khi kích hoạt và trước DECISION. Thời gian kiểm tra quyền cho request nằm trong hạn request. |
| [Newman](../src/isolation/newman-v2.ts), [Adapter](../src/isolation/newman-v2-adapter.ts) và [Gateway](../src/isolation/runtime-forwarding.ts) | Worker chỉ chạy một item và assertion do Engine tạo. Đối chiếu header, dữ liệu đến FIN, thứ tự và quyết định một lần. [Connector](../src/isolation/target-connector.ts) chỉ gửi qua socket đã ghim, không theo redirect hoặc thử lại. |
| [Biên nhận](../src/services/lab-receiver.ts) và [cleanup](../src/isolation/execution.ts) | Log bắt đầu rỗng, kết thúc đúng một dòng khớp trên cùng instance và inode. Dừng Gateway trước khi đối chiếu. Chỉ trả kết quả đã chuẩn hóa và lọc sau khi dọn project và kiểm tra tài nguyên. Thiếu bằng chứng thì dừng. |

### Hợp đồng cấp quyền từ R3

- T là UTC lúc chủ lab xác nhận. Scope có hiệu lực từ T đến trước T+30 phút, Grant từ T+2 đến trước T+27 phút. Host và Gateway cùng yêu cầu Scope 30 phút. `check` và `claim` yêu cầu Grant còn **ít nhất 120 giây**. Hãy bắt đầu ngay sau T+2, tránh sát T+25. Khoảng dự phòng tính cả khởi động Compose (chờ tối đa 45 giây). Giữ nguyên timeout 10 giây cho request và 25 giây cho execution.
- Chỉ chuyển từ R2 nguyên gốc (15 phút, Grant T+2 đến T+12) hoặc bản hiện hành từ R3 trở đi. Cả hai hạn phải kết thúc, cùng chủ thể, Target 1, chưa thu hồi, vé còn nguyên. Không dùng R1 hoặc R2 để chạy. Không cấp phiên mới sau khi tiêu thụ vé.
- Thư mục gốc bắt buộc có dãy `archive-1` tới `archive-(N-1)` liên tục và duy nhất `scope-N`. Không chọn số lớn nhất. N là số thập phân từ 3 đến 9999, không có số 0 thừa. Chỉ mục `scope-N/current` chứa `N:sha256` với SHA-256 hex thường của toàn bộ byte UTF-8 trong `approval.json`, bao gồm định danh, quyền, giờ và mã vé. Cả hai chỉ cho Engine đọc. DACL và owner bảo vệ nguồn, SHA-256 để đối chiếu nội dung, không phải chữ ký.
- Công cụ kiểm tra lịch sử, khóa các tệp hiện hành, bỏ quyền đọc và DELETE của tài khoản thường rồi chuyển nguyên thư mục sang kho chỉ Administrators và SYSTEM truy cập. UUID mới, hồ sơ và chỉ mục phát hành cùng nhau bằng đổi tên trong thư mục cha. Nếu chuyển dở, sai ACL, thiếu tệp, có thêm tệp hoặc tranh chấp, dừng để chủ lab kiểm tra. Không tự dọn, phục hồi, chọn bản cũ hoặc thử lại.
- Engine không mở kho. Dấu của hồ sơ đã lập plan được gửi tới tiến trình kiểm tra qua stdin riêng khi claim. Khóa hồ sơ ngăn các tiến trình cùng lấy vé. Tài khoản thường không thể ghi hoặc tạo tệp thay thế. Đối chiếu lại đúng dấu khi kích hoạt và VERIFY. Không áp ngưỡng 120 giây lần nữa khi chạy, vẫn kiểm tra thời hạn thực và quyền hiện hành.

### Điều kiện trước khi renew

Chỉ chủ lab cấp vé trong **phiên quản trị** của cùng tài khoản Windows sau khi kiểm tra đồng hồ và công cụ cấp quyền. Không chạy npm, Engine hoặc mã do Portal cung cấp với quyền quản trị.

Trên máy này, cả năm scope đều là `Undefined` và chính sách hiệu lực là `Restricted`. Theo [Microsoft Learn](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_execution_policies?view=powershell-5.1), chính sách này chặn mọi tệp script PowerShell, kể cả tệp đã ký. Quyền Administrator không thay đổi kết luận này. Không hạ chính sách, không nạp nội dung tệp để thực thi gián tiếp. Kiểm tra trước khi cấp bằng các lệnh chỉ đọc sau.

```powershell
Get-ExecutionPolicy
Get-ExecutionPolicy -List
[DateTime]::UtcNow.ToString('o')
Test-Path -LiteralPath (Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'VNPT-N52')
```

Kết quả `Test-Path` phải là `True`. Dừng nếu hồ sơ cũ thiếu, đã thu hồi, đã dùng, chưa hết hạn hoặc có bất kỳ trạng thái chưa rõ nào. Không dùng công cụ PowerShell cũ. Bản này từ chối `issue`. Chỉ chủ lab có quyền `renew` hoặc `revoke`.

### Cấp vé bằng C# khi Windows giữ Restricted

Chỉ chủ lab thao tác phần này sau khi đọc [mã công cụ](../tools/approve-local-lab.cs). Dùng **Windows PowerShell 5.1 64-bit, Run as administrator** bằng cùng tài khoản sẽ chạy Engine ở quyền thường. Không chạy VS Code, Engine, npm, Docker hay các bước test bằng Administrator. Nếu chính sách tổ chức không cho biên dịch hoặc chạy chương trình này thì dừng. Công cụ dùng .NET Framework trên máy, không gọi PowerShell hay thay Execution Policy.

**1. Chuẩn bị trước khi cấp.** Chỉ lưu để đối chiếu lần chuyển R2 → R3 đã hoàn tất. Kiểm tra Docker Linux cục bộ sẵn sàng, `node dist/local-lab.js config` đạt `LAB_CONFIG_VALID` và cả `lab-owner` lẫn `local-lab` đạt. Không khởi động stack crAPI. Dừng nếu cấu hình lỗi. Kiểm tra UTC, tài khoản, phạm vi và mã nguồn trước khi biên dịch.

```powershell
Set-Location -LiteralPath 'D:\Học Kì Doanh Nghiệp\api-security-testing\api-security-testing-engine'
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath '.\tools\approve-local-lab.cs').Path
$expected = '6251DCD6AE5211BD795A48DC60E630377B427371ED5C10B7402AAF870029B383'
if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne $expected) { throw 'SOURCE_MISMATCH' }
$fw = [Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
$compiler = Join-Path $fw 'csc.exe'
$bin = Join-Path $env:ProgramFiles ('VNPT-N52-Owner-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $bin -ErrorAction Stop
Copy-Item -LiteralPath $source -Destination (Join-Path $bin 'LabOwner.cs') -ErrorAction Stop
Set-Location -LiteralPath $bin
if ((Get-FileHash -LiteralPath '.\LabOwner.cs' -Algorithm SHA256).Hash -ne $expected) { throw 'COPY_MISMATCH' }
& $compiler /nologo /noconfig /warnaserror+ "/r:$($fw)System.dll" "/r:$($fw)System.Web.Extensions.dll" /out:LabOwner.exe LabOwner.cs
if ($LASTEXITCODE -ne 0) { throw 'BUILD_FAILED' }
Write-Output "OWNER_BUILD_OK $bin"
```

Dừng khi có lỗi. Mã SHA-256 đối chiếu đúng bản nguồn đã kiểm tra trong workspace này, kể cả xuống dòng. Xác minh mã qua kênh bàn giao tin cậy. Nếu khác thì đối chiếu lại nguồn đã xem xét, không tự thay bằng hash của tệp bất kỳ. Chỉ dùng bản biên dịch trong thư mục quản trị vừa tạo. Không lấy tệp EXE từ repo, `dist` hoặc thư mục người dùng.

**2. Phát hành duy nhất.** Chỉ sau `OWNER_BUILD_OK`, trong cùng cửa sổ quản trị ở thư mục `$bin` chạy lệnh sau.

```powershell
.\LabOwner.exe renew
```

Đọc lại phạm vi trên màn hình. Chỉ chính chủ lab nhập **`RENEW R3 ONE GET`** khi màn hình hiển thị chuyển Scope 2 sang 3 và chủ lab đồng ý cho một phiên, một GET, chỉ handler /health trên instance tạm và HTTP 200. Công cụ dùng thời điểm UTC lúc xác nhận. Không nhận đường dẫn, SID, URL, tham số thời gian hay dữ liệu xác nhận từ stdin được chuyển hướng. Chỉ `RENEWED` cùng hai cửa sổ UTC là dấu hiệu phát hành thành công.

**3. Bàn giao.** Nếu đang làm cùng Codex, báo ngay `RENEWED` và hai mốc Grant UTC, không gửi file, SID, mã vé hoặc ảnh chụp hồ sơ. Để một bên duy nhất chạy Engine từ terminal thường, không tự chạy thêm. Grant bắt đầu sau 2 phút và kết thúc sau 27 phút tính từ lúc cấp. Nếu lỗi, dừng, chỉ báo mã lỗi. Không thử lại, xóa hoặc tự chuyển thư mục `VNPT-N52.pending-*` thành hồ sơ.

**Thu hồi khẩn cấp.** Chủ lab mở lại chính thư mục quản trị của bản mới đã ghi ở `OWNER_BUILD_OK`, chạy `.\LabOwner.exe revoke` và xác nhận `REVOKE`. Hành động này chuyển `scope-N\approval.json` thành `revoked.json` trong cùng thư mục. Lần đọc tiếp theo bị từ chối. Không thể thu hồi byte đã gửi. Giữ công cụ quản trị đến khi xong đối chiếu. Không đưa EXE hay hồ sơ vào Git.

### Thực thi duy nhất và đối chiếu

**Lệnh đã chạy một lần cho R3, không thực thi lại.** Dùng **terminal thường**, trong Grant và còn ít nhất 120 giây trước claim. Chỉ thực hiện sau khi chủ lab cấp vé thật. Không cho phép tham số chọn đích hay Collection.

```bash
node dist/local-lab.js check && node dist/local-lab.js run
```

`check` xác minh ACL, hồ sơ, thời hạn và tạo thử plan ngoại tuyến. `run` tự kiểm tra lại. Chỉ chấp nhận kết quả cuối gồm `requests=1`, `httpStatus=200`, `assertion=PASSED`, `evidence=MATCH` sau cleanup. Mọi mã lỗi đều chặn nghiệm thu. Không dùng output CLI làm REST response. Hồi quy cuối G10.11 dùng lại đúng kết quả của phiên duy nhất và chạy `npm run test:all` trên mock. Không thêm phiên lab.

### Mã dừng an toàn

| Mã | Điểm cần kiểm tra |
|---|---|
| `OWNER_PRECHECK_FAILED`, `OWNER_HISTORY_INVALID`, `OWNER_LAYOUT_INVALID` | Quyền quản trị, ACL, thứ tự và cấu trúc kho |
| `OWNER_LOCK_FAILED`, `OWNER_RECORD_INVALID` | Tranh chấp, trạng thái, tính nhất quán hoặc hạn bản cũ |
| `OWNER_ARCHIVE_FAILED`, `OWNER_STAGE_FAILED`, `OWNER_PUBLISH_FAILED`, `OWNER_REVOKE_FAILED` | Chủ lab kiểm tra trạng thái chuyển đổi, không tự chạy lại |
| `LAB_ACL`, `LAB_LAYOUT`, `LAB_INDEX`, `LAB_APPROVAL`, `LAB_READ` | Quyền Windows, thư mục, dấu nội dung, hồ sơ, thao tác đọc |
| `LAB_GRANT`, `LAB_BUDGET`, `LAB_TICKET`, `LAB_LOCK` | Hiệu lực, ngân sách, mã vé, khóa độc quyền |
| `LAB_PLAN`, `LAB_CONFIG`, `LAB_START` | Lập plan, kiểm tra cấu hình hoặc khởi động project |
| `LAB_RECEIVER`, `LAB_RUNTIME`, `LAB_EVIDENCE`, `LAB_RESULT` | Mốc nhận ban đầu, phiên thực thi, đối chiếu log, lọc kết quả |
| `CLEANUP_FAILED`, `LAB_INCOMPLETE` | Dọn tài nguyên thất bại hoặc lỗi chưa phân loại |

Mã chỉ xác định bước cần kiểm tra. Không suy ra vé còn dùng được từ mã lỗi. Nếu có lỗi, dừng, không gửi thêm GET.

```text
Chủ lab → hồ sơ Windows → Engine Host ↔ Docker Exec đã xác thực
                              │                   │
Newman → Adapter → edge.sock → Gateway v2 → Connector Unix → lab.sock → crapi-web
                              │                                          │
                              └── Host đọc log riêng bằng ID container ────┘
```

- Ba container `network_mode: none`, không port, host network, mount Docker socket hay đường ra TCP. Gateway chỉ đọc volume phía web, Runner chỉ thấy edge. Không còn yêu cầu subnet, VPN hay firewall bridge. Profile lab không sử dụng origin mock. Đúng một GET, đúng Host, không token, query, body, payload hoặc header định danh gửi đến web.
- Dedicated Access Log trong tmpfs riêng của web, không nằm trên IPC. Ghi mọi lượt tại listener gồm mốc giây có phần nghìn, số kết nối, số thứ tự trong kết nối, HTTP status và cờ khớp request. Không thu dòng HTTP thô. Healthcheck kiểm tra sự tồn tại của socket và file. Đối chiếu digest, lệnh thực, instance, start time, không restart, thành viên volume, inode socket và log. Trước phiên file phải rỗng. Sau khi đóng bên gửi chỉ chấp nhận đúng một dòng hợp lệ trong cửa sổ, cùng instance và cùng inode. Log mất, trống, sai, thừa hoặc không đọc được đều không đủ bằng chứng. Không kết luận NO_REQUESTS từ log trống.
- Nginx ghi log khi kết thúc xử lý. Không cam kết quan sát được mọi byte ở kết nối hỏng. Đây là đối chiếu độc lập với Runner và Gateway trong miền tin cậy cục bộ. Không phải biên nhận đã ký cho môi trường đa chủ thể.
- Hoàn nguyên bằng cleanup của Engine trên đúng project tạm, kiểm đếm container, volume và network. Không tác động project crAPI cũ. Nếu gián đoạn hãy kiểm kê theo nhãn và xác minh tài nguyên trước khi dọn. Không dùng `prune`, không `compose down` project `docker`.

## Đối chiếu thông tin và mẫu dữ liệu

Các phần sau lưu bối cảnh khảo sát ban đầu. Phương án Unix ở trên thay thế thiết kế bridge, named pipe và receiver ký tập trung.

## 1. Kiểm kê trước khi xin phép

Đối chiếu ngày 20/12/2026 bằng metadata Docker Linux cục bộ và hai template Nginx nằm trong cây mã crAPI mà Compose tham chiếu. Không bật container, chạy lệnh trong lab, đọc log, phân giải DNS hoặc gửi HTTP. Không xem template trên đĩa là bằng chứng về cấu hình đang chạy trong image.

| Đã quan sát | Ý nghĩa khi duyệt |
|---|---|
| Docker Linux 29.1.3, Compose project `docker`, tệp `deploy/docker/docker-compose.yml`. Cả 10 container của project đều `exited`. | Chủ lab vận hành stack hiện có và xác nhận những dịch vụ phụ thuộc cần thiết. Không tự bật cả project. |
| Service `crapi-web`, replica 1, Linux/amd64. Image cục bộ có RepoDigest `crapi/crapi-web@sha256:b27d246c646bd33898e7d1d2095b6e7576c0993a7b81a73aa7386929493d7151`. | Ghim digest này khi duyệt, không dựa vào tag `latest`. Chỉ xác nhận instance và thời điểm khởi động sau khi chủ sở hữu cho vận hành. |
| `docker_default` là bridge có `Internal=false`. Chưa có mạng internal trong danh sách Docker. Web publish `127.0.0.1` trên 8888, 30080 tới 80/tcp và 8443, 30443 tới 443/tcp. | Chưa có đường mạng lab được duyệt. Không gọi cổng publish, không thêm cổng hoặc nối Connector vào `docker_default`. |
| Healthcheck Docker của web dùng `curl` với `0.0.0.0:80/health`, chu kỳ 15 giây. | Địa chỉ này không phải đích của Engine. Lưu lượng tự kiểm tra có thể trùng method, path và thời điểm với lượt thử. |
| Trong `services/web/nginx.conf.template` dòng 253–255 và `services/web/nginx.ssl.conf.template` dòng 263–265, block port 80 có `location /health` và `return 200`. | Ứng viên là `GET /health` khớp chính xác. Đây là phản hồi tại Nginx. Không suy ra API nghiệp vụ hoặc các service phía sau hoạt động. |
| Cả hai template dùng `debug_log`, có địa chỉ nguồn, request, status và trường body. Không thấy đủ cổng nguồn và đích trong định dạng này. Docker khai báo driver `json-file`. | Không nhập log thô này vào Engine. Chỉ dùng Dedicated Access Log ở listener Unix như quy trình trên. |

Runner, Gateway và Backend mock đang có `network_mode: none`. Loopback trong container thuộc riêng container. Chuỗi origin mock `http://127.0.0.1:30080` tình cờ trùng một cổng host. Socket `/ipc/backend/mock.sock` chỉ tới mock. Không tái dùng bản duyệt mock cho crAPI, không nối Runner, Gateway hoặc Connector vào `docker_default` và không dùng host làm đường vòng.

## 2. Căn cứ đối chiếu ngoài Git

| Cần cung cấp hoặc xác nhận | Nội dung |
|---|---|
| Thẩm quyền | Đơn vị quản lý, người được ủy quyền, mã phiếu và nơi Engine có thể kiểm chứng quyết định, đầu mối dừng khẩn cấp |
| Môi trường | Đúng Compose project, service `crapi-web`, phiên bản image cố định, quy tắc nhận diện instance và thay phiên bản. Xác nhận lab tách khỏi production |
| Target | `projectId`, `targetId`, `targetRevision`, một origin chuẩn, protocol, hostname, port, quy tắc ràng buộc IP, chứng chỉ và CA nếu dùng TLS |
| Scope | `scopeId`, `scopeRevision`, một đường dẫn GET chỉ đọc có thật từ cấu hình hoặc tài liệu lab do chủ sở hữu cung cấp. Xác nhận mã HTTP mong đợi, không query, body, đăng nhập hoặc script. Không tự đoán route |
| Người chạy | `subjectId` gắn với danh tính xác thực phía Host, người cấp Subject Grant và cách thu hồi ngay |
| Thời gian, hạn mức | Hai khoảng UTC, số lượt, timeout và cửa sổ bảo trì. Duyệt riêng mọi lượt bổ sung |
| Bằng chứng | Nơi thu độc lập ở phía nhận, quyền đọc tối thiểu, cách liên kết phiên, kiểm soát mất log, thời gian lưu và xóa |
| Thay đổi kiến trúc | Ghi rõ quyền triển khai profile lab, Connector, lọc egress và thu bằng chứng trong cùng quyết định. Chốt người bật và dừng stack hiện có |

Chỉ chia sẻ đường dẫn hồ sơ không chứa bí mật và các định danh cần đối chiếu. Không dán token, mật khẩu, private key, cookie hay nội dung header.

## 3. Mẫu trường theo hợp đồng

Ví dụ dưới đây minh họa R3 sau khi chủ lab duyệt. `projectId` thuộc dự án kiểm thử, khác tên Compose project. Không tự gán revision kế tiếp. Các trường `<...>` chưa được cấp. Mẫu cố ý không tạo quyền hợp lệ. Giữ metadata quản trị ngoài JSON vì [schema](../src/validators/target.validator.ts) từ chối trường lạ.

### Target

```json
{
  "projectId": "vnpt-n52-crapi-lab",
  "targetId": "crapi-web-lab",
  "targetRevision": "1",
  "baseUrl": "http://crapi-web"
}
```

### Approved Scope

```json
{
  "projectId": "vnpt-n52-crapi-lab",
  "targetId": "crapi-web-lab",
  "targetRevision": "1",
  "baseUrl": "http://crapi-web",
  "scopeId": "crapi-web-health",
  "scopeRevision": "3",
  "status": "<CHI_NGUON_PHE_DUYET_CAP>",
  "validFrom": "<SCOPE_FROM_UTC>",
  "expiresAt": "<SCOPE_UNTIL_UTC>",
  "routes": [{ "method": "GET", "path": "/health" }]
}
```

Chỉ nguồn tin cậy công bố `APPROVED` sau khi có quyết định. Địa chỉ đổi cần Target Revision mới và duyệt lại Scope. Nội dung hoặc cửa sổ Scope đổi cần Scope Revision mới. Chỉ cho `GET /health`. Từ chối `/health/`, query kể cả `?`, so khớp tiền tố, body, đăng nhập, cookie, header nghiệp vụ, script bên ngoài và redirect. Đối chiếu status mong đợi 200. Bất kỳ status nào khác đều dừng, không thử đường dẫn khác.

**Giới hạn tích hợp của mock.** [Quy tắc path chung](../src/validators/scope-policy.validator.ts) cho phép biểu diễn `/health`. [Đăng ký mock](../src/isolation/runtime-policy.ts) ghim origin mock và GET dưới `/api`. Local Lab sử dụng profile riêng ràng buộc bằng thông điệp xác thực từ Host đến Gateway và Connector, gồm đúng origin, route, hạn, instance và định danh phiên đã duyệt. Kiểm tra profile ở cả đầu phát và đầu nhận. Không sửa `defaultScope`, ánh xạ `/api` sang `/health`, mở rộng `CONTROLLED_MOCK`, tự chuyển profile hoặc mở Execution API.

### Subject Grant

```json
{
  "projectId": "vnpt-n52-crapi-lab",
  "targetId": "crapi-web-lab",
  "targetRevision": "1",
  "scopeId": "crapi-web-health",
  "scopeRevision": "3",
  "subjectId": "<SUBJECT_ID_DA_XAC_MINH>",
  "validFrom": "<GRANT_FROM_UTC>",
  "expiresAt": "<GRANT_UNTIL_UTC>",
  "limits": {
    "maxRequests": 1,
    "requestTimeoutMs": 10000,
    "executionTimeoutMs": 25000
  }
}
```

Đã duyệt **một phiên, tối đa một GET từ Engine cho cả đợt G10.10–10.11**. Bằng chứng của lượt này dùng cho nghiệm thu, không chạy lại trên lab khi chạy hồi quy. Tính cả thời gian khởi động worker, xác minh quyền và assertion trong 10 giây mỗi request, 25 giây cả phiên. Sau khi cấp lượt gửi, nếu mất kết nối hoặc kết quả không chắc chắn, coi lượt đã tiêu thụ.

### Danh tính và thời điểm cấp quyền

Với Local Lab, người cấp xác nhận token Windows và máy cục bộ khi lập hồ sơ. Người chạy dùng token thường của đúng tài khoản. Khi chuyển sang Portal cần một nguồn cấp quyền thay thế có ràng buộc chủ thể do hệ thống xác thực.

`T` là thời điểm UTC do **nguồn độc lập** ghi nhận khi phát hành quyết định trong cửa sổ bảo trì. Với R3, `T` là 2026-12-21T06:16:36.636Z. Không lấy giờ chat, giờ kiểm kê hay giờ bắt đầu tiến trình thay thế. Theo phương án đã duyệt, Scope là `[T, T + 30 phút)`, Grant là `[T + 2 phút, T + 27 phút)`. Bên cấp quyền ghi đủ bốn mốc tuyệt đối trong bản ghi xác thực. Chỉ lập plan từ khi Grant hiệu lực và còn ít nhất 120 giây trong cả hai khoảng. Không tự dời mốc do khởi động lại, chậm hoặc lỗi.

Đoạn PowerShell sau chỉ tính các mốc để người quản lý so với bản ghi của nguồn sau phát hành. Đầu vào là thời điểm phát hành đã kiểm chứng, định dạng UTC chính xác. Hàm không đọc đồng hồ hiện tại, cấp quyền, ghi hồ sơ hay mở kết nối.

```powershell
function Get-CrapiLabUtcWindow {
    param([Parameter(Mandatory)][string]$IssuedAtUtc)
    $format = "yyyy-MM-dd'T'HH:mm:ss.fff'Z'"
    $culture = [Globalization.CultureInfo]::InvariantCulture
    $styles = [Globalization.DateTimeStyles]::AssumeUniversal -bor [Globalization.DateTimeStyles]::AdjustToUniversal
    $start = [DateTimeOffset]::MinValue
    if (-not [DateTimeOffset]::TryParseExact($IssuedAtUtc, $format, $culture, $styles, [ref]$start)) {
        throw 'INVALID_ISSUANCE_UTC'
    }
    if ($start -gt [DateTimeOffset]::MaxValue.AddMinutes(-30)) { throw 'INVALID_ISSUANCE_UTC' }
    [pscustomobject]@{
        ScopeFrom  = $start.ToString($format, $culture)
        ScopeUntil = $start.AddMinutes(30).ToString($format, $culture)
        GrantFrom  = $start.AddMinutes(2).ToString($format, $culture)
        GrantUntil = $start.AddMinutes(27).ToString($format, $culture)
    }
}
```

Gọi `Get-CrapiLabUtcWindow -IssuedAtUtc $issuedAtUtc` trong phiên PowerShell đã có mốc phát hành từ nguồn tin cậy. Nếu sai khác, dừng và đối chiếu với chủ lab. Tệp Local Lab được bảo vệ bằng ACL, không có chữ ký của dịch vụ trung tâm.

### Kết quả kiểm chứng Newman trên mock

[TC-NV-01 và TC-NV-02](../tests/e2e/test-newman-v2.ts) dùng Newman thật trong image Docker cục bộ. TC-NV-01 đo trên loopback riêng của Runner với một GET tổng hợp. Host là cổng động, có hơn ba header và chưa có FIN trong cửa sổ 300 ms trước khi bên đo trả HTTP 200. Khoảng thời gian này chỉ phục vụ đo, không phải một quy tắc kết thúc request. TC-NV-02 dùng `worker.js` và relay v1 nguyên bản với Gateway v2 sau READY. Gateway đóng phiên trước VERIFY, Newman không nhận HTTP status và Backend xác nhận NO_REQUESTS. Không suy ra lỗi chỉ do FIN vì header cũng đã sai hợp đồng.

Người dùng đã duyệt [adapter Newman v2](TARGET-CONTRACT.md#21-adapter-newman-v2-trên-docker-mock) riêng trên Docker Mock Backend. Bộ TC-NV-01–10 đạt 10/10 trên mock. Adapter chỉ đổi định dạng sau khi nhận đủ request và FIN. Host tính thời gian mở worker, chạy Newman và kiểm tra assertion trong cùng hạn request. Giới hạn mock này cần được chủ sở hữu đối chiếu với thời gian thực tế của lab. Không tự động tăng ngân sách hoặc dùng Origin mock làm địa chỉ lab.

### Điều kiện nghiệm thu

- G10.10 yêu cầu đối chiếu bản duyệt thật, danh tính, giới hạn mạng, trạng thái được phép trước từng thao tác và bằng chứng độc lập `MATCH` cho đúng một GET, HTTP 200 tại web và Newman, assertion đạt, không có lượt thừa. HTTP 200 đơn lẻ không đủ. Khả năng truy cập các API nghiệp vụ nằm ngoài kết luận.
- G10.11 đã đạt ngày 21/12/2026 với [394/394 ca](PROGRESS.md). Dùng lại biên nhận của lượt đã duyệt và chạy Typecheck, Build, Docker Build, `npm run test:all` trên mock. Giữ đủ 230 ca gốc cùng các ca mới, thử thu hồi, mất kênh, hết hạn, thay receiver, bằng chứng lỗi và chặn ngoài phạm vi trên mock. Kiểm tra tài nguyên trước và sau, không đưa nội dung quyền hoặc log thô vào báo cáo. Không để Full Regression có thể tự gọi lab.
- Thiếu một điều kiện, ghi rõ phần chưa kiểm chứng. Không chuyển G10 sang hoàn thành, không lặp request để bù dữ liệu thiếu.
