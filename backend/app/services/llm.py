"""Thin Gemini wrapper: JSON generation with retry/backoff."""
from __future__ import annotations

import json
import time
from functools import lru_cache

from ..config import get_settings


BUSY_MESSAGE = "The AI is busy right now (too many requests in a minute). Please wait about a minute and try again."


def is_rate_limited(e: Exception) -> bool:
    code = getattr(e, "code", None) or getattr(e, "status_code", None)
    return code == 429 or "RESOURCE_EXHAUSTED" in str(e) or "429" in str(e)[:40]


@lru_cache
def _client():  # cached: a temporary client can be closed mid-request
    from google import genai
    return genai.Client(api_key=get_settings().gemini_api_key)


def generate_json(prompt: str, schema: dict | None = None, temperature: float = 0.8, retries: int = 3) -> dict:
    from google.genai import types
    s = get_settings()
    cfg = types.GenerateContentConfig(
        response_mime_type="application/json", temperature=temperature,
        **({"response_schema": schema} if schema else {}),
    )
    last: Exception | None = None
    for i in range(retries):
        try:
            resp = _client().models.generate_content(model=s.gemini_text_model, contents=prompt, config=cfg)
            return json.loads(resp.text)
        except Exception as e:  # rate limit / transient / bad JSON
            if is_rate_limited(e):
                # Retrying now only burns more of the per-minute quota, so stop at once.
                raise RuntimeError(BUSY_MESSAGE) from None
            last = e
            time.sleep(2 ** i * 2)
    raise RuntimeError(f"Gemini text generation failed: {last}")
