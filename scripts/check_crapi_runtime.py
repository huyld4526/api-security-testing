"""Read-only check of the existing upstream crAPI Compose stack and local URL."""
import json
import os
import socket
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMPOSE = os.environ.get("CRAPI_COMPOSE_FILE", "")
SPEC = ROOT / "targets" / "crapi" / "openapi-spec.json"


def main() -> int:
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    base_url = spec.get("servers", [{}])[0].get("url", "http://localhost:8888")
    print(f"Base URL from spec: {base_url}")
    compose_ok = False
    if not COMPOSE or not Path(COMPOSE).is_file():
        print(f"UPSTREAM COMPOSE: not found; set CRAPI_COMPOSE_FILE (current: {COMPOSE or 'unset'})")
    else:
        try:
            result = subprocess.run(
                ["docker", "compose", "-f", COMPOSE, "ps", "--format", "json"],
                capture_output=True,
                text=True,
                timeout=15,
                check=False,
            )
            if result.returncode:
                print("UPSTREAM COMPOSE: unavailable")
                detail = (result.stderr or result.stdout).strip().splitlines()
                if detail:
                    print(detail[-1])
            else:
                raw = result.stdout.strip()
                if not raw:
                    rows = []
                else:
                    try:
                        rows = json.loads(raw)
                    except json.JSONDecodeError:
                        rows = [json.loads(line) for line in raw.splitlines() if line.strip()]
                if isinstance(rows, dict):
                    rows = [rows]
                compose_ok = bool(rows) and all(
                    str(row.get("State", row.get("state", ""))).lower() == "running"
                    for row in rows
                )
                print(f"UPSTREAM COMPOSE: {'running' if compose_ok else 'not all services running'} ({len(rows)} containers reported)")
                for row in rows:
                    print(f"  {row.get('Name', row.get('name', '?'))}: {row.get('State', row.get('state', 'unknown'))}")
        except (OSError, subprocess.TimeoutExpired, json.JSONDecodeError) as exc:
            print(f"UPSTREAM COMPOSE: check failed ({exc})")

    from urllib.parse import urlsplit
    parts = urlsplit(base_url)
    port = parts.port or (443 if parts.scheme == "https" else 80)
    host = parts.hostname or "localhost"
    tcp_ok = False
    try:
        with socket.create_connection((host, port), timeout=3):
            tcp_ok = True
    except OSError as exc:
        print(f"TCP {host}:{port}: unavailable ({exc})")
    else:
        print(f"TCP {host}:{port}: reachable")

    http_ok = False
    try:
        with urllib.request.urlopen(base_url, timeout=5) as response:
            http_ok = 200 <= response.status < 400
            print(f"HTTP {base_url}: {response.status}")
    except (OSError, urllib.error.URLError) as exc:
        print(f"HTTP {base_url}: unavailable ({exc})")
    return 0 if compose_ok and tcp_ok and http_ok else 2


if __name__ == "__main__":
    sys.exit(main())
