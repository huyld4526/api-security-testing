import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = ROOT.parent
SOURCE = ROOT / "ground-truth" / "expected-vulns.json"
REQUIRED = {
    "vulnerability_id",
    "endpoint",
    "method",
    "vulnerability_type",
    "affected_version",
    "expected_result",
    "evidence_reference",
    "severity",
    "remediation_status",
}

data = json.loads(SOURCE.read_text(encoding="utf-8"))
ids = set()
for index, item in enumerate(data.get("vulnerabilities", [])):
    missing = REQUIRED - item.keys()
    if missing:
        raise SystemExit(f"entry {index}: missing required fields {sorted(missing)}")
    vuln_id = item["vulnerability_id"]
    if vuln_id in ids:
        raise SystemExit(f"duplicate vulnerability_id {vuln_id}")
    ids.add(vuln_id)
    if item.get("verification_status") == "verified":
        refs = item["evidence_reference"]
        refs = refs if isinstance(refs, list) else [refs]
        if not refs:
            raise SystemExit(f"{vuln_id}: verified entry has no evidence references")
        for ref in refs:
            path = str(ref).split("#", 1)[0]
            if not path or not (PROJECT_ROOT / path).is_file():
                raise SystemExit(f"{vuln_id}: evidence file does not exist: {path}")
print(f"Ground Truth valid: {len(ids)} scenarios")
