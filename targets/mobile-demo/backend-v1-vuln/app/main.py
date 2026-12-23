"""Entry point for the intentionally vulnerable, localhost-only lab API."""
from common.app_factory import create_app

app = create_app("v1")
