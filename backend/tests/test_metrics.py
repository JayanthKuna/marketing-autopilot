import pytest
from fastapi import HTTPException

from app.routers import analytics
from app.services import metrics, reactions
from tests.fakedb import FakeDB


@pytest.fixture
def db(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(analytics, "get_db", lambda: db)
    monkeypatch.setattr(reactions.get_settings(), "telegram_channel_id", "-100123")
    return db


def _reaction(message_id, chat_id=-100123, total=3):
    return {"update_id": 7, "message_reaction_count": {"chat": {"id": chat_id}, "message_id": message_id,
                                                       "reactions": [{"type": {"type": "emoji", "emoji": "+1"}, "total_count": total}]}}


def test_reaction_counts_replace_the_old_total(db):
    post = db.add_post(status="published", external_id="55")
    assert reactions.apply(db, _reaction(55, total=3)) and reactions.apply(db, _reaction(55, total=2))
    assert metrics.by_post(db.tables["metrics_events"])[post["id"]]["reactions"] == 2


def test_reactions_from_elsewhere_are_ignored(db):
    db.add_post(status="published", external_id="55")
    assert not reactions.apply(db, _reaction(55, chat_id=-100999))
    assert not reactions.apply(db, _reaction(99))


def test_typed_numbers_are_saved_only_for_what_the_channel_has(db):
    p = db.add_post(status="published", channel="telegram")
    assert analytics.save_metrics(p["id"], analytics.MetricsIn(views=40, likes=9))["metrics"] == {"views": 40}
    assert analytics.save_metrics(p["id"], analytics.MetricsIn(views=55))["metrics"] == {"views": 55}


def test_numbers_need_a_published_post(db):
    p = db.add_post(status="draft", channel="linkedin")
    with pytest.raises(HTTPException):
        analytics.save_metrics(p["id"], analytics.MetricsIn(likes=1))


def test_clicks_rank_above_views():
    m = metrics.by_post([{"post_id": "a", "type": "views", "value": 1000}, {"post_id": "b", "type": "link_click", "value": 1}])
    assert metrics.score(m["b"]) > metrics.score(m["a"])


def test_members_are_read_only_once_a_day(monkeypatch):
    calls = []
    monkeypatch.setattr(metrics.telegram, "member_count", lambda: calls.append(1) or 12)
    db = FakeDB()
    assert metrics.member_history(db)[-1]["value"] == 12
    metrics.member_history(db)
    assert len(calls) == 1
