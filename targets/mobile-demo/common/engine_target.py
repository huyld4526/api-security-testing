"""Runs a lab app as an approved target of the Newman engine (evidence profile DOCKER_V1).

The engine only trusts a run when the receiver itself recorded every request, so this
wrapper notes what the server actually read before the app sees it. The format is defined
by engine/src/isolation/runtime-evidence.ts. No header value, token, URL or body is stored.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import uuid
from pathlib import Path

from app.main import app as lab

HOST = os.environ["ENGINE_TARGET_HOST"].encode()
EVIDENCE = Path("/tmp/runtime-evidence.json")
COUNTS = Path("/tmp/counts.json")
MAX_ENTRIES = 256
MAX_BODY = 8192
ID_HEADER = b"x-engine-evidence-id"
# Headers a scenario may carry besides the engine's own.
SCENARIO_HEADERS = {
    b"accept", b"accept-language", b"content-language", b"content-type",
    b"x-trace-id", b"authorization", b"user-agent",
}


def _compact(value) -> str:
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


def _publish(path: Path, value) -> None:
    temporary = path.with_suffix(".tmp")
    temporary.write_text(_compact(value), encoding="utf-8")
    temporary.replace(path)


class EvidenceRecorder:
    def __init__(self, app):
        self.app = app
        self.snapshot = {"instanceId": str(uuid.uuid4()), "overflow": False, "entries": []}
        self.counts: list[str] = []
        _publish(EVIDENCE, self.snapshot)
        _publish(COUNTS, self.counts)

    @staticmethod
    def _entry(method: str, target: str, fingerprint: str, raw_headers, body: bytes):
        """None marks a request that cannot be attributed; it is recorded, never skipped."""
        headers = dict(raw_headers)
        evidence_id = headers.pop(ID_HEADER, b"").decode("latin-1")
        expected = {
            b"host": HOST, b"connection": b"close", b"x-engine-scenario": b"1",
            b"content-length": str(len(body)).encode(),
        }
        if (
            len(raw_headers) != len(headers) + 1
            or not re.fullmatch(r"[0-9a-f]{64}", evidence_id)
            or any(headers.pop(name, None) != value for name, value in expected.items())
            or not headers.keys() <= SCENARIO_HEADERS
        ):
            return None
        try:
            payload = {
                "body": body.decode("utf-8") or None,
                "headers": {name.decode(): headers[name].decode("ascii") for name in sorted(headers)},
            }
        except UnicodeDecodeError:
            return None
        proof = "vnpt/scenario/content\n" + _compact({"method": method, "payload": payload, "target": target})
        return {
            "evidenceId": evidence_id,
            "fingerprint": fingerprint,
            "content": hmac.new(bytes.fromhex(evidence_id), proof.encode(), hashlib.sha256).hexdigest(),
        }

    def _record(self, scope, body: bytes) -> None:
        method = scope["method"]
        target = scope["raw_path"].decode("latin-1")
        if scope["query_string"]:
            target += "?" + scope["query_string"].decode("latin-1")
        fingerprint = hashlib.sha256(f"{method} {target}".encode()).hexdigest()
        if len(self.snapshot["entries"]) >= MAX_ENTRIES:
            self.snapshot["overflow"] = True
        else:
            self.snapshot["entries"].append(self._entry(method, target, fingerprint, scope["headers"], body))
            self.counts.append(fingerprint)
        _publish(EVIDENCE, self.snapshot)
        _publish(COUNTS, self.counts)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        body = b""
        more = True
        while more and len(body) <= MAX_BODY:
            message = await receive()
            if message["type"] != "http.request":
                return
            body += message.get("body", b"")
            more = message.get("more_body", False)
        self._record(scope, body)
        delivered = False

        async def replay():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {"type": "http.request", "body": body, "more_body": more}

        await self.app(scope, replay, send)


app = EvidenceRecorder(lab)
