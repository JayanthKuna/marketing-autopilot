import base64

import httpx
import pytest

from app.services import generator, images

JPEG = b"\xff\xd8\xff fake"


class Bucket:
    def __init__(self): self.saved = {}
    def upload(self, path, data, opts): self.saved[path] = (data, opts["content-type"])
    def get_public_url(self, path): return f"https://cdn.example/{path}"


@pytest.fixture
def setup(monkeypatch):
    bucket = Bucket()
    cfg = type("S", (), {"cloudflare_account_id": "acc", "cloudflare_api_token": "tok",
                         "cloudflare_image_model": "m", "supabase_storage_bucket": "b"})()
    storage = type("St", (), {"from_": lambda self, name: bucket})()
    monkeypatch.setattr(images, "get_settings", lambda: cfg)
    monkeypatch.setattr(images, "get_db", lambda: type("D", (), {"storage": storage})())
    return bucket, cfg


def respond(monkeypatch, status, body):
    monkeypatch.setattr(httpx, "post", lambda *a, **k: httpx.Response(status, json=body))


def test_success_decodes_and_uploads(setup, monkeypatch):
    respond(monkeypatch, 200, {"result": {"image": base64.b64encode(JPEG).decode()}, "success": True})
    url = images.generate_and_store("chips")
    assert url.endswith(".jpg") and list(setup[0].saved.values()) == [(JPEG, "image/jpeg")]


@pytest.mark.parametrize("status,words", [(429, "daily image limit"), (401, "rejected the token"), (500, "image service error")])
def test_failures_give_a_reason(setup, monkeypatch, status, words):
    respond(monkeypatch, status, {"errors": [{"message": "nope"}]})
    with pytest.raises(images.ImageError, match=words):
        images.generate_and_store("chips")


def test_not_configured(setup):
    setup[1].cloudflare_api_token = ""
    with pytest.raises(images.ImageError, match="not configured"):
        images.generate_and_store("chips")


def test_ai_image_posts_are_never_auto_approved():
    post = {"channel": "telegram", "risk_level": "low", "image_mode": "none",
            "guardrail_report": {"ok": True, "soft": [], "judge": {"ran": True}}}
    on = {"auto_approve_telegram": True}
    assert generator.can_auto_approve(post, on)
    assert not generator.can_auto_approve({**post, "image_mode": "generate"}, on)
