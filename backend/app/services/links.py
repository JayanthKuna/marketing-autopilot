import secrets
from urllib.parse import urlsplit

from ..config import get_settings


def new_code() -> str:
    return secrets.token_urlsafe(5).replace("-", "x").replace("_", "y")


def tracked_url(code: str) -> str:
    """The link placed in every post: on the shop's own domain (SHOP_URL), so readers never see the backend address.
    The frontend route /r/[code] counts the click through the backend, then sends the reader on to the shop."""
    parts = urlsplit(get_settings().shop_url)
    return f"{parts.scheme}://{parts.netloc}/r/{code}"
