import secrets

from ..config import get_settings


def new_code() -> str:
    return secrets.token_urlsafe(5).replace("-", "x").replace("_", "y")


def tracked_url(code: str) -> str:
    return f"{get_settings().public_backend_url.rstrip('/')}/r/{code}"
