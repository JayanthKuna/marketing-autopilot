"""Thin Gemini wrapper: JSON generation with retry/backoff."""
from __future__ import annotations

import json
import logging
import time
from functools import lru_cache

from ..config import get_settings

log = logging.getLogger(__name__)

BUSY_MESSAGE = "The AI is busy right now (too many requests in a minute). Please wait about a minute and try again."


def is_rate_limited(e: Exception) -> bool:
    code = getattr(e, "code", None) or getattr(e, "status_code", None)
    return code == 429 or "RESOURCE_EXHAUSTED" in str(e) or "429" in str(e)[:40]


@lru_cache
def _client():  # cached: a temporary client can be closed mid-request
    from google import genai
    return genai.Client(api_key=get_settings().gemini_api_key)


def generate_json(prompt: str, schema: dict | None = None, temperature: float = 0.8, retries: int = 2) -> dict:
    """Try the main model, then the fallback model, each up to `retries` times (short backoff)."""
    from google.genai import types
    s = get_settings()
    cfg = types.GenerateContentConfig(
        response_mime_type="application/json", temperature=temperature,
        **({"response_schema": schema} if schema else {}),
    )
    models = [m for m in dict.fromkeys([s.gemini_text_model, s.gemini_fallback_model]) if m]
    last: Exception | None = None
    limited = False
    for model in models:
        for i in range(retries):
            try:
                resp = _client().models.generate_content(model=model, contents=prompt, config=cfg)
                return json.loads(resp.text)
            except Exception as e:  # overloaded (503), rate limit, transient or bad JSON
                last = e
                if is_rate_limited(e):
                    limited = True  # retrying the same model only burns more quota: go to the next model
                    break
                limited = False
                time.sleep(2 ** i * 2)
        log.warning("Gemini model %s failed (%s); %s", model, type(last).__name__,
                    "trying the fallback" if model != models[-1] else "no more models")
    if limited:
        raise RuntimeError(BUSY_MESSAGE)
    raise RuntimeError(f"Gemini text generation failed: {last}")
