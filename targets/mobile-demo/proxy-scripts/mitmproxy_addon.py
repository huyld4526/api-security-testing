"""mitmproxy addon that redacts selected local API traffic before writing JSONL."""
import json
import os
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from mitmproxy import http

from traffic_redaction import backend_version, redact_body, redact_headers, safe_url

OUT = Path(os.getenv("TRAFFIC_OUT", "/traffic/traffic.jsonl"))
API_FILTER = os.getenv("API_FILTER", r"/api/|/auth/|/graphql|/debug")
RUN_ID = os.getenv("TRAFFIC_RUN_ID") or datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:8]


class TrafficCapture:
    def request(self, flow: http.HTTPFlow):
        flow.metadata["cap3_started"] = time.perf_counter()
        # A compiled regex is kept local to avoid parsing user config on each flow.
        import re
        flow.metadata["cap3_capture"] = bool(re.search(API_FILTER, flow.request.path, re.I))

    def response(self, flow: http.HTTPFlow):
        if not flow.metadata.get("cap3_capture") or flow.response is None:
            return
        request_url = safe_url(flow.request.pretty_url)
        elapsed = (time.perf_counter() - flow.metadata.get("cap3_started", time.perf_counter())) * 1000
        record = {
            "run_id": RUN_ID,
            "captured_at": datetime.now(timezone.utc).isoformat(),
            "target": "mobile-demo",
            "backend_version": backend_version(request_url),
            "request": {
                "url": request_url,
                "path": urlsplit(request_url).path or "/",
                "method": flow.request.method,
                "headers": redact_headers(flow.request.headers),
                "body": redact_body(flow.request.raw_content, flow.request.headers.get("content-type", "")),
            },
            "response": {
                "status_code": flow.response.status_code,
                "headers": redact_headers(flow.response.headers),
                "body": redact_body(flow.response.raw_content, flow.response.headers.get("content-type", "")),
            },
            "duration_ms": round(elapsed, 2),
            "redaction": "authorization/cookies/credentials/secrets/emails redacted; non-JSON bodies omitted; URL query omitted",
        }
        OUT.parent.mkdir(parents=True, exist_ok=True)
        with OUT.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(record, ensure_ascii=False) + "\n")


addons = [TrafficCapture()]
