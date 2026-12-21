from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.services import linkedin_auth
from app.services.guardrails import layer1
from app.services.publishers import linkedin
from app.services.publishers.base import PermanentPublishError, TransientPublishError, UnknownOutcomeError

POST = {"channel": "linkedin", "body": "We packed the first boxes at my kitchen table.", "hashtags": [], "image_url": None, "image_mode": "none"}


def _connected(monkeypatch, days=30):
    conn = {"access_token": "t", "account_urn": "urn:li:person:x", "expires_at": (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()}
    monkeypatch.setattr(linkedin.linkedin_auth, "connection", lambda db: conn)


def _reply(monkeypatch, response):
    def post(*a, **k):
        if isinstance(response, Exception):
            raise response
        return response
    monkeypatch.setattr(linkedin.httpx, "post", post)


def test_success_keeps_the_post_id(monkeypatch):
    _connected(monkeypatch)
    _reply(monkeypatch, httpx.Response(201, headers={"x-restli-id": "urn:li:share:1"}))
    assert linkedin.LinkedInPublisher(None).publish(POST).external_id == "urn:li:share:1"


@pytest.mark.parametrize("response,error", [
    (httpx.Response(401, json={"message": "revoked"}), PermanentPublishError),
    (httpx.Response(503, json={"message": "down"}), TransientPublishError),
    (httpx.Response(422, json={"message": "Content is a duplicate of urn:li:share:1"}), UnknownOutcomeError),
    (httpx.ReadTimeout("slow"), UnknownOutcomeError),
])
def test_failures_are_classified(monkeypatch, response, error):
    _connected(monkeypatch)
    _reply(monkeypatch, response)
    with pytest.raises(error):
        linkedin.LinkedInPublisher(None).publish(POST)


def test_expired_or_missing_connection_fails_for_good(monkeypatch):
    _connected(monkeypatch, days=-1)
    with pytest.raises(PermanentPublishError):
        linkedin.LinkedInPublisher(None).publish(POST)
    monkeypatch.setattr(linkedin.linkedin_auth, "connection", lambda db: None)
    with pytest.raises(PermanentPublishError):
        linkedin.LinkedInPublisher(None).publish(POST)


def test_sign_in_state_cannot_be_forged_or_reused_late(monkeypatch):
    monkeypatch.setattr(linkedin_auth.get_settings(), "app_api_key", "secret")
    good = linkedin_auth.make_state()
    assert linkedin_auth.valid_state(good)
    assert not linkedin_auth.valid_state(good[:-1] + ("0" if good[-1] != "0" else "1"))
    assert not linkedin_auth.valid_state(linkedin_auth.make_state(now=1000))
    assert not linkedin_auth.valid_state("nonsense")


def test_short_linkedin_post_gets_a_word_count_tip():
    assert any(f["rule"] == "word_count" for f in layer1(POST)["soft"])


def test_visibility_switch_overrides_the_default():
    from tests.fakedb import FakeDB
    db = FakeDB()
    assert linkedin_auth.visibility(db) == "CONNECTIONS"
    linkedin_auth.set_visibility(db, "PUBLIC")
    assert linkedin_auth.visibility(db) == "PUBLIC"
    linkedin_auth.set_visibility(db, "CONNECTIONS")
    assert linkedin_auth.visibility(db) == "CONNECTIONS"


def test_demo_footer_is_added_to_what_is_sent(monkeypatch):
    _connected(monkeypatch)
    sent = {}

    def post(url, json=None, **k):
        sent.update(json or {})
        return httpx.Response(201, headers={"x-restli-id": "urn:li:share:2"})
    monkeypatch.setattr(linkedin.httpx, "post", post)
    linkedin.LinkedInPublisher(None).publish(POST)
    text = sent["specificContent"]["com.linkedin.ugc.ShareContent"]["shareCommentary"]["text"]
    assert text.startswith(POST["body"]) and text.endswith("Automated demo post via Marketing Autopilot (software engineering project)")
