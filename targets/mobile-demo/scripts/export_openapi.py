"""Generate each version's OpenAPI JSON directly from its FastAPI app."""
from __future__ import annotations

import json
import os
import secrets
import sys
from pathlib import Path

MOBILE_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = MOBILE_ROOT.parents[1]
sys.path.insert(0, str(MOBILE_ROOT))

from common.app_factory import V1_LAB_SECRET, create_app  # noqa: E402


def main() -> None:
    output = {
        "v1": MOBILE_ROOT / "backend-v1-vuln" / "openapi.json",
        "v2": MOBILE_ROOT / "backend-v2-patched" / "openapi.json",
    }
    original_secret = os.environ.get("JWT_SECRET")
    try:
        os.environ["JWT_SECRET"] = V1_LAB_SECRET
        app_v1 = create_app("v1")
        output["v1"].write_text(json.dumps(app_v1.openapi(), indent=2) + "\n", encoding="utf-8")

        # OpenAPI generation does not need a persistent signing key. If no key is
        # supplied, use a disposable key only for constructing the v2 app object.
        os.environ["JWT_SECRET"] = original_secret or secrets.token_urlsafe(48)
        app_v2 = create_app("v2")
        output["v2"].write_text(json.dumps(app_v2.openapi(), indent=2) + "\n", encoding="utf-8")
    finally:
        if original_secret is None:
            os.environ.pop("JWT_SECRET", None)
        else:
            os.environ["JWT_SECRET"] = original_secret
    for version, path in output.items():
        print(f"Generated {version} OpenAPI: {path.relative_to(PROJECT_ROOT).as_posix()}")


if __name__ == "__main__":
    main()
