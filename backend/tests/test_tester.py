import pytest
from fastapi import HTTPException

from app.routers import settings as router
from app.services import simulate, worker
from app.services.publishers.base import PublishResult
from tests.fakedb import FakeDB


@pytest.fixture
def db(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(router, "get_db", lambda: db)
    return db


def test_list_holds_ten_and_masks_addresses(db):
    for n in range(router.MAX_SUBSCRIBERS):
        router.add_sub(router.SubIn(email=f"person{n}@example.com"))
    with pytest.raises(HTTPException) as e:
        router.add_sub(router.SubIn(email="eleventh@example.com"))
    assert e.value.status_code == 409
    router.add_sub(router.SubIn(email="person0@example.com"))  # already on the list
    out = router.subs()
    assert len(out["items"]) == 10 and out["items"][0]["email"] == "pe*****@example.com"


@pytest.mark.parametrize("email", ["nobody", "a@b", "a@b.com, c@d.com"])
def test_bad_addresses_are_refused(db, email):
    with pytest.raises(HTTPException):
        router.add_sub(router.SubIn(email=email))


@pytest.mark.parametrize("mode,status", [("transient", "scheduled"), ("permanent", "failed")])
def test_simulated_failure_happens_once(monkeypatch, mode, status):
    monkeypatch.setattr(worker.guardrails, "check", lambda p, use_judge=True: {"ok": True, "hard": [], "soft": []})
    monkeypatch.setattr(worker.alerts, "notify", lambda *a, **k: None)
    sent = []

    class OK:
        def publish(self, post):
            sent.append(post["id"])
            return PublishResult("1", 200)

    monkeypatch.setattr(worker, "get_publisher", lambda channel, db: OK())
    db = FakeDB()
    simulate.set_mode(db, mode)
    db.add_post()
    assert worker.process(db, db.claim()[0]) == status
    assert sent == [] and simulate.current(db) is None  # nothing reached the platform; switch is off again
    db.add_post()
    assert worker.process(db, db.claim()[-1]) == "published"
