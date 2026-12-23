import json
import unittest

from traffic_redaction import backend_version, redact_body, redact_headers, safe_url


class RedactionTests(unittest.TestCase):
    def test_redacts_sensitive_json_fields_and_embedded_values(self):
        body = json.dumps({"password": "demo-password", "nested": {"access_token": "a.b.c"}, "email": "alice@example.test", "note": "Bearer abc.def.ghi"}).encode()
        cleaned = redact_body(body, "application/json")
        serialized = json.dumps(cleaned)
        for value in ("demo-password", "alice@example.test", "a.b.c", "abc.def.ghi"):
            self.assertNotIn(value, serialized)
        self.assertEqual(cleaned["password"], "<redacted>")

    def test_drops_query_and_url_credentials(self):
        cleaned = safe_url("http://user:pass@127.0.0.1:8001/api/users/1?token=secret")
        self.assertEqual(cleaned, "http://127.0.0.1:8001/api/users/1")
        self.assertEqual(backend_version(cleaned), "v1")

    def test_redacts_sensitive_headers(self):
        headers = redact_headers({"Authorization": "Bearer abc.def.ghi", "Content-Type": "application/json"})
        self.assertEqual(headers["Authorization"], "<redacted>")
        self.assertEqual(headers["Content-Type"], "application/json")

    def test_omits_non_json_body(self):
        self.assertEqual(redact_body(b"raw-secret", "text/plain"), "<omitted: non-JSON body>")


if __name__ == "__main__":
    unittest.main()
