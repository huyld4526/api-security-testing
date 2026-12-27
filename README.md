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

## Kiểm thử API của bạn

Cần ba thứ: địa chỉ API đang chạy, tệp mô tả API, hai tài khoản thử thông thường, mỗi tài khoản có vài dữ liệu riêng (ví dụ một đơn hàng). Không cần viết code hay dùng AI.

1. **Kiểm tra → Thêm API của bạn**: tên, phiên bản, môi trường, địa chỉ.
2. **Đưa tài liệu API**: OpenAPI 3 (JSON, YAML) hoặc Postman Collection v2.1. FastAPI có sẵn ở `/openapi.json`, NestJS ở `/api-json`, Spring Boot ở `/v3/api-docs`.
3. **Khai báo tài khoản thử**: chọn một kiểu là Bearer token có sẵn, đăng nhập bằng tên và mật khẩu, hoặc API key/cookie trong header. Thêm tài khoản quản trị nếu muốn kiểm tra chức năng quản trị.
4. **Xem hệ thống sẽ kiểm tra gì**: danh sách phép thử được tạo từ tài liệu, và những thao tác chưa kiểm tra được kèm lý do.
5. **Xin phép**, một ADMIN khác bấm **Đồng ý**, rồi **Bắt đầu**.

| Phép thử | Cách kết luận |
| --- | --- |
| A đọc dữ liệu của B (BOLA) | So phản hồi A nhận được với phản hồi của chính B. Trả 200 kèm thông báo lỗi hoặc dữ liệu của A thì không tính là lỗi |
| Không đăng nhập, token bị sửa | Không được nhận cùng dữ liệu với người đăng nhập đúng |
| Người dùng thường gọi chức năng quản trị (BFLA) | Không được nhận dữ liệu của quản trị viên |
| Lộ trường bí mật (BOPLA) | Phản hồi không chứa trường như `password`, `jwt_secret` |

- **Chỉ gửi request đọc (GET)**, trừ bước đăng nhập. Thao tác tạo, sửa, xóa được liệt kê là chưa kiểm tra.
- ID dữ liệu của từng tài khoản được lấy từ thao tác danh sách, ví dụ `GET /orders` cho `GET /orders/{id}`. Không tìm được thì mục đó là **Chưa rõ**; có thể điền tay.
- Token và mật khẩu được mã hóa bằng `N52_SECRET_KEY` trong `.env`, không hiển thị lại và chỉ gửi tới địa chỉ API đã khai báo. Đổi địa chỉ thì phải nhập lại. Hãy giữ bản sao khóa này; mất khóa thì phải nhập lại tài khoản.
- API trên máy này hoặc mạng nội bộ dùng được ngay. API trên Internet phải dùng `https` và được người quản lý máy chủ ghi tên miền vào `N52_ALLOWED_HOSTS`. Chỉ kiểm thử khi chủ API đồng ý, không dùng hệ thống đang phục vụ khách hàng.

Chưa có API để thử? Chạy API mẫu có lỗi cài sẵn, rồi thêm `http://127.0.0.1:8090` với đăng nhập `/v1/login`, token ở `data.access_token`, tài khoản `lan` / `lan-password`, `minh` / `minh-password`, quản trị `root` / `root-password`:

```powershell
node backend/tests/fixtures/shop.ts --description | Out-File -Encoding utf8 shop.json   # tài liệu để tải lên
node backend/tests/fixtures/shop.ts 8090
```

## Gửi request (thay cho thao tác hằng ngày trên Postman)

Mở **Gửi request**, dán địa chỉ rồi bấm **Gửi** (hoặc Ctrl+Enter). Cần vai trò ANALYST; VIEWER chỉ xem.

| Việc | Cách làm |
| --- | --- |
| Chuyển từ Postman | **Nhập** tệp Collection, Environment; cũng nhận OpenAPI 3 và lệnh cURL. Xuất ngược lại được cho Postman |
| Xác thực | Bearer, Basic, API key, OAuth 2.0 (client credentials, authorization code + PKCE, password); đặt chung cho thư mục hoặc bộ sưu tập |
| Nhiều môi trường | **Biến**: tạo môi trường, dùng `{{baseUrl}}` trong request. Tích **Bí mật** cho mật khẩu, token |
| Kiểm tra phản hồi | Tab **Kiểm tra**, không cần code; hoặc bấm **Chọn giá trị** ngay trên phản hồi. Script `pm.*` của Postman cũng chạy được |
| Nối nhiều request | **Lưu thành biến** một giá trị của phản hồi, rồi dùng `{{tên}}` ở request sau |
| Tìm request | **Ctrl+K** (Mac: ⌘K): gõ tên, địa chỉ, phương thức hoặc thư mục, không cần dấu; ↑ ↓ rồi Enter. Tìm trong mọi bộ sưu tập và các tab chưa lưu |
| Sao lưu, phục hồi | **Bộ sưu tập → Sao lưu tất cả** tải một tệp gồm mọi bộ sưu tập và môi trường. **Nhập** tệp đó để lấy lại mục đã mất; mục còn nguyên được bỏ qua, mục trùng tên được thêm thành bản "(khôi phục)" |
| Chạy cả bộ | Menu ⋮ → **Chạy tất cả request**: số lần, tệp dữ liệu CSV/JSON, báo cáo JUnit và JSON |
| Kiểm thử bảo mật | Menu ⋮ → **Kiểm thử bảo mật**: đưa danh sách thao tác sang phần kiểm tra phân quyền A/B |

