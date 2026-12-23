import importlib
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch


class RedactedCaptureTests(unittest.TestCase):
    def test_addon_writes_redacted_request_and_response_record(self):
        fake_http = types.SimpleNamespace(HTTPFlow=type("HTTPFlow", (), {}))
        fake_mitmproxy = types.ModuleType("mitmproxy")
        fake_mitmproxy.http = fake_http
        with patch.dict(sys.modules, {"mitmproxy": fake_mitmproxy}):
            sys.modules.pop("mitmproxy_addon", None)
            addon = importlib.import_module("mitmproxy_addon")
        with tempfile.TemporaryDirectory() as folder:
            addon.OUT = Path(folder) / "capture.jsonl"
            request = types.SimpleNamespace(
                path="/api/login?token=private-query",
                pretty_url="http://127.0.0.1:8001/api/login?token=private-query",
                method="POST",
                headers={"content-type": "application/json", "authorization": "Bearer aaa.bbb.ccc"},
                raw_content=json.dumps({"username": "alice", "password": "demo-password"}).encode(),
            )
            response = types.SimpleNamespace(
                status_code=200,
                headers={"content-type": "application/json"},
                raw_content=json.dumps({"access_token": "aaa.bbb.ccc", "token_type": "bearer"}).encode(),
            )
            flow = types.SimpleNamespace(metadata={}, request=request, response=response)
            capture = addon.TrafficCapture()
            capture.request(flow)
            capture.response(flow)
            record = json.loads(addon.OUT.read_text(encoding="utf-8"))
            raw = json.dumps(record)
            for secret in ("private-query", "aaa.bbb.ccc", "demo-password", "alice"):
                self.assertNotIn(secret, raw)
            self.assertEqual(record["backend_version"], "v1")
            self.assertEqual(record["response"]["status_code"], 200)
            self.assertEqual(record["request"]["body"]["password"], "<redacted>")

    def test_exporter_builds_project_schema(self):
        import export_traffic
        payload = export_traffic.convert([{"run_id": "test-run", "backend_version": "v2", "request": {"method": "GET"}}])
        self.assertEqual(payload["run_id"], "test-run")
        self.assertEqual(payload["backend_version"], "v2")
        self.assertEqual(len(payload["records"]), 1)


if __name__ == "__main__":
    unittest.main()
