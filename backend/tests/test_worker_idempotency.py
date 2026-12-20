from app.services import worker
from app.services.publishers.base import (PermanentPublishError, PublishResult, Publisher, TransientPublishError)
from tests.fakedb import FakeDB


class OK(Publisher):
    def __init__(self): self.calls = 0
    def publish(self, post): self.calls += 1; return PublishResult("42", 200)


class Boom(Publisher):
    def __init__(self, exc): self.exc = exc; self.calls = 0
    def publish(self, post): self.calls += 1; raise self.exc


def test_published_exactly_once_even_if_claimed_twice(monkeypatch):
    monkeypatch.setattr(worker.guardrails, "check", lambda p, use_judge=True: {"ok": True, "hard": [], "soft": []})
    db, pub = FakeDB(), OK()
    db.add_post()
    first, second = db.claim(), db.claim()   # second trigger (cron + in-process) claims nothing
    for p in first + second:
        worker.process(db, p, pub)
    assert pub.calls == 1
    assert db.tables["posts"][0]["status"] == "published"


def test_transient_error_retries_with_backoff_then_fails(monkeypatch):
    monkeypatch.setattr(worker.guardrails, "check", lambda p, use_judge=True: {"ok": True, "hard": [], "soft": []})
    sent = []
    monkeypatch.setattr(worker.alerts, "notify", lambda db, kind, msg, pid=None: sent.append(kind))
    db, pub = FakeDB(), Boom(TransientPublishError("503", 503))
    post = db.add_post()
    statuses = []
    for _ in range(4):
        for p in db.claim():
            statuses.append(worker.process(db, p, pub))
        post["next_attempt_at"] = None  # pretend backoff elapsed
    assert statuses == ["scheduled", "scheduled", "scheduled", "failed"]
    assert pub.calls == 4 and sent == ["publish_failed"]


def test_permanent_error_fails_immediately_and_alerts(monkeypatch):
    monkeypatch.setattr(worker.guardrails, "check", lambda p, use_judge=True: {"ok": True, "hard": [], "soft": []})
    sent = []
    monkeypatch.setattr(worker.alerts, "notify", lambda db, kind, msg, pid=None: sent.append(kind))
    db, pub = FakeDB(), Boom(PermanentPublishError("Unauthorized", 401))
    db.add_post()
    for p in db.claim():
        assert worker.process(db, p, pub) == "failed"
    assert db.claim() == []          # no retry loop
    assert pub.calls == 1 and sent == ["publish_failed"]


def test_unexpected_error_never_auto_resends(monkeypatch):
    monkeypatch.setattr(worker.guardrails, "check", lambda p, use_judge=True: {"ok": True, "hard": [], "soft": []})
    monkeypatch.setattr(worker.alerts, "notify", lambda *a, **k: None)
    db, pub = FakeDB(), Boom(RuntimeError("db write failed"))
    db.add_post()
    for p in db.claim():
        assert worker.process(db, p, pub) == "needs_review"
    assert db.claim() == []


def test_guardrail_blocks_publish_at_send_time(monkeypatch):
    monkeypatch.setattr(worker.alerts, "notify", lambda *a, **k: None)
    db, pub = FakeDB(), OK()
    db.add_post(body="This cures diabetes")
    monkeypatch.setattr(worker.guardrails, "layer2", lambda p: {"pass": True, "issues": [], "ran": False})
    for p in db.claim():
        assert worker.process(db, p, pub) == "failed"
    assert pub.calls == 0
