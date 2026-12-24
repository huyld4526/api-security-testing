# Mobile Demo Backend v1/v2

Hai variant hiện có dùng chung implementation trong `common/app_factory.py` và Pydantic contract ở `common/schemas.py`; entrypoint riêng vẫn nằm trong `backend-v1-vuln` và `backend-v2-patched`. Không có backend thứ ba.

## Local API và tài khoản giả

| Version | Base URL mặc định | OpenAPI |
|---|---|---|
| v1 (vulnerable lab) | `http://127.0.0.1:8001` | `backend-v1-vuln/openapi.json` |
| v2 (patched) | `http://127.0.0.1:8002` | `backend-v2-patched/openapi.json` |

Routes chức năng chung: `GET /health`, `POST /api/register`, `POST /api/login`, `GET/PATCH /api/users/{user_id}`, `GET /api/orders/{order_id}`, `GET /api/admin/users`. `/debug/config` chỉ đăng ký trong v1. Test fixture usernames: alice, bob, admin. Mật khẩu synthetic nằm trong fixture source `common/app_factory.py`; không lưu credential vào frontend hoặc evidence.

v1 cố ý cho phép BOLA, yếu authentication/expiry validation, BFLA, mass assignment, input yếu, lộ thuộc tính nhạy cảm và debug disclosure. Chỉ bind localhost. v2 kiểm tra ownership/role, JWT expiry/signature, registration/update inputs, field allowlist, hash mật khẩu, bỏ field nhạy cảm và không đăng ký debug route.

## Secret cho v2

v2 không có secret mặc định. Tạo `.env` ở thư mục gốc repository từ `.env.example`, sau đó đặt `MOBILE_V2_JWT_SECRET` thành giá trị ngẫu nhiên riêng ít nhất 32 ký tự. Compose sẽ từ chối cấu hình nếu biến bị thiếu; app cũng từ chối placeholder hoặc known lab secret khi startup. v1 vẫn dùng secret yếu cố ý để minh họa lỗi authentication.

## Shared tests và evidence

Từ `targets/mobile-demo`:

```powershell
$env:VERSION = "v1"
python -m pytest -q tests
$env:VERSION = "v2"
python -m pytest -q tests
```

Cài thư viện bằng `python -m pip install -r requirements-test.txt` (hoặc `npm run runner:install` ở thư mục gốc). Suite chung dùng `VERSION` chọn variant và mặc định chạy FastAPI TestClient trong process. Có thể đặt `BASE_URL=http://127.0.0.1:8001` hoặc `:8002` để chạy qua HTTP tới service đã được operator khởi chạy. Không có test nào tự khởi tạo container.

Mỗi run ghi file timestamp riêng trong `kpi-evaluation/evidence/` (đổi bằng `EVIDENCE_DIR`); body/header fields có password, JWT, signing secret/email được redact trước khi lưu. Mỗi case ghi vulnerability/control ID, endpoint, method, expected/actual result, pass/fail, duration và evidence reference. Evidence được ghi riêng cho v1/v2.

Generate spec từ ứng dụng FastAPI thực tế: `python scripts/export_openapi.py`. Script tạo OpenAPI JSON cho hai app; server URLs mặc định loopback 8001/8002. Contract tests kiểm tra các path/schema/status chung; v1-only debug route là ngoại lệ được ghi rõ.

## Mục tiêu cho engine Newman

`common/engine_target.py` bọc app gốc để ghi biên nhận `DOCKER_V1` mà [engine](../../engine/docs/TARGET-CONTRACT.md#bằng-chứng-phía-nhận) yêu cầu. Chỉ runner của Portal dùng module này, trong container tạm không có mạng; lab thường vẫn chạy `app.main`. Collection ở `postman/mobile-access.postman_collection.json` ghi hành vi **an toàn** làm kỳ vọng, nên v1 trượt và v2 đạt. Khi thêm hoặc bớt request, sửa cả `shared/suite.ts`.

## Docker (chưa tự khởi chạy)

`infra/lab/compose.yaml` (chạy `npm run lab:up` từ thư mục gốc) bind v1 tới `127.0.0.1:8001:8000`, v2 tới `127.0.0.1:8002:8000`, trên bridge `cap3-lab-network`. Không xung đột Juice Shop 3000 hoặc crAPI 8888. Trước khi tạo/chạy container, báo cáo cấu hình/port cho người vận hành; không expose v1 ra mạng ngoài.

Build contexts dùng source chung một lần và entrypoint variant tương ứng. v2 cần secret trong `.env`; v1 có key insecure cố ý chỉ cho lab.


## Browser Mobile Client

Giao diện web mobile-first ở `app-client/`; xem `app-client/README.md` để chạy trên `http://127.0.0.1:5173`, đăng nhập, chuyển v1/v2, kiểm thử UI và các giới hạn browser. Client dùng API schema thực tế (username/password; API chưa hỗ trợ email login), lưu JWT trong bộ nhớ tab và chỉ cho phép Base URL local/private. CORS backend mặc định chỉ cho phép hai origin loopback ở port 5173.

## Traffic interception

Proxy addon và exporter nằm ở `proxy-scripts/`. Đọc `proxy-scripts/README.md` để cài mitmproxy riêng ngoài repo, cấu hình Chrome không bypass loopback, export JSON redacted và thay thế bằng ZAP. Chưa có traffic capture nào được tuyên bố nếu chưa chạy proxy và kiểm tra file export.

## Client verification status

Node API-client tests: 6 passed. Edge browser E2E against temporary loopback FastAPI services tested registration, login, dashboard, profile update, order, admin authorization difference, v1/v2 switch and logout. Backend API smoke also passed against both temporary services. The temporary processes were stopped. Local Docker Engine access was denied and 8001/8002 could not be bound in this environment, so default Compose runtime is still unverified. Proxy redaction/addon unit tests: 6 passed; mitmproxy itself is unavailable, so real interception remains unverified.
