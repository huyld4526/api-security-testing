# api-security-testing
Automated API Security Testing System for Mobile Applications – VNPT Enterprise Semester, Group 15, Topic N5.2.

Portal kiểm thử bảo mật API giữa ứng dụng di động và backend, có mô hình ngôn ngữ (LLM) hỗ trợ: đề xuất ca kiểm thử, chạy những ca được người duyệt, giải thích lỗi và cách sửa. Mô hình không viết request và không quyết định kết quả.

## Bắt đầu nhanh

Cần Node.js 24, Docker Desktop, Python 3.12 (chạy pytest) và, nếu dùng AI, [Ollama](https://ollama.com/download) với `ollama pull qwen3:4b`.

```powershell
npm ci
npm run setup            # máy mới: .env với bí mật ngẫu nhiên, PostgreSQL, schema
npm run user:set -- --email admin@example.com --name "Quan tri" --role ADMIN
npm run runner:install   # pytest
npm start                # database, lab, API, runner, Portal và Ollama
```

Mở <http://127.0.0.1:5176>. Ctrl+C dừng các tiến trình do `npm start` mở; database và lab vẫn chạy trong Docker. `npm run setup` không bao giờ ghi đè `.env` đã có. Cần hai tài khoản vì người yêu cầu phạm vi không được tự duyệt.

Menu chính dành cho người dùng thường, viết bằng lời dễ hiểu:

- **Trang chủ**: ứng dụng đang có vấn đề gì, nên sửa gì trước. Số liệu gộp kết quả mới nhất của từng nội dung, từ mọi công cụ; không tính dữ liệu mẫu.
- **Kiểm tra**: ba bước. Chọn nội dung (bộ có sẵn, bản sao cô lập hoặc **Để AI gợi ý**), xin phép, bắt đầu. Portal tự điền phạm vi cần xin; ADMIN khác mở cùng trang và bấm **Đồng ý**.
- **Kết quả**: từng vấn đề, vì sao quan trọng, cách sửa, **Trợ lý AI** và nút **Tải về** (HTML, SARIF, CSV, JSON).
- **So sánh**: trước và sau khi sửa, ví dụ v1 và v2.

Để AI gợi ý, cần tệp OpenAPI của ứng dụng; với lab Mobile, tải tại <http://127.0.0.1:8001/openapi.json>.

Phần kỹ thuật nằm trong menu tài khoản, mục **Công cụ chuyên gia**: Quyền kiểm tra (phạm vi quét), Lịch sử chạy, Danh mục API, Nhập kết quả, Kiwi TCMS, Tài khoản và nhật ký.

## Kiến trúc

```mermaid
flowchart LR
  S[Tài liệu OpenAPI] --> C[Danh mục API]
  M[Lưu lượng app di động<br/>HAR hoặc proxy lab] -- endpoint ngoài tài liệu --> C
  C --> L[LLM đề xuất ca]
  L --> H{Người duyệt}
  H -- ca được nhận --> G[Mẫu request cố định<br/>và hồ sơ lab]
  G --> Q[runner]
  P[pytest] --> Q
  Q -- cổng phạm vi --> T[Lab Mobile v1 và v2]
  Q -- REST v2 --> N[engine<br/>Newman và Scope Gateway]
  N -- bản sao Mobile không có mạng --> T
  Q -- kết luận từ phản hồi --> D[(PostgreSQL)]
  R[Báo cáo từ công cụ khác] --> D
  D --> X[LLM giải thích lỗi]
  D --> E[Báo cáo HTML, SARIF]
  D <--> K[Kiwi TCMS]
```

Collection crAPI trong `postman/` và mục tiêu crAPI, Juice Shop chưa chạy được từ Portal.

| Đường dẫn | Vai trò |
| --- | --- |
| `frontend/` | Portal React/Vite: `pages/`, `ui/` (khung trang và thành phần), `lib/` (client API, đường dẫn, câu chữ cho người dùng ở `plain.ts`), `n52.css`; `public/theme/` là CSS và font tải từ supertokens.com bằng `wget` rồi sửa tại chỗ (thuộc bản quyền SuperTokens, xem ghi chú đầu `n52.css`) |
| `backend/` | API TypeScript: `src/reports/` (nhập và đọc báo cáo), `src/kiwi/` (XML-RPC và đồng bộ), `src/auth/`, `src/users/`, `src/scopes/` (đăng nhập, tài khoản, phạm vi quét), `src/runs/` (hàng đợi), `src/runner/` (tiến trình chạy kiểm thử), `src/specs/` và `src/traffic/` (OpenAPI, lưu lượng app), `src/llm/`, `src/proposals/`, `src/explain/` (mô hình ngôn ngữ), `src/generated/` (mẫu request của ca AI) |
| `shared/` | Hợp đồng báo cáo, vai trò, phạm vi quét và danh mục bộ kiểm thử dùng chung cho Portal và API |
| `database/` | Migration, seed và hướng dẫn PostgreSQL |
| `engine/` | Newman Engine và Scope Gateway. Gói npm độc lập, xem [README](engine/README.md) |
| `targets/` | Ứng dụng lab để kiểm thử, xem [README](targets/README.md) |
| `scripts/` | `setup.mjs`, `start.mjs` |
| `kpi-evaluation/` | Ground truth, bằng chứng đã che và script tính KPI |
| `postman/` | Collection crAPI và environment mẫu |
| `docs/` | [Nghiên cứu crAPI](docs/phase1-crapi/README.md), `docs/security/` (threat model, checklist) |
| `infra/` | `portal/` (PostgreSQL cho máy mới), `kiwi/` (Kiwi TCMS) và `lab/` (Compose cho Mobile, Juice Shop, mitmproxy) |

`frontend` và `backend` là hai npm workspace dùng chung `package-lock.json`. `engine` cố ý nằm ngoài workspace: Docker image của nó build từ lockfile riêng và dùng phiên bản TypeScript khác. Chạy các lệnh dưới đây từ thư mục gốc.

| Lệnh | Tác dụng |
| --- | --- |
| `npm run setup`, `npm start` | Cài đặt lần đầu; chạy toàn bộ hệ thống |
| `npm run dev`, `npm run dev:api` | Chạy Portal (`5176`) và API (`8000`) |
| `npm run build`, `npm run check:api`, `npm run test:api` | Kiểm tra Portal và API |
| `npm run db:migrate`, `npm run user:set` | Cập nhật schema, tạo hoặc đặt lại tài khoản |
| `npm run runner:install`, `npm run runner` | Cài pytest vào `.venv` và chạy tiến trình thực thi kiểm thử |
| `npm run engine:setup` | Cài, build engine và Docker image của nó để chạy Newman từ Portal |
| `npm run engine:check`, `engine:test` | Typecheck và kiểm thử cục bộ của engine |
| `npm run lab:up`, `npm run lab:down` | Bật, tắt Mobile v1/v2 |

## Cài thủ công

Dùng khi đã có database riêng, thay cho `npm run setup`. Yêu cầu Node.js 24 và PostgreSQL 13+ (có thể chạy bằng Docker).

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

1. Trong `.env`, điền `MIGRATION_DATABASE_URL` (tài khoản sở hữu schema) và `DATABASE_URL` (tài khoản `n52_app`).
2. Chạy `npm run db:migrate`. Thêm `-- --seed` nếu cần dữ liệu mẫu. Lệnh dùng được cho cả database mới lẫn database đã có, xem [hướng dẫn CSDL](database/README.md).
3. Lần đầu, đặt mật khẩu cho `n52_app` như trong hướng dẫn CSDL.
4. Tạo quản trị viên đầu tiên. Lệnh sẽ hỏi mật khẩu (từ 12 ký tự, không hiện khi gõ):

   ```powershell
   npm run user:set -- --email ban@example.com --name "Ten cua ban" --role ADMIN
   ```

   Quên mật khẩu thì chạy lại đúng lệnh này để đặt lại.
5. Chạy `npm start`. Nếu database là container Docker, đặt `N52_DB_CONTAINER` trong `.env` để lệnh tự bật nó; nếu `ollama` không có trong PATH, đặt `OLLAMA_BIN`. Vẫn có thể chạy riêng `npm run dev:api`, `npm run dev` và `npm run runner`.

API chỉ lắng nghe ở `127.0.0.1:8000`; Vite chuyển tiếp `/api` cùng origin. Nếu cổng này đã được dùng, đặt `N52_API_PORT` trong `.env` gốc và khởi động lại. Chưa đưa Portal ra Internet: bản này chưa có cấu hình HTTPS và reverse proxy.

## Tài khoản và phạm vi quét

| Vai trò | Quyền |
| --- | --- |
| `VIEWER` | Xem báo cáo, re-test, trạng thái Kiwi và phạm vi quét |
| `ANALYST` | Thêm: nhập báo cáo, đồng bộ Kiwi, yêu cầu phạm vi quét |
| `ADMIN` | Thêm: duyệt, từ chối, thu hồi phạm vi; quản lý tài khoản; xem nhật ký |

- Phiên đăng nhập kéo dài 8 giờ. Khóa tài khoản hoặc đặt lại mật khẩu sẽ kết thúc mọi phiên của người đó; đổi vai trò có hiệu lực ngay.
- Phạm vi quét ghi rõ phiên bản mục tiêu, địa chỉ, endpoint, tài khoản lab, giới hạn request và thời hạn (tối đa 30 ngày). **Người yêu cầu không được tự duyệt**, kể cả ADMIN, nên nhóm cần ít nhất hai tài khoản.
- Nội dung đã gửi duyệt không sửa được; muốn thay đổi phải tạo yêu cầu mới. Đổi địa chỉ mục tiêu làm phạm vi cũ mất hiệu lực.
- PostgreSQL từ chối mọi lượt chạy không có phạm vi còn hiệu lực, kể cả khi API có lỗi. Báo cáo nhập từ ngoài không cần phạm vi.
- Chỉ ghi tên tài khoản lab. Không nhập mật khẩu hay token của lab vào Portal.

## Danh mục API

Trong **Công cụ chuyên gia → Danh mục API**, ANALYST chọn phiên bản mục tiêu và nhập tệp OpenAPI 3 dạng JSON (tối đa 500 KiB), ví dụ `targets/crapi/openapi-spec.json`. Portal liệt kê mọi endpoint, đánh dấu endpoint chưa có mục kiểm tra và endpoint cần đăng nhập, trỏ tới một đối tượng cụ thể nhưng chưa được kiểm tra quyền sở hữu.

- Có kiểm tra nghĩa là bộ kiểm thử có mục cho endpoint đó, **không có nghĩa là đã đạt**.
- Chỉ lưu phương thức, đường dẫn, tên và kiểu trường, cùng mã băm của tệp. Không lưu mô tả, ví dụ hay tệp gốc; không tải `$ref` bên ngoài hay gọi tới `servers`.
- Phần đường dẫn trong `servers` đầu tiên (ví dụ `/b2b/v2`) được ghép vào endpoint. Chưa hỗ trợ YAML và Swagger 2.0.
- **Lưu lượng từ app di động** (cùng màn): nhập tệp HAR hoặc tệp xuất của proxy lab để so những gì app thực sự gọi với tài liệu. Endpoint không có trong tài liệu được đánh dấu (OWASP API9). Chỉ lưu phương thức, đường dẫn (mã số thay bằng `{id}`) và mã trạng thái. Lấy lưu lượng lab: chạy `docker compose --env-file .env -f infra/lab/compose.yaml --profile proxy up -d mitmproxy`, cho client đi qua proxy (PowerShell: `$env:HTTP_PROXY="http://127.0.0.1:8080"; python targets/mobile-demo/app-client/mobile_client.py --base http://mobile-v2:8000`), rồi `python export_traffic.py` trong `targets/mobile-demo/proxy-scripts`. Cổng mặc định 8080; nếu Windows chặn, đổi `MITMPROXY_PORT`.
- Nhập tệp mới thay danh mục của phiên bản đó. Khi yêu cầu phạm vi quét, trong Quyền kiểm tra, nút **Lấy endpoint từ OpenAPI** điền sẵn danh sách; hãy bỏ bớt những endpoint không cần trước khi gửi duyệt (tối đa 100).

## Đề xuất ca kiểm thử bằng LLM

Dưới danh mục API, ANALYST (hoặc ở **Kiểm tra → Để AI gợi ý**) bấm **Nhờ AI gợi ý** để mô hình ngôn ngữ gợi ý ca cho các endpoint còn thiếu, tối đa 12 endpoint mỗi lần. Sau đó người dùng nhận hoặc loại từng đề xuất. **Đề xuất không bao giờ tự chạy**; chỉ ca được người nhận mới vào bộ kiểm thử **AI** (xem phần dưới).

| | Trên máy này (mặc định) | Dịch vụ bên ngoài |
| --- | --- | --- |
| Bật | Cài [Ollama](https://ollama.com/download), chạy `ollama pull qwen3:4b` | Đặt cả ba biến `LLM_CLOUD_*` trong `.env` |
| Ai dùng được | ANALYST, ADMIN | Chỉ ADMIN, xác nhận từng lần |
| Dữ liệu rời khỏi máy | Không | Đề xuất: phương thức, đường dẫn, tên và kiểu trường của tối đa 12 endpoint. Giải thích: phương thức, đường dẫn, loại lỗi, kết luận, mã kết quả và mã HTTP của một mục |

- Địa chỉ mục tiêu, tên ứng dụng, tên tệp, tài khoản và kết quả kiểm thử không bao giờ được gửi cho mô hình. Tên trường và đường dẫn vẫn có thể nhạy cảm: **chỉ bật dịch vụ bên ngoài khi chủ sở hữu API đồng ý**.
- Ollama lỗi thì Portal báo lỗi, **không tự chuyển sang dịch vụ bên ngoài**. Portal cũng từ chối model cloud của Ollama; nên đặt `OLLAMA_NO_CLOUD=1` cho Ollama để chắc chắn hơn.
- Nhật ký ghi mỗi lần tạo: người yêu cầu, nhà cung cấp, model và có gửi ra ngoài hay không.
- `qwen3:4b` cần khoảng 4 GB RAM trống và 5–10 phút cho 12 endpoint khi chạy bằng CPU. Đổi model bằng `LLM_LOCAL_MODEL`.
- Thêm nhà cung cấp khác: viết một hàm trả về `Provider` trong `backend/src/llm/providers.ts` và thêm vào `configuredProviders()`.

## Chạy kiểm thử từ Portal

Có ba bộ kiểm thử cho Mobile v1 và v2:

| Bộ | Chạy ở đâu | Phạm vi |
| --- | --- | --- |
| **pytest** (`targets/mobile-demo/tests`) | Lab đang chạy ở `127.0.0.1:8001`, `8002` | 12 mục, cần alice, bob và admin; vài giây |
| **Newman** (`targets/mobile-demo/postman`, qua `engine/`) | Bản sao tạm của cùng image, không có mạng, xóa sau khi chạy | 7 mục, chỉ dùng alice; khoảng 1 phút |

| **AI** (ca đã được người duyệt) | Lab đang chạy, qua cùng cổng phạm vi như pytest | Theo các ca đã nhận; Portal tính sẵn phạm vi |

pytest và Newman dùng chung mã luật, nên cùng một mục kiểm tra so sánh được giữa hai công cụ. Ca AI dùng mã luật riêng (`ai-…`), so sánh được giữa v1 và v2. Cần Python 3.12 và Docker.

1. Đặt `MOBILE_V2_JWT_SECRET` trong `.env`, rồi chạy `npm run lab:up` và `npm run runner:install` (một lần). Muốn dùng Newman thì chạy thêm `npm run engine:setup`.
2. Mở thêm terminal, chạy `npm run runner`. Mỗi database chỉ có một runner; các lượt chạy lần lượt.
3. ANALYST vào **Kiểm tra**, chọn ứng dụng, nội dung rồi bấm **Gửi yêu cầu**. Một ADMIN khác bấm **Đồng ý**.
4. Bấm **Bắt đầu**. Lượt hoàn tất xuất hiện trong **Kết quả**, dùng được cho So sánh và Kiwi. Muốn tự chọn từng endpoint thì dùng **Quyền kiểm tra** và **Lịch sử chạy** trong Công cụ chuyên gia.

- API không gọi tới mục tiêu. Với pytest, runner gửi mọi request qua một cổng chỉ cho đi method và endpoint đã duyệt, đếm giới hạn request, và kiểm tra lại phạm vi **trước từng request**: thu hồi hoặc hủy là dừng ngay, kết quả dở dang bị bỏ.
- Với Newman, runner cấp cho engine bản duyệt lập từ phạm vi trong Portal và rút lại khi phạm vi bị thu hồi. Engine đọc lại bản duyệt trước từng request. Kết quả chỉ được lưu khi engine báo `COMPLETED` và `MATCH`, tức là chính mục tiêu đã ghi nhận đúng các request đó.
- pytest chỉ kiểm thử địa chỉ `http` trên chính máy này (`127.0.0.1`, `localhost`).
- **Kết luận lấy từ phản hồi của mục tiêu, không lấy từ trạng thái của pytest.** Trên v1, pytest `passed` nghĩa là lỗi cài sẵn vẫn còn, nên Portal ghi `FAIL`.
- `PASS` chỉ được ghi khi request hợp lệ đối chứng cũng thành công. Mục tiêu hỏng hoặc runner dùng sai khóa JWT cho ra `ERROR`. Test cần endpoint hay tài khoản ngoài phạm vi được ghi `SKIPPED`.
- pytest dùng chung lab đang chạy và để lại dữ liệu trong bộ nhớ của nó; khởi động lại lab để về trạng thái ban đầu.

## Ca AI, giải thích và báo cáo

Mô hình chỉ chọn **endpoint và loại lỗi**. Request được dựng từ mẫu cố định trong `backend/src/generated/` và hồ sơ lab `targets/<ứng dụng>/lab-profile.json` (tài khoản giả, mã đối tượng mỗi tài khoản sở hữu, thao tác dành cho admin, trường nhạy cảm, body mẫu hợp lệ và không hợp lệ).

- Tự động hóa được: BOLA, xác thực, BFLA (chỉ thao tác khai trong `admin_operations`), BOPLA (lộ trường hoặc tự gán quyền), kiểm tra dữ liệu vào và xử lý lỗi. Loại khác, request `DELETE` và ca thiếu dữ liệu trong hồ sơ được liệt kê kèm lý do, không bị tính là đạt.
- Kết luận theo quy tắc cố định; `PASS` chỉ khi request đối chứng hợp lệ thành công. Ca gửi dữ liệu có thể thay đổi lab; khởi động lại lab để về trạng thái ban đầu.
- Thêm ứng dụng mới: viết thêm một `lab-profile.json` với `target_id` của ứng dụng; lab phải chạy trên chính máy này.
- **Trợ lý AI** có ở mục `FAIL` và `ERROR`. Đây là gợi ý, có thể sai; nó không đổi kết quả đã ghi.
- Báo cáo để đọc là một tệp HTML, in ra PDF từ trình duyệt. **SARIF 2.1.0** dùng cho công cụ đọc kết quả bảo mật như GitHub code scanning.

## Nhập và re-test

Có thể nhập kết quả từ công cụ khác. Trong **Công cụ chuyên gia → Nhập kết quả**, chọn ứng dụng và phiên bản rồi nhập JSON theo [file minh họa](backend/examples/report.json). Đây là ví dụ hợp đồng, không phải kết quả kiểm thử thật. Các run seed được đánh dấu riêng và không đại diện cho một lần chạy thật.

- `GET /api/targets`, `GET /api/scans` và `GET /api/scans/:id`: đọc dữ liệu từ PostgreSQL.
- `POST /api/reports`: nhận JSON `{ target_version_id, checks }`. Mỗi check gồm `rule_id` ổn định, HTTP `method`, `endpoint` chuẩn hóa (chỉ path template, không query/fragment), `category`, `severity`, `result` và `status_code` tùy chọn. Tối đa 1.000 check. Không gửi request/response gốc, token, cookie, credentials hay dữ liệu người dùng.
- `run` tùy chọn gồm `source_run_id` (mã duy nhất trong từng phiên bản, nên kèm tên nguồn, ví dụ `newman:build-42`), `started_at` và `finished_at` theo ISO 8601 kèm múi giờ. Lần đầu trả 201, gửi lại cùng báo cáo theo đúng thứ tự trả 200 với cùng ID. Đổi nội dung mà dùng lại mã trả 409. Thiếu `run` thì mỗi lần nhập tạo báo cáo mới và không ghi thời gian chạy giả.
- Mỗi ca có thể thêm `evidence` gồm `actor` (`SYSTEM`, `USER_A`, `USER_B`), `expected` và `observed` là mã trong [danh mục dùng chung](shared/report.ts), không phải văn bản tự do. Xem ví dụ trong màn nhập. Ngoài các nhóm OWASP còn có `INPUT_VALIDATION`, `ERROR_HANDLING`, `TLS`, `CORS`, `LOGGING`. Việc nhận kết quả không có nghĩa đã chạy những kiểm thử đó.
- Giữ nguyên `rule_id`, method, template và category giữa các phiên bản để so sánh đúng. `ERROR`, `SKIPPED` và check thiếu một phía không được tính là đã sửa.
- `GET /api/kiwi/:id`, `POST /api/kiwi/:id/push`, `POST /api/kiwi/:id/pull`: trạng thái, gửi kết quả và đọc lại trạng thái thực thi trên Kiwi. Mọi thao tác ghi dùng `Content-Type: application/json`, cần phiên đăng nhập và phải đến từ chính Portal.

## Kiwi TCMS

Có thể dùng Kiwi đang chạy hoặc dựng image [N5.2 Kiwi](infra/kiwi/Dockerfile) bằng `docker compose -f infra/kiwi/compose.yaml up -d --build`. Trước khi chạy Compose, thiết lập ba secret `KIWI_DB_PASSWORD`, `KIWI_DB_ROOT_PASSWORD`, `KIWI_SECRET_KEY` qua môi trường Compose. Stack dùng volume độc lập và HTTPS ở `127.0.0.1:19443`. Lần đầu chạy:

```powershell
docker compose -f infra/kiwi/compose.yaml exec web python manage.py migrate
docker compose -f infra/kiwi/compose.yaml exec web python manage.py createsuperuser
```

Tạo Classification, Product/Version, Test Plan, Build và các Test Case **CONFIRMED** trong Kiwi. Cấp quyền đọc plan/case, tạo run, thêm case và cập nhật execution cho tài khoản tích hợp. Cấu hình `KIWI_*` trong `.env`, rồi khởi động lại API.

Mỗi phiên bản mục tiêu có Test Plan và Build riêng, khai báo trong `KIWI_TARGETS` dạng `<id phiên bản>:<plan>:<build>`, cách nhau bằng dấu phẩy. Ví dụ Mobile v1 và v2 của dữ liệu mẫu:

```
KIWI_TARGETS=20000000-0000-0000-0000-000000000003:2:6,20000000-0000-0000-0000-000000000004:3:8
```

Phiên bản không có trong danh sách thì Portal không gửi lên Kiwi, để kết quả không bị ghi nhầm Build.

Chứng chỉ đi kèm image có thể không khớp `localhost`. Dùng Compose override để mount chứng chỉ và khóa của hostname đã cấu hình vào `/Kiwi/ssl/localhost.crt` và `/Kiwi/ssl/localhost.key` dưới dạng chỉ đọc để chúng tồn tại khi tạo lại container. Khóa phải đọc được bởi UID `1001`; không commit khóa. Với CA nội bộ, đặt `NODE_EXTRA_CA_CERTS` trỏ tới file CA PEM trong `.env` gốc hoặc môi trường shell, rồi chạy `npm run dev:api`. Lệnh này nạp biến môi trường trước khi khởi động tiến trình API. Không tắt kiểm tra TLS.

Trong **Công cụ chuyên gia → Kiwi TCMS**, chọn báo cáo. Mỗi mục kiểm tra cần một ca **CONFIRMED** trong Test Plan của phiên bản đó, ghép theo mã `[N52:…]` ở đầu tiêu đề; phần sau mã sửa tùy ý. ADMIN bấm **Tạo ca còn thiếu trong Kiwi** để Portal tạo và thêm vào Test Plan (tài khoản tích hợp cần thêm quyền tạo test case và thêm case vào plan). Ca đã có được dùng lại, không bị sửa. Cũng có thể tạo tay theo tiêu đề trong bảng **Ánh xạ ca kiểm thử**.

**Push** tạo hoặc dùng lại Test Run dưới plan/build đã cấu hình và ghi kết quả vào ca đã xác nhận. **Pull** đọc lại trạng thái thực thi từ Kiwi và lưu riêng trong `kiwi_execution_snapshots`; không ghi đè kết quả báo cáo gốc. Nếu sửa trạng thái trực tiếp trên Kiwi và chỉ muốn đọc lại, dùng Pull, không dùng Push.

## Kiểm tra

GitHub Actions (`.github/workflows/ci.yml`) chạy kiểm tra Portal và API với PostgreSQL bỏ đi, pytest trên Mobile v1 và v2, và test của `engine/`.

```powershell
npm run build
npm run check:api
npm run test:api
```

Đặt `N52_TEST_DATABASE_URL` tới một database **bỏ đi** tên `n52_check` đã chạy `npm run db:migrate -- --seed` để chạy thêm kiểm thử tích hợp PostgreSQL. Test ghi dữ liệu vào database đó.

## Giới hạn

- Portal chỉ chạy trên máy (loopback): chưa có HTTPS, reverse proxy hay cấu hình triển khai.
- Chỉ kiểm thử lab đã đăng ký. crAPI và Juice Shop chưa chạy được từ Portal.
- `qwen3:4b` trên CPU mất vài phút cho mỗi lần đề xuất; ý tưởng, mức độ và lời giải thích có thể sai.
- Kết quả đạt chỉ nói về các mục đã chạy, không chứng minh API an toàn.
