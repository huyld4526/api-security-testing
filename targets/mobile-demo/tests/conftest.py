"""One shared test harness for v1/v2, in-process or over an explicit BASE_URL."""
from __future__ import annotations

import importlib.util
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit

import pytest
from fastapi.testclient import TestClient

MOBILE_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = MOBILE_ROOT.parents[1]
VERSION = os.getenv("VERSION", "v1").lower()
BASE_URL = os.getenv("BASE_URL", "").strip()
if VERSION not in {"v1", "v2"}:
    raise RuntimeError("VERSION must be v1 or v2")

# A disposable test-only key is set only for in-process tests. Runtime v2 still
# refuses to start without an explicitly configured strong JWT_SECRET.
if not BASE_URL and VERSION == "v2" and not os.getenv("JWT_SECRET"):
    os.environ["JWT_SECRET"] = "unit-test-only-key-not-for-runtime-000000000000000000000000"
if VERSION == "v1" and not os.getenv("JWT_SECRET"):
    os.environ["JWT_SECRET"] = "cap3-mobile-v1-insecure-signing-secret"

sys.path.insert(0, str(MOBILE_ROOT))
backend_dir = MOBILE_ROOT / ("backend-v1-vuln" if VERSION == "v1" else "backend-v2-patched")
sys.path.insert(0, str(backend_dir))
main_path = backend_dir / "app" / "main.py"
module_spec = importlib.util.spec_from_file_location(f"cap3_{VERSION}_main", main_path)
if module_spec is None or module_spec.loader is None:
    raise RuntimeError(f"Could not load application from {main_path}")
app_module = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(app_module)
application = app_module.app

SECRET_KEYS = re.compile(r"password|token|secret|authorization|cookie|email|phone|address", re.I)
EMAIL_VALUE = re.compile(r"\b[^\s@]+@[^\s@]+\.[^\s@]+\b")
JWT_VALUE = re.compile(r"(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?![A-Za-z0-9_-])")
EVIDENCE_RECORDS: list[dict[str, Any]] = []
SESSION_STARTED = time.monotonic()
SESSION_STARTED_AT = datetime.now(timezone.utc)


def redact(value: Any, key: str = "") -> Any:
    if SECRET_KEYS.search(key):
        return "<redacted>"
    if isinstance(value, dict):
        return {str(k): redact(v, str(k)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v) for v in value]
    if isinstance(value, str):
        value = EMAIL_VALUE.sub("<redacted-email>", value)
        return JWT_VALUE.sub("<redacted-jwt>", value)
    return value


def _safe_url(path: str) -> str:
    parts = urlsplit(path)
    # Query values can carry PII or credentials. Evidence needs the route, not query data.
    return urlunsplit(("", "", parts.path, "", ""))


class ObservedClient:
    def __init__(self, client: Any):
        self.client = client
        self.calls: list[dict[str, Any]] = []

    def request(self, method: str, path: str, *, json_body: Any = None, headers: dict[str, str] | None = None):
        response = self.client.request(method, path, json=json_body, headers=headers)
        try:
            response_body = response.json()
        except (ValueError, json.JSONDecodeError):
            response_body = "<non-json response omitted>"
        self.calls.append(
            {
                "method": method.upper(),
                "endpoint": _safe_url(path),
                "request_body": redact(json_body) if json_body is not None else None,
                "response_status": response.status_code,
                "allow_origin": response.headers.get("access-control-allow-origin"),
                "response_body": redact(response_body),
            }
        )
        return response


@pytest.fixture
def api() -> ObservedClient:
    if BASE_URL:
        client = __import__("httpx").Client(base_url=BASE_URL, timeout=10.0)
    else:
        application.state.reset_state()
        client = TestClient(application)
    observed = ObservedClient(client)
    yield observed
    client.close()


@pytest.fixture
def version() -> str:
    return VERSION


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    report = outcome.get_result()
    if report.when != "call":
        return
    marker = item.get_closest_marker("case")
    if marker is None:
        return
    observed = item.funcargs.get("api")
    EVIDENCE_RECORDS.append(
        {
            "test_id": item.name,
            "vulnerability_id": marker.kwargs.get("vulnerability_id"),
            "control_id": marker.kwargs.get("control_id"),
            "endpoint": marker.kwargs.get("endpoint", ""),
            "method": marker.kwargs.get("method", "N/A"),
            "expected_result": marker.kwargs.get("expected_result", ""),
            "actual_result": {"responses": list(observed.calls) if observed else []},
            "pass_fail": report.outcome,
            "execution_duration_seconds": round(report.duration, 6),
        }
    )


def pytest_sessionfinish(session, exitstatus):
    if not EVIDENCE_RECORDS:
        return
    now = datetime.now(timezone.utc)
    run_id = now.strftime("%Y%m%dT%H%M%SZ") + f"-{VERSION}"
    evidence_dir = Path(os.getenv("EVIDENCE_DIR") or PROJECT_ROOT / "kpi-evaluation" / "evidence").resolve()
    evidence_dir.mkdir(parents=True, exist_ok=True)
    evidence_path = evidence_dir / f"mobile-{run_id}.json"
    suffix = 1
    while evidence_path.exists():
        evidence_path = evidence_dir / f"mobile-{run_id}-{suffix}.json"
        suffix += 1
    inside_repo = evidence_path.is_relative_to(PROJECT_ROOT)
    relative_ref = evidence_path.relative_to(PROJECT_ROOT).as_posix() if inside_repo else evidence_path.name
    for record in EVIDENCE_RECORDS:
        record["evidence_reference"] = f"{relative_ref}#{record['test_id']}"
    payload = {
        "schema_version": "1.0",
        "run_id": run_id,
        "target": "mobile-demo",
        "version": VERSION,
        "base_url": BASE_URL or "in-process TestClient",
        "started_at": SESSION_STARTED_AT.isoformat(),
        "duration_seconds": round(time.monotonic() - SESSION_STARTED, 6),
        "test_exit_status": int(exitstatus),
        "tests": EVIDENCE_RECORDS,
        "redaction": "passwords, JWTs, signing secrets, emails and sensitive headers are omitted or replaced before writing",
    }
    evidence_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Sanitized evidence: {relative_ref}")
