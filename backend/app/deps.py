import hmac

from fastapi import Header, HTTPException

from .config import get_settings


def require_api_key(x_api_key: str = Header(default="")):
    key = get_settings().app_api_key
    if not key or not hmac.compare_digest(x_api_key, key):
        raise HTTPException(401, "Invalid API key")
