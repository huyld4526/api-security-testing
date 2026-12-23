# Ứng dụng lab

Chỉ dùng trong lab cục bộ được phép. Không đưa Mobile v1, crAPI hay Juice Shop ra Internet.

| Target | Mục đích | Cổng mặc định |
| --- | --- | --- |
| [`mobile-demo/`](mobile-demo/README.md) | Backend v1 (có lỗi cố ý), v2 (đã vá) và client web mobile-first. **Target chính của đề tài.** | 8001, 8002, client 5173 |
| [`crapi/`](crapi/README.md) | OpenAPI của OWASP crAPI. Chạy bằng Compose upstream riêng | 8888 |
| [`juice-shop/`](juice-shop/README.md) | OpenAPI và service tùy chọn của OWASP Juice Shop | 3000 |

## Chạy Mobile v1 và v2

Trong `.env` ở thư mục gốc, đặt `MOBILE_V2_JWT_SECRET` thành chuỗi ngẫu nhiên từ 32 ký tự trở lên, rồi chạy `npm run lab:up`.

## Kiểm thử hồi quy

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
cd targets\mobile-demo
$env:VERSION = "v1"; ..\..\.venv\Scripts\python -m pytest -q tests
$env:VERSION = "v2"; ..\..\.venv\Scripts\python -m pytest -q tests
```

Test chạy trong tiến trình, không cần Docker. Mỗi lần chạy ghi một file bằng chứng đã che vào `kpi-evaluation/evidence/`.
