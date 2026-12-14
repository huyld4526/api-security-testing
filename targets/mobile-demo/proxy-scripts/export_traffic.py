"""Convert redacted mitmproxy JSONL rows into the portable CAP3 JSON schema."""
import argparse
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path


def convert(rows):
    versions = sorted({row.get("backend_version", "unknown") for row in rows})
    run_ids = sorted({row.get("run_id") for row in rows if row.get("run_id")})
    return {
        "schema_version": "1.0",
        "run_id": run_ids[0] if len(run_ids) == 1 else ("mixed-" + uuid.uuid4().hex[:8]),
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "target": "mobile-demo",
        "backend_version": versions[0] if len(versions) == 1 else ("mixed" if versions else "unknown"),
        "records": rows,
        "redaction": "Sensitive fields/headers, emails, JWTs, URL query values are redacted or omitted before persistence; non-JSON bodies are omitted.",
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", nargs="?", default="../traffic/traffic.jsonl")
    parser.add_argument("output", nargs="?", default="../traffic/traffic-export.json")
    args = parser.parse_args()
    source, destination = Path(args.input), Path(args.output)
    rows = []
    if source.exists():
        for number, line in enumerate(source.read_text(encoding="utf-8").splitlines(), 1):
            if line.strip():
                try:
                    rows.append(json.loads(line))
                except json.JSONDecodeError as exc:
                    parser.error(f"invalid JSONL at line {number}: {exc}")
    payload = convert(rows)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Exported {len(rows)} redacted records to {destination}")


if __name__ == "__main__":
    main()
