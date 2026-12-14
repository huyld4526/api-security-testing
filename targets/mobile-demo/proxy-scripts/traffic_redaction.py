"""Pure standard-library helpers for safe mitmproxy capture records."""
from __future__ import annotations

import json
import re
from urllib.parse import urlsplit, urlunsplit
from typing import Any

SENSITIVE_KEY = re.compile(r"password|token|secret|authorization|cookie|email|phone|address|api.?key|username|full.?name|first.?name|last.?name", re.I)
EMAIL = re.compile(r"\b[^\s@/]+@[^\s@/]+\.[^\s@/]+\b")
JWT = re.compile(r"(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?![A-Za-z0-9_-])")
BEARER = re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~-]+")


def redact_value(value: Any, key: str = "") -> Any:
    if SENSITIVE_KEY.search(key):
        return "<redacted>"
    if isinstance(value, dict):
        return {str(k): redact_value(v, str(k)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(item) for item in value]
    if isinstance(value, str):
        return EMAIL.sub("<redacted-email>", JWT.sub("<redacted-jwt>", BEARER.sub("Bearer <redacted>", value)))
    return value


def redact_headers(headers: Any) -> dict[str, str]:
    result = {}
    for key, value in headers.items():
        name, raw = str(key), str(value)
        result[name] = "<redacted>" if SENSITIVE_KEY.search(name) else str(redact_value(raw))
    return result


def redact_body(raw: bytes | None, content_type: str = "") -> Any:
    if not raw:
        return None
    if "json" not in content_type.lower():
        return "<omitted: non-JSON body>"
    try:
        return redact_value(json.loads(raw.decode("utf-8", errors="strict")))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return "<omitted: invalid JSON body>"


def safe_url(url: str) -> str:
    parts = urlsplit(url)
    host = parts.hostname or ""
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"
    netloc = f"{host}:{parts.port}" if parts.port else host
    path = EMAIL.sub("<redacted-email>", JWT.sub("<redacted-jwt>", parts.path))
    return urlunsplit((parts.scheme, netloc, path, "", ""))


def backend_version(url: str) -> str:
    try:
        port = urlsplit(url).port
    except ValueError:
        return "unknown"
    return {8001: "v1", 8002: "v2"}.get(port, "unknown")
