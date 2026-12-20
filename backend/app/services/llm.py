"""Thin Gemini wrapper: JSON generation with retry/backoff."""
from __future__ import annotations

import json
import time
from functools import lru_cache

from ..config import get_settings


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
            last = e
            time.sleep(2 ** i * 2)
    raise RuntimeError(f"Gemini text generation failed: {last}")
