# Mobile Lab Client

Web client responsive mobile-first, phục vụ thao tác API của backend Mobile Demo. Source cũ `mobile_client.py` được giữ lại; UI web là phần mở rộng trong cùng thư mục, không tạo backend hay target mới. Đây là browser client lab, **không phải Android APK**.

## Stack và chạy local

Giao diện dùng HTML, CSS và JavaScript ES modules thuần, không tải thư viện/font từ CDN và không cần npm install/build. Node.js chỉ cần nếu chạy unit test API client.

Mở PowerShell tại workspace:

```powershell
Set-Location D:\cap3-target-and-evaluation\targets\mobile-demo\app-client
py -m http.server 5173 --bind 127.0.0.1
```

Mở [http://127.0.0.1:5173](http://127.0.0.1:5173). Để dừng static server nhấn `Ctrl+C`. Backend cần được vận hành riêng tại v1 `http://127.0.0.1:8001`, v2 `http://127.0.0.1:8002`; static server không khởi động container/backend. Selector mặc định v1, chuyển v1/v2 sẽ xóa token và yêu cầu đăng nhập lại. Nút kiểm tra kết nối gọi `GET /health`.

## Tính năng

- Login theo schema thực tế `POST /api/login` (`username`, `password`), register theo `POST /api/register` cùng schema.
- Backend hiện không nhận email trong Credentials và không đăng nhập bằng email; UI ghi rõ giới hạn này. Register chỉ gửi username/password.
- Dashboard tải profile qua `GET /api/users/{user_id}`. Subject được đọc từ JWT do backend vừa trả; backend vẫn xác thực token ở API.
- Profile xem và cập nhật email qua `GET/PATCH /api/users/{user_id}`; UI chỉ render ID, username, email và role, không render password/is_admin kể cả v1 response có các field đó.
- Orders gọi `GET /api/orders/{order_id}` (fixture IDs 1001, 1002); Admin gọi `GET /api/admin/users` và hiển thị authorization response thực tế.
- Có loading state, lỗi 401/403/404/network/timeout và toast status.

## Session, URL và dữ liệu nhạy cảm

JWT chỉ nằm trong biến JavaScript của tab, không dùng localStorage/sessionStorage, không log và không hiển thị. Logout và đổi backend xóa token. Reload trang cũng làm mất session. Password chỉ tồn tại trong input/request lúc thao tác và không được lưu. Version được lưu localStorage; base URL tùy chỉnh cũng được lưu để tiện dùng, chỉ chấp nhận localhost hoặc IP/private `.local` của lab. Không cấu hình URL public.

In-memory session giảm thời gian token tồn tại nhưng vẫn có thể bị đọc bởi XSS đang chạy trong tab; không coi đây là cơ chế production. API hiện dùng HTTP loopback nên token không được bảo vệ bởi TLS trên mạng. Chỉ dùng fixture trên máy lab.

Fixture usernames là `alice`, `bob`, `admin`; fixture passwords được định nghĩa trong `targets/mobile-demo/common/app_factory.py` và không được ghi vào client/docs. Để test với tài khoản fixture, xem file nguồn backend. Các tài khoản và dữ liệu trong backend đều synthetic.

## CORS

Backend cho phép mặc định chính xác hai frontend origins: `http://127.0.0.1:5173` và `http://localhost:5173`, methods GET/POST/PATCH/OPTIONS, headers Authorization/Content-Type; không bật credentials hoặc wildcard. Có thể cấu hình danh sách origin cụ thể bằng `MOBILE_CLIENT_ORIGINS` cho cả hai service trong `.env`. Không thêm origin không tin cậy.

## Kiểm thử

Unit tests API client dùng Node built-in test runner, không cần dependency:

```powershell
Set-Location D:\cap3-target-and-evaluation\targets\mobile-demo\app-client
npm test
```

HTTP integration smoke dùng backend thật đang chạy; không giả lập API. Tài khoản/password lấy qua env để không nằm trong lệnh/report:

```powershell
$env:VERSION = "v1"
$env:BASE_URL = "http://127.0.0.1:8001"
$env:CAP3_TEST_USERNAME = Read-Host "Fixture username"
$env:CAP3_TEST_PASSWORD = Read-Host "Fixture password" -AsSecureString | ForEach-Object { [System.Net.NetworkCredential]::new("", $_).Password }
node .\src\integration-smoke.mjs
Remove-Item Env:\CAP3_TEST_USERNAME,Env:\CAP3_TEST_PASSWORD,Env:\VERSION,Env:\BASE_URL
```

Lặp lại với `VERSION=v2`, `BASE_URL=http://127.0.0.1:8002`. Script gửi request thật, tạo username ngẫu nhiên trong state process, cập nhật fixture email synthetic, kiểm tra 401/403/404 và xóa token trong client. Không lưu password/JWT. Chạy shared pytest security matrix riêng theo hướng dẫn trong Mobile Demo README để tạo evidence redacted.

## Giới hạn thiết bị

Browser trên chính máy host dùng loopback được. Điện thoại/emulator khác không coi host `127.0.0.1` là máy Windows; backend Compose hiện bind `127.0.0.1`, nên mặc định không thể truy cập từ LAN. Để kiểm thử trên thiết bị thật cần một phương án private lab network có giới hạn, bind/network và CORS origin được thiết kế riêng; không mở v1 ra Internet. Proxy browser localhost cần bỏ bypass loopback như hướng dẫn trong proxy README.


## Verification record

In this implementation run, Edge headless rendered the login form and backend selector, then an Edge UI E2E against temporary local v1/v2 servers exercised register/login, dashboard, profile PATCH, order view, admin result on both versions, backend switch, logout, and absence of JWT from rendered text. The same API client passed real HTTP smoke against temporary loopback ports 18001/18002; those host processes were stopped after the run. The configured default ports 8001/8002 could not be bound in this environment despite no visible TCP listener, so their runtime remains unverified. The Docker Engine also denied API access.
