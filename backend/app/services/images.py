"""Image generation on Cloudflare Workers AI (free daily allowance) -> public Supabase Storage URL."""
from __future__ import annotations

import base64
import uuid

import httpx

from ..config import get_settings
from ..db import get_db

STYLE = "Natural, appetising food photograph, warm daylight, shallow depth of field, Indian home or desk setting, no text, no logos, no people's faces. "
PROMPT_LIMIT = 2048


class ImageError(Exception):
    """The message is shown to the founder, so keep it short and free of secrets."""


def _generate(prompt: str) -> bytes:
    s = get_settings()
    if not (s.cloudflare_account_id and s.cloudflare_api_token):
        raise ImageError("image service is not configured")
    url = f"https://api.cloudflare.com/client/v4/accounts/{s.cloudflare_account_id}/ai/run/{s.cloudflare_image_model}"
    try:
        r = httpx.post(url, json={"prompt": (STYLE + prompt)[:PROMPT_LIMIT], "steps": 4},
                       headers={"Authorization": f"Bearer {s.cloudflare_api_token}"}, timeout=90)
    except httpx.HTTPError:
        raise ImageError("could not reach the image service") from None
    if r.status_code == 429:
        raise ImageError("free daily image limit reached, try again tomorrow")
    if r.status_code in (401, 403):
        raise ImageError("image service rejected the token or account id")
    if r.status_code != 200:
        try:
            detail = r.json()["errors"][0]["message"]
        except Exception:
            detail = f"HTTP {r.status_code}"
        raise ImageError(f"image service error: {detail[:160]}")
    try:
        data = r.json()
        return base64.b64decode((data.get("result") or data)["image"], validate=True)
    except Exception:
        raise ImageError("image service returned no picture") from None


def generate_and_store(prompt: str) -> str:
    """Returns the public URL, or raises ImageError."""
    return store(_generate(prompt))


def store(data: bytes) -> str:
    """Save picture bytes to public storage and return the URL."""
    ext, mime = ("png", "image/png") if data.startswith(b"\x89PNG") else ("jpg", "image/jpeg")
    path = f"{uuid.uuid4().hex}.{ext}"
    try:
        bucket = get_db().storage.from_(get_settings().supabase_storage_bucket)
        bucket.upload(path, data, {"content-type": mime})
        return bucket.get_public_url(path)
    except Exception:
        raise ImageError("the picture could not be saved to storage") from None
