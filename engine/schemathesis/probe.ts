// Fixed stdin for the pinned image. The caller cannot supply Python, a URL or a schema.
export const probe = String.raw`# The HTTP receiver is synthetic. Schemathesis performs the sole assertion.
import json
import os
import signal
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from importlib.metadata import version

signal.alarm(30)
import requests
import schemathesis as st
from schemathesis.checks import response_schema_conformance
from schemathesis.errors import FailureGroup
from schemathesis.openapi.checks import JsonSchemaError

target, run_id = sys.argv[1:]
bodies = {"fixture-valid": b'{"ok":true}', "fixture-invalid": b'{"ok":"true"}'}
if target not in bodies or os.listdir("/sys/class/net") != ["lo"]:
    sys.exit(10)

spec = {
    "openapi": "3.0.3",
    "info": {"title": "N5.2 status fixture", "version": "1"},
    "paths": {"/status": {"get": {"operationId": "fixtureStatus", "responses": {
        "200": {"description": "Status", "content": {"application/json": {"schema": {
            "type": "object", "required": ["ok"], "additionalProperties": False,
            "properties": {"ok": {"type": "boolean"}}
        }}}}
    }}}}
}
received = []

class Receiver(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        received.append((self.command, self.path))
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(bodies[target])

with HTTPServer(("127.0.0.1", 0), Receiver) as server, requests.Session() as session:
    session.trust_env = False
    server.timeout = 4
    case = st.openapi.from_dict(spec)["/status"]["GET"].Case()
    worker = threading.Thread(target=server.handle_request, daemon=True)
    worker.start()
    response = case.call(base_url="http://127.0.0.1:" + str(server.server_port),
                         session=session, timeout=3, allow_redirects=False)
    worker.join(4)

if (worker.is_alive() or received != [("GET", "/status")] or response.status_code != 200
        or response.content != bodies[target] or response.request.method != "GET"):
    sys.exit(11)

# Record that the selected check actually ran. A skipped check cannot pass.
calls = []
def verify(ctx, response, case):
    calls.append(response_schema_conformance.__name__)
    try:
        skipped = response_schema_conformance(ctx, response, case)
    except JsonSchemaError:
        calls.append("JsonSchemaError")
        raise
    if skipped is not None:
        sys.exit(12)
    calls.append("validated")

try:
    case.validate_response(response, checks=[verify])
except FailureGroup as group:
    if len(group.exceptions) != 1 or not isinstance(group.exceptions[0], JsonSchemaError):
        raise
    expected = "JsonSchemaError"
else:
    expected = "validated"
if calls != ["response_schema_conformance", expected]:
    sys.exit(13)

print(json.dumps({
    "version": version("schemathesis"), "runId": run_id, "targetId": target,
    "openapiId": "status-v1", "operationId": spec["paths"]["/status"]["get"]["operationId"],
    "received": received, "statusCode": response.status_code, "check": calls[0], "outcome": calls[1]
}))
`;
