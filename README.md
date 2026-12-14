# Codex Agents — Cặp 3

Thư mục này cung cấp bộ hướng dẫn theo vai trò để Codex triển khai dự án `cap3-target-and-evaluation`.

## Cấu trúc

```text
AGENTS.md
agents/
├── target-apps-agent.md
├── security-agent.md
├── kpi-agent.md
└── devops-agent.md
```

## Cách sử dụng

1. Giải nén thư mục này vào workspace dự án hoặc sao chép các file vào repository Cặp 3.
2. Đặt `AGENTS.md` tại thư mục gốc repository để Codex nhận được hướng dẫn chung.
3. Khi giao nhiệm vụ, chỉ rõ vai trò cần tập trung, ví dụ:

   - `Hãy đọc AGENTS.md và agents/target-apps-agent.md, sau đó triển khai Mobile Backend v1/v2.`
   - `Hãy đọc AGENTS.md và agents/security-agent.md, tạo Threat Model và checklist.`
   - `Hãy đọc AGENTS.md và agents/kpi-agent.md, triển khai KPI evaluator.`
   - `Hãy đọc AGENTS.md và agents/devops-agent.md, hoàn thiện Docker Compose và validation.`

## Lưu ý

`AGENTS.md` là file hướng dẫn cho Codex, không phải mã nguồn agent tự chạy. Các file trong `agents/` là bộ chỉ dẫn theo vai trò; Codex sẽ thực hiện nhiệm vụ khi bạn giao việc. Nếu repository đã có `AGENTS.md`, hãy hợp nhất nội dung thay vì ghi đè.

## crAPI integration status

- Existing upstream installation: `C:\Users\huy91\crAPI`, version 1.1.5; Compose: `C:\Users\huy91\crAPI\deploy\docker\docker-compose.yml`.
- The real OpenAPI document is available in this project at `targets/crapi/openapi-spec.json` (OpenAPI 3.0.1, 40 paths). Import it with base URL `http://localhost:8888`.
- The root Compose intentionally does not start crAPI. Use the upstream Compose only, avoiding a duplicate instance.
- Runtime status remains unverified because Docker Desktop Engine was unavailable during validation. After it starts, run `python scripts/check_crapi_runtime.py`.

## Juice Shop integration status

- Local source was not found in the workspace or the common user/workspace locations searched. Docker image/container status cannot be determined because Docker Desktop Engine is unavailable; no image was pulled.
- Root Compose has official `bkimminich/juice-shop:latest` behind the opt-in `juice-shop` profile and loopback port 3000, avoiding automatic duplicate startup.
- `targets/juice-shop/swagger.json` is derived from upstream `swagger.yml` and covers only the B2B subset (`POST /b2b/v2/orders`). Upstream mounts its Swagger UI at `/api-docs`.
- Runtime version, port reachability, and existing image/container state remain unverified. Start Docker Desktop, inspect `docker image ls` / `docker ps -a`, and check port 3000 before enabling the profile.

## Mobile Backend refactor

- Reused the existing `backend-v1-vuln` and `backend-v2-patched`; shared implementation/schema live in `targets/mobile-demo/common`.
- The seven vulnerability scenarios are tracked in `kpi-evaluation/ground-truth/expected-vulns.json`; all seven have passing shared v1/v2 tests and redacted evidence. This verifies only the benchmark scenarios.
- Shared tests run separately using `VERSION=v1` and `VERSION=v2`; optional `BASE_URL` selects HTTP testing. No tests start containers. Evidence goes to `kpi-evaluation/evidence/`.
- Loopback ports remain 8001/8002; v2 requires a unique strong `MOBILE_V2_JWT_SECRET`. See [Mobile Demo README](targets/mobile-demo/README.md).

## Mobile Client UI and traffic capture

- A responsive browser UI now lives in `targets/mobile-demo/app-client/`; serve it on loopback port 5173 with Python's static server. It talks to v1/v2 on 8001/8002 and clears in-memory JWT when the target changes.
- The client follows the observed schema (username/password; no email login field in the API). JWT is not persisted. CORS permits only `localhost` and `127.0.0.1` origins on port 5173 by default.
- Run `npm test` in `targets/mobile-demo/app-client` for Node API-client unit tests. A separate integration smoke script requires already-running backend URLs and fixture credentials in environment variables.
- `targets/mobile-demo/proxy-scripts/mitmproxy_addon.py` now captures redacted JSON request/response fields to ignored local traffic files; see its README for Windows and ZAP proxy setup. Proxy capture itself must be run and inspected before claiming traffic was intercepted.
- No APK or production token storage is provided. Phone/emulator access is limited by the backends' loopback port binding; do not open v1 publicly.
