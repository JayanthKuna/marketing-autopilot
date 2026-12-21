import secrets

from ..config import get_settings


def new_code() -> str:
    return secrets.token_urlsafe(5).replace("-", "x").replace("_", "y")


def tracked_url(code: str) -> str:
    """The link placed in every post: the official shop URL (SHOP_URL) plus ?r=code.
    The shop page reports that code to the backend to count the click, so readers only ever see the shop address."""
    shop = get_settings().shop_url
    return f"{shop}{'&' if '?' in shop else '?'}r={code}"
