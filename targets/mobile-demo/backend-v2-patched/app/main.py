"""Entry point for the patched lab API; startup requires a strong JWT_SECRET."""
from common.app_factory import create_app

app = create_app("v2")
