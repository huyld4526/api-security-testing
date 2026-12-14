# Thu thập HTTP traffic trong Mobile Demo

Addon `mitmproxy_addon.py` ghi request/response metadata và JSON body đã redact. File ghi mặc định là `targets/mobile-demo/traffic/traffic.jsonl`; exporter tạo JSON portable. Nội dung capture chỉ dùng trong lab local. Thư mục traffic bị Git ignore.

## Redaction trước khi lưu

- Ẩn Authorization, Cookie, API key, password, token, secret, username, email và các field nhận diện người dùng theo tên key.
- Xóa query string và URL credentials; redact email/JWT trong URL path.
- Parse JSON rồi redact đệ quy trước khi ghi. Body không phải JSON hoặc JSON lỗi được bỏ nội dung.
- Redact response headers tương tự request headers.
- Lưu run ID, timestamp UTC, target, backend version từ port 8001/8002, path/method, status, duration và redaction note.
- Không ghi raw flow file hoặc token nguyên bản.

> JSON body hợp lệ vẫn có thể chứa dữ liệu nhạy cảm trong một field có tên không nhận diện được. Chỉ dùng fixture giả, kiểm tra export trước khi chia sẻ và không dùng addon này để thu thập dữ liệu thật.

## Cài đặt trên Windows PowerShell

Tạo môi trường Python riêng ngoài repository để không đưa dependency vào workspace:

```powershell
$proxyEnv = Join-Path $env:LOCALAPPDATA "cap3-mitmproxy-venv"
py -m venv $proxyEnv
& "$proxyEnv\Scripts\python.exe" -m pip install mitmproxy
```

Chạy addon từ thư mục proxy:

```powershell
Set-Location D:\cap3-target-and-evaluation\targets\mobile-demo\proxy-scripts
$env:TRAFFIC_OUT = "..\traffic\traffic.jsonl"
$env:API_FILTER = "/api/|/health"
& "$proxyEnv\Scripts\mitmdump.exe" --listen-host 127.0.0.1 --listen-port 8080 -s .\mitmproxy_addon.py
```

Giữ terminal proxy mở. Không cần khởi chạy service Docker proxy. Nếu `mitmdump.exe` không tồn tại sau cài đặt, chạy `& "$proxyEnv\Scripts\python.exe" -m mitmproxy.tools.main mitmdump ...` với cùng tham số.

## Browser và localhost

Frontend chạy tại `http://127.0.0.1:5173`; API gọi `http://127.0.0.1:8001` hoặc `:8002`. Browser thường bỏ qua proxy cho loopback/localhost. Trên Chrome, mở một profile lab riêng và bỏ loopback bypass mặc định:

```powershell
$chrome = "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe"
$profile = Join-Path $env:TEMP "cap3-chrome-proxy-profile"
Start-Process $chrome -ArgumentList @('--proxy-server=http://127.0.0.1:8080','--proxy-bypass-list=<-loopback>',"--user-data-dir=$profile",'http://127.0.0.1:5173')
```

Nếu Chrome ở vị trí khác, chỉnh `$chrome`. Chỉ mở profile riêng cho lab. Kiểm tra `chrome://policy` hoặc proxy settings khi request vẫn bypass. Đặt frontend và backend làm địa chỉ HTTP loopback trong cùng máy. Với máy test/emulator khác, `127.0.0.1` trỏ tới chính thiết bị đó; cần cấu hình private lab host/network và thêm origin cụ thể vào `MOBILE_CLIENT_ORIGINS`. Backend Compose hiện bind host loopback, do đó không trực tiếp truy cập từ LAN/điện thoại.

HTTP loopback hiện tại không cần CA. Nếu lab chuyển sang HTTPS, chỉ cài mitmproxy CA trên thiết bị test riêng qua `http://mitm.it` khi proxy đang chạy; gỡ CA sau thử nghiệm. Không tắt TLS verification trong ứng dụng.

## Thực hiện request và export

1. Start backend(s) bằng cách vận hành riêng đã được phê duyệt; không khởi chạy crAPI/Juice Shop cho việc này.
2. Chạy static frontend theo [app-client README](../app-client/README.md), mở Chrome profile proxy ở trên.
3. Đăng nhập và thao tác profile/order/admin. Xác nhận các flow xuất hiện trong terminal mitmdump; response hook sẽ ghi record.
4. Addon ghi JSONL tại `targets/mobile-demo/traffic/traffic.jsonl`.
5. Trong terminal thứ hai, export:

```powershell
Set-Location D:\cap3-target-and-evaluation\targets\mobile-demo\proxy-scripts
& "$proxyEnv\Scripts\python.exe" .\export_traffic.py ..\traffic\traffic.jsonl ..\traffic\traffic-export.json
```

Mỗi JSON export có `schema_version`, `run_id`, `captured_at`, `target`, `backend_version`, `records[]`; mỗi record có request, response, `duration_ms`, và redaction note. Tìm các dấu `<redacted>`/`<omitted>` và bảo đảm không có chuỗi token/password/username/email fixture trước khi chia sẻ. Không commit capture.

## OWASP ZAP thay thế

1. Mở ZAP Desktop cài trên máy và đặt Local Proxy listener thành `127.0.0.1:8081` (Tools → Options → Network → Local Servers/Proxies).
2. Chạy Chrome profile riêng tương tự nhưng với `--proxy-server=http://127.0.0.1:8081` và `--proxy-bypass-list=<-loopback>`.
3. Mở client, đăng nhập và thao tác. Xem **History** trong ZAP.
4. Với HTTP loopback không cần CA. Nếu thử HTTPS local, cài ZAP Root CA chỉ trên thiết bị test lab và gỡ sau khi xong.
5. Export History/context từ UI ZAP. Bản export native có thể chứa Authorization/cookie; trước khi chia sẻ phải chạy redaction thủ công hoặc dùng exporter đã kiểm tra, không coi file raw của ZAP là an toàn.

Không chạy Active Scan trong bước thu thập traffic. Chỉ dùng local target. ZAP capture chưa được thực thi/xác minh trong workspace này.


## Verification status

Six Python tests exercise the redaction helpers, addon JSONL record construction using synthetic flow objects, and exporter schema. mitmproxy is not installed in the current Python environment; no real proxy listener or browser interception was run, so actual traffic capture remains unverified.
