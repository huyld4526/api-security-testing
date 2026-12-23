# Backend v1 — intentionally vulnerable lab

Entry point `app/main.py` delegates to the shared Mobile Demo implementation. ⚠️ Isolated localhost lab only; never expose to LAN/Internet or reuse in production. Compose binds host port 8001 to container port 8000. Fixture accounts: alice/alice-pass-123, bob/bob-pass-123, admin/admin-pass-123. OpenAPI is generated from the FastAPI app with `python targets/mobile-demo/scripts/export_openapi.py`.
