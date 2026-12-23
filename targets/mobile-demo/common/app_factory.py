"""Shared FastAPI implementation with deliberately different security modes."""
from __future__ import annotations

import hashlib
import hmac
import logging
import os
import re
import secrets
import time
from typing import Any

import jwt
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from common.schemas import (
    Credentials,
    ErrorResponse,
    HealthResponse,
    OrderResponse,
    ProfileUpdate,
    TokenResponse,
    UserCreated,
    UserResponse,
)

LOGGER = logging.getLogger("cap3.mobile_api")
V1_LAB_SECRET = "cap3-mobile-v1-insecure-signing-secret"
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
USERNAME_RE = re.compile(r"^[A-Za-z0-9_]+$")
FIXTURE_PASSWORDS = {
    "alice": "alice-pass-123",
    "bob": "bob-pass-123",
    "admin": "admin-pass-123",
}


class SafeRequestLogMiddleware:
    """Pure ASGI middleware; records metadata without buffering request/response data."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return
        started = time.perf_counter()
        status_code = 500

        async def capture_status(message):
            nonlocal status_code
            if message.get("type") == "http.response.start":
                status_code = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, capture_status)
        finally:
            route = scope.get("route")
            safe_path = getattr(route, "path", "<unmatched>")
            LOGGER.info(
                "api_request method=%s route=%s status=%s duration_ms=%.2f",
                scope.get("method", "?"),
                safe_path,
                status_code,
                (time.perf_counter() - started) * 1000,
            )


def _hash_password(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def _verify_password(password: str, stored: str, vulnerable: bool) -> bool:
    if vulnerable:
        return hmac.compare_digest(password, stored)
    try:
        scheme, salt_hex, digest_hex = stored.split("$", 2)
        if scheme != "scrypt":
            return False
        candidate = hashlib.scrypt(
            password.encode("utf-8"), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1
        ).hex()
        return hmac.compare_digest(candidate, digest_hex)
    except (ValueError, TypeError):
        return False


def _new_state(vulnerable: bool) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]]]:
    users: dict[str, dict[str, Any]] = {}
    for user_id, (username, email, role) in enumerate(
        (
            ("alice", "alice@example.test", "user"),
            ("bob", "bob@example.test", "user"),
            ("admin", "admin@example.test", "admin"),
        ),
        start=1,
    ):
        password = FIXTURE_PASSWORDS[username]
        users[username] = {
            "id": user_id,
            "username": username,
            "password": password if vulnerable else _hash_password(password),
            "role": role,
            "email": email,
            "is_admin": role == "admin",
        }
    orders = {
        "1001": {"id": "1001", "owner_id": 1, "item": "phone case", "total": 19.99},
        "1002": {"id": "1002", "owner_id": 2, "item": "charger", "total": 29.99},
    }
    return users, orders


def _validated_v2_secret(secret: str | None) -> str:
    if not secret or len(secret) < 32:
        raise RuntimeError("JWT_SECRET must be set to a random value of at least 32 characters for v2")
    if secret == V1_LAB_SECRET or re.search(r"change[-_]this|replace[-_]with|example[-_]secret|insecure", secret, re.I):
        raise RuntimeError("JWT_SECRET is a placeholder or known lab secret; configure a unique v2 secret")
    return secret


def create_app(version: str, secret: str | None = None) -> FastAPI:
    if version not in {"v1", "v2"}:
        raise ValueError("version must be 'v1' or 'v2'")
    vulnerable = version == "v1"
    if vulnerable:
        signing_secret = secret or os.getenv("JWT_SECRET") or V1_LAB_SECRET
    else:
        signing_secret = _validated_v2_secret(secret if secret is not None else os.getenv("JWT_SECRET"))
    try:
        configured_ttl = max(60, int(os.getenv("JWT_TTL_SECONDS", "900")))
    except ValueError as exc:
        raise RuntimeError("JWT_TTL_SECONDS must be an integer") from exc
    ttl = configured_ttl if vulnerable else min(configured_ttl, 900)
    default_port = "8001" if vulnerable else "8002"

    app = FastAPI(
        title=f"Mobile Demo API {version}",
        version="1.0.0",
        servers=[{"url": os.getenv("OPENAPI_SERVER_URL", f"http://127.0.0.1:{default_port}")}],
    )
    cors_origins = [
        origin.strip()
        for origin in os.getenv(
            "MOBILE_CLIENT_ORIGINS",
            "http://127.0.0.1:5173,http://localhost:5173",
        ).split(",")
        if origin.strip()
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )
    users, orders = _new_state(vulnerable)

    def reset_state() -> None:
        nonlocal users, orders
        users, orders = _new_state(vulnerable)

    app.state.reset_state = reset_state
    app.state.version = version

    # Only route templates, status and elapsed time are logged; headers, body,
    # query parameters and raw path values may contain credentials or PII.
    app.add_middleware(SafeRequestLogMiddleware)

    def _token_from_header(authorization: str | None) -> dict[str, Any]:
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(status_code=401, detail="authentication required")
        token = authorization.split(" ", 1)[1].strip()
        try:
            options = {"verify_exp": not vulnerable, "require": ["sub", "exp", "iat"]}
            return jwt.decode(token, signing_secret, algorithms=["HS256"], options=options)
        except jwt.PyJWTError as exc:
            raise HTTPException(status_code=401, detail="invalid or expired token") from exc

    def _actor(authorization: str | None) -> dict[str, Any]:
        claims = _token_from_header(authorization)
        user = next((entry for entry in users.values() if str(entry["id"]) == str(claims.get("sub"))), None)
        if user is None:
            raise HTTPException(status_code=401, detail="invalid or expired token")
        return user

    def _user_response(user: dict[str, Any]) -> dict[str, Any]:
        if vulnerable:
            return dict(user)
        return {key: user[key] for key in ("id", "username", "email", "role")}

    @app.get("/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        return HealthResponse()

    @app.post(
        "/api/register",
        status_code=201,
        response_model=UserCreated,
        responses={409: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
    )
    def register(body: Credentials) -> UserCreated:
        username = body.username
        password = body.password
        if not vulnerable and (
            not 3 <= len(username) <= 40
            or not USERNAME_RE.fullmatch(username)
            or not 10 <= len(password) <= 128
        ):
            raise HTTPException(status_code=422, detail="invalid registration input")
        if username in users:
            raise HTTPException(status_code=409, detail="registration unavailable")
        user_id = max((entry["id"] for entry in users.values()), default=0) + 1
        users[username] = {
            "id": user_id,
            "username": username,
            "password": password if vulnerable else _hash_password(password),
            "role": "user",
            "email": f"{username}@example.test",
            "is_admin": False,
        }
        return UserCreated(id=user_id, username=username)

    @app.post(
        "/api/login",
        response_model=TokenResponse,
        responses={401: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
    )
    def login(body: Credentials) -> TokenResponse:
        user = users.get(body.username)
        if user is None or not _verify_password(body.password, user["password"], vulnerable):
            raise HTTPException(status_code=401, detail="invalid credentials")
        now = int(time.time())
        token = jwt.encode(
            {"sub": str(user["id"]), "iat": now, "exp": now + ttl},
            signing_secret,
            algorithm="HS256",
        )
        return TokenResponse(access_token=token)

    @app.get(
        "/api/users/{user_id}",
        response_model=UserResponse,
        response_model_exclude_none=True,
        responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}, 404: {"model": ErrorResponse}},
    )
    def get_user(user_id: int, authorization: str | None = Header(None)) -> UserResponse:
        actor = _actor(authorization)
        user = next((entry for entry in users.values() if entry["id"] == user_id), None)
        if user is None:
            raise HTTPException(status_code=404, detail="user not found")
        if not vulnerable and actor["id"] != user_id and actor["role"] != "admin":
            raise HTTPException(status_code=403, detail="forbidden")
        return _user_response(user)  # type: ignore[return-value]

    @app.get(
        "/api/orders/{order_id}",
        response_model=OrderResponse,
        response_model_exclude_none=True,
        responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}, 404: {"model": ErrorResponse}},
    )
    def get_order(order_id: str, authorization: str | None = Header(None)) -> OrderResponse:
        actor = _actor(authorization)
        order = orders.get(order_id)
        if order is None:
            raise HTTPException(status_code=404, detail="order not found")
        if not vulnerable and actor["id"] != order["owner_id"] and actor["role"] != "admin":
            raise HTTPException(status_code=403, detail="forbidden")
        if not vulnerable:
            order = {key: value for key, value in order.items() if key != "owner_id"}
        return order  # type: ignore[return-value]

    @app.patch(
        "/api/users/{user_id}",
        response_model=UserResponse,
        response_model_exclude_none=True,
        responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}, 404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
    )
    def update_user(
        user_id: int,
        body: ProfileUpdate,
        authorization: str | None = Header(None),
    ) -> UserResponse:
        actor = _actor(authorization)
        user = next((entry for entry in users.values() if entry["id"] == user_id), None)
        if user is None:
            raise HTTPException(status_code=404, detail="user not found")
        if not vulnerable and actor["id"] != user_id and actor["role"] != "admin":
            raise HTTPException(status_code=403, detail="forbidden")
        updates = body.model_dump(exclude_unset=True)
        if not vulnerable:
            if "role" in updates or "is_admin" in updates:
                raise HTTPException(status_code=422, detail="privileged properties are not writable")
            if "email" in updates and (updates["email"] is None or not EMAIL_RE.fullmatch(updates["email"])):
                raise HTTPException(status_code=422, detail="invalid email")
        user.update(updates)
        return _user_response(user)  # type: ignore[return-value]

    @app.get(
        "/api/admin/users",
        response_model=list[UserResponse],
        response_model_exclude_none=True,
        responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}},
    )
    def admin_users(authorization: str | None = Header(None)) -> list[dict[str, Any]]:
        actor = _actor(authorization)
        if not vulnerable and actor["role"] != "admin":
            raise HTTPException(status_code=403, detail="forbidden")
        return [_user_response(user) for user in users.values()]

    if vulnerable:
        @app.get("/debug/config")
        def debug_config() -> dict[str, Any]:
            # Intentionally vulnerable lab-only endpoint; evidence/logging redacts the value.
            return {"debug": True, "jwt_secret": signing_secret, "user_count": len(users)}

    return app