- Bộ sưu tập và môi trường dùng chung trong nhóm. Khi người khác lưu bản mới, Portal báo ai lưu, lúc nào và khác ở mục nào; bạn chọn giữ cả hai, ghi đè hoặc dùng bản của họ. Request bạn chưa sửa tự cập nhật.
- Nháp nằm trong trình duyệt: còn sau khi tải lại, giống nhau giữa các cửa sổ, và tab đã đóng lấy lại được ở **Khôi phục nháp** (10 tab gần nhất). Xóa dữ liệu trình duyệt thì mất nháp.
- Tệp sao lưu **không chứa giá trị bí mật**, lịch sử gửi hay nháp chưa lưu. Đây không phải sao lưu database; xóa bộ sưu tập chưa từng sao lưu là mất hẳn.
- Giá trị bí mật được mã hóa bằng `N52_SECRET_KEY` và chỉ dùng cho người đã nhập. Mật khẩu hoặc token gõ thẳng vào phần xác thực và header dùng được ngay nhưng không được lưu. **Nội dung gửi (body) được lưu nguyên văn**, vì vậy hãy dùng biến bí mật ở đó.
- Request đi qua máy chủ của Portal nên không vướng CORS. Quy tắc địa chỉ giống phần kiểm thử: máy này và mạng nội bộ dùng ngay, Internet cần `N52_ALLOWED_HOSTS`. Request gửi tay không cần phê duyệt; nhật ký ghi ai đã gọi máy chủ nào mỗi ngày.
- Khác Postman: chưa có mock server, lịch chạy tự động, WebSocket, gRPC, chứng chỉ phía client, thư viện `lodash`/`CryptoJS` trong script.

### Chạy trong CI

Xuất bộ sưu tập (và môi trường) rồi chạy bằng dòng lệnh, không cần Portal hay database. Mã thoát khác 0 khi có mục không đạt.

```bash
npm run client -- shop.postman_collection.json -e test.postman_environment.json --junit report.xml
npm run client -- shop.json --var baseUrl=http://127.0.0.1:8001 -d users.csv --folder "Đơn hàng" --bail
```

Đưa bí mật vào bằng biến môi trường `N52_VAR_<tên>`, ví dụ trong GitHub Actions:

```yaml
- run: npm run client -- api/shop.json -e api/test.json --junit report.xml
  env:
    N52_VAR_password: ${{ secrets.TEST_PASSWORD }}
```

Chỉ chạy bộ sưu tập từ nguồn tin cậy: trên dòng lệnh, script không được cách ly hoàn toàn như trong trình duyệt.

## Các màn hình

Menu chính dành cho người dùng thường, viết bằng lời dễ hiểu:

- **Trang chủ**: ứng dụng đang có vấn đề gì, nên sửa gì trước. Số liệu gộp kết quả mới nhất của từng nội dung, từ mọi công cụ; không tính dữ liệu mẫu.
- **Kiểm tra**: thêm API của bạn, hoặc chọn ứng dụng đã có. Với lab Mobile: chọn nội dung (bộ có sẵn, bản sao cô lập hoặc **Để AI gợi ý**), xin phép, bắt đầu. Portal tự điền phạm vi cần xin; ADMIN khác mở cùng trang và bấm **Đồng ý**.
- **Gửi request**: gửi, lưu và chạy request như trên Postman.
- **Kết quả**: từng vấn đề, vì sao quan trọng, cách sửa, **Trợ lý AI**, **Copy Prompt cho AI Agent** và nút **Tải về** (HTML, SARIF, CSV, JSON).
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

Collection crAPI trong `postman/` chưa được thử từ Portal. crAPI và Juice Shop có thể khai báo như một API của bạn, nhưng chưa được kiểm chứng.

