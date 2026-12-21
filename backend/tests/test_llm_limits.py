"""A Gemini rate-limit error must stop at once with a friendly message, not retry."""
import pytest

from app.services import llm


class _Quota(Exception):
    code = 429


def test_rate_limit_detected():
    assert llm.is_rate_limited(_Quota("x"))
    assert llm.is_rate_limited(Exception("429 RESOURCE_EXHAUSTED: quota"))
    assert not llm.is_rate_limited(Exception("503 unavailable"))


def test_rate_limit_fails_fast(monkeypatch):
    calls = []

    class Models:
        def generate_content(self, **kw):
            calls.append(1)
            raise _Quota("RESOURCE_EXHAUSTED")

    class Client:
        models = Models()

    monkeypatch.setattr(llm, "_client", lambda: Client())
    monkeypatch.setattr(llm.time, "sleep", lambda s: pytest.fail("must not wait"))
    with pytest.raises(RuntimeError) as e:
        llm.generate_json("hi")
    assert "wait about a minute" in str(e.value)
    assert len(calls) == 1
