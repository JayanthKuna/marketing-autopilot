"""A Gemini rate-limit error must not be retried on the same model; an overloaded model falls back to the older one."""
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
    assert len(calls) == 2  # one try on the main model, one on the fallback, no waiting


def test_overloaded_model_falls_back(monkeypatch):
    used = []

    class Resp:
        text = '{"ok": true}'

    class Models:
        def generate_content(self, model, **kw):
            used.append(model)
            if model == llm.get_settings().gemini_text_model:
                raise Exception("503 UNAVAILABLE")
            return Resp()

    class Client:
        models = Models()

    monkeypatch.setattr(llm, "_client", lambda: Client())
    monkeypatch.setattr(llm.time, "sleep", lambda s: None)
    assert llm.generate_json("hi") == {"ok": True}
    assert used[-1] == llm.get_settings().gemini_fallback_model
    assert used[0] != used[-1]