| Đường dẫn | Vai trò |
| --- | --- |
| `frontend/` | Portal React/Vite: `pages/`, `ui/` (khung trang và thành phần), `lib/` (client API, đường dẫn, câu chữ cho người dùng ở `plain.ts`), `n52.css`; `public/theme/` là CSS và font tải từ supertokens.com bằng `wget` rồi sửa tại chỗ (thuộc bản quyền SuperTokens, xem ghi chú đầu `n52.css`) |
| `backend/` | API TypeScript: `src/reports/` (nhập và đọc báo cáo), `src/kiwi/` (XML-RPC và đồng bộ), `src/auth/`, `src/users/`, `src/scopes/` (đăng nhập, tài khoản, phạm vi quét), `src/runs/` (hàng đợi), `src/runner/` (tiến trình chạy kiểm thử), `src/specs/` và `src/traffic/` (OpenAPI, lưu lượng app), `src/llm/`, `src/proposals/`, `src/explain/` (mô hình ngôn ngữ), `src/generated/` (mẫu request của ca AI), `src/targets/` (ứng dụng và địa chỉ được phép), `src/access/` (tài khoản thử, phép thử phân quyền tự sinh), `src/client/` (Gửi request, OAuth 2.0, dòng lệnh) |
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
| `npm run client -- <collection.json>` | Chạy bộ sưu tập trên dòng lệnh hoặc trong CI |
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
| `ANALYST` | Thêm: gửi request, sửa bộ sưu tập, thêm API, khai báo tài khoản thử, nhập báo cáo, đồng bộ Kiwi, yêu cầu phạm vi quét |
| `ADMIN` | Thêm: gỡ ứng dụng; duyệt, từ chối, thu hồi phạm vi; quản lý tài khoản; xem nhật ký |

- Phiên đăng nhập kéo dài 8 giờ. Khóa tài khoản hoặc đặt lại mật khẩu sẽ kết thúc mọi phiên của người đó; đổi vai trò có hiệu lực ngay.
- Phạm vi quét ghi rõ phiên bản mục tiêu, địa chỉ, endpoint, tài khoản lab, giới hạn request và thời hạn (tối đa 30 ngày). **Người yêu cầu không được tự duyệt**, kể cả ADMIN, nên nhóm cần ít nhất hai tài khoản.
- Nội dung đã gửi duyệt không sửa được; muốn thay đổi phải tạo yêu cầu mới. Đổi địa chỉ mục tiêu làm phạm vi cũ mất hiệu lực.
- PostgreSQL từ chối mọi lượt chạy không có phạm vi còn hiệu lực, kể cả khi API có lỗi. Báo cáo nhập từ ngoài không cần phạm vi.
- Phạm vi chỉ ghi vai trò tài khoản. Token và mật khẩu chỉ nhập ở bước **Khai báo tài khoản thử**, không ghi vào lý do hay ô khác.

## Danh mục API

Trong **Công cụ chuyên gia → Danh mục API**, ANALYST chọn phiên bản mục tiêu và nhập tệp OpenAPI 3 dạng JSON, YAML hoặc Postman Collection (tối đa 7 MB), ví dụ `targets/crapi/openapi-spec.json`. Portal liệt kê mọi endpoint, đánh dấu endpoint chưa có mục kiểm tra và endpoint cần đăng nhập, trỏ tới một đối tượng cụ thể nhưng chưa được kiểm tra quyền sở hữu.

- Có kiểm tra nghĩa là bộ kiểm thử có mục cho endpoint đó, **không có nghĩa là đã đạt**.
- Chỉ lưu phương thức, đường dẫn, tên và kiểu trường, cùng mã băm của tệp. Không lưu mô tả, ví dụ hay tệp gốc; không tải `$ref` bên ngoài hay gọi tới `servers`.
- Phần đường dẫn trong `servers` đầu tiên (ví dụ `/b2b/v2`) được ghép vào endpoint. Chưa hỗ trợ Swagger 2.0.
- **Lưu lượng từ app di động** (cùng màn): nhập tệp HAR hoặc tệp xuất của proxy lab để so những gì app thực sự gọi với tài liệu. Endpoint không có trong tài liệu được đánh dấu (OWASP API9). Chỉ lưu phương thức, đường dẫn (mã số thay bằng `{id}`) và mã trạng thái. Lấy lưu lượng lab: chạy `docker compose --env-file .env -f infra/lab/compose.yaml --profile proxy up -d mitmproxy`, cho client đi qua proxy (PowerShell: `$env:HTTP_PROXY="http://127.0.0.1:8080"; python targets/mobile-demo/app-client/mobile_client.py --base http://mobile-v2:8000`), rồi `python export_traffic.py` trong `targets/mobile-demo/proxy-scripts`. Cổng mặc định 8080; nếu Windows chặn, đổi `MITMPROXY_PORT`.
- Nhập tệp mới thay danh mục của phiên bản đó. Khi yêu cầu phạm vi quét, trong Quyền kiểm tra, nút **Lấy endpoint từ OpenAPI** điền sẵn danh sách; hãy bỏ bớt những endpoint không cần trước khi gửi duyệt (tối đa 300).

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

