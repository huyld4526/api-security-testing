# Backend v2 — patched lab target

Entry point `app/main.py` delegates to the same shared implementation and schemas as v1. Startup requires `JWT_SECRET` set to a unique random value of at least 32 characters; missing, placeholder and known lab secrets are rejected. Compose binds host port 8002 to container port 8000. OpenAPI is generated from the app, not hand-maintained.