## Copy Prompt cho AI Agent

Mở một mục **Cần sửa** hoặc **Chưa rõ** trong **Kết quả**, bấm **Copy Prompt cho AI Agent** rồi dán vào Cursor, Windsurf, Claude Code... Có ba mục đích: kiểm tra phân quyền (BOLA/IDOR), lọc false-positive, sinh test case và bản vá.

- Prompt gồm method, endpoint, phiên bản, authRole, lỗi nghi ngờ, mã kết quả đã lưu và đặc tả OpenAPI nếu đã nhập. Portal không lưu request, response gốc; muốn có thì dán vào **Bổ sung vai trò, request, response**. Nội dung dán chỉ nằm trong trình duyệt.
- **Che token/dữ liệu nhạy cảm** bật sẵn mỗi lần mở: JWT, Bearer token, cookie, API key, mật khẩu, email, số điện thoại... được thay bằng nhãn như `[JWT_1]`. Cùng giá trị có cùng nhãn. Việc che dựa trên các mẫu đã biết (`shared/redact.ts`), nên hãy xem trước khi gửi cho dịch vụ cloud.

## Bộ kiểm thử có sẵn cho lab Mobile

Ngoài phép thử tự sinh, có ba bộ dành riêng cho Mobile v1 và v2:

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
- Thêm ca AI cho ứng dụng mới: viết thêm một `lab-profile.json` với `target_id` của ứng dụng; lab phải chạy trên chính máy này.
- **Trợ lý AI** có ở mục `FAIL` và `ERROR`. Đây là gợi ý, có thể sai; nó không đổi kết quả đã ghi.
- Báo cáo để đọc là một tệp HTML, in ra PDF từ trình duyệt. **SARIF 2.1.0** dùng cho công cụ đọc kết quả bảo mật như GitHub code scanning.

## Nhập và re-test

Có thể nhập kết quả từ công cụ khác. Trong **Công cụ chuyên gia → Nhập kết quả**, chọn ứng dụng và phiên bản rồi nhập JSON theo [file minh họa](backend/examples/report.json). Đây là ví dụ hợp đồng, không phải kết quả kiểm thử thật. Các run seed được đánh dấu riêng và không đại diện cho một lần chạy thật.

**Báo cáo ZAP:** chọn **ZAP JSON** và phiên bản đích. Nếu chưa có danh mục, nhập OpenAPI 3 hoặc Postman Collection trước. Chọn [Traditional JSON Report](https://www.zaproxy.org/docs/desktop/addons/report-generation/report-traditional-json/) có sẵn (tối đa 8 MiB). Trình duyệt chỉ nhận cảnh báo có cùng giao thức, máy chủ, cổng và khớp đường dẫn mẫu trong danh mục. Tệp gốc, query, giá trị tham số và bằng chứng thô không được tải lên.

- Hỗ trợ một phần [danh mục cảnh báo ZAP](https://www.zaproxy.org/docs/alerts/), gồm cookie, header, CORS, TLS và một số lỗi đầu vào. Màn hình đếm riêng các mục không hỗ trợ, không khớp, thông tin và báo nhầm. Cùng mã cảnh báo, phương thức và đường dẫn mẫu được gộp lại, chọn rủi ro cao nhất và độ tin cậy thấp nhất.
- Xem bằng chứng trong báo cáo gốc. Chọn **Đã xác minh lỗi** (`FAIL`), **Không nhập** hoặc giữ **Chưa rõ** (`ERROR`). Chỉ mã luật `zap-…`, phương thức, đường dẫn mẫu, loại, mức độ và kết luận được lưu cho mỗi mục. Mỗi lần lưu tạo báo cáo mới, dùng thời điểm nhập. So sánh hai báo cáo trong Portal; cảnh báo bị thiếu không phải bằng chứng đã sửa. Không có bước gọi ZAP hay quét API khi nhập.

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
- Phép thử tự sinh chỉ đọc (GET), chưa kiểm tra tạo, sửa, xóa; chưa đi hết danh sách phân trang; phần kiểm thử phân quyền chưa dùng được OAuth 2.0 (phần Gửi request đã có). Mới được thử trên API mẫu và lab Mobile, chưa có số liệu trên API thật.
- `qwen3:4b` trên CPU mất vài phút cho mỗi lần đề xuất; ý tưởng, mức độ và lời giải thích có thể sai.
- Kết quả đạt chỉ nói về các mục đã chạy, không chứng minh API an toàn.
