import pytest
from fastapi import HTTPException

from app.routers import analytics
from app.services import members, metrics, reactions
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


def _tg(monkeypatch, values):
    calls = []
    monkeypatch.setattr(members.telegram, "member_count", lambda: calls.append(1) or values[min(len(calls), len(values)) - 1])
    return calls


def test_member_sync_waits_between_background_reads(monkeypatch):
    calls = _tg(monkeypatch, [12, 13])
    db = FakeDB()
    assert members.sync(db)["value"] == 12
    assert members.sync(db)["cached"] is True
    assert len(calls) == 1
    assert metrics.member_history(db)[-1]["value"] == 12


def test_refresh_cooldown_and_one_row_per_day(monkeypatch):
    calls = _tg(monkeypatch, [12, 13])
    db = FakeDB()
    members.sync(db, members.COOLDOWN_S)
    assert members.sync(db, members.COOLDOWN_S)["cached"] is True      # inside the cooldown: stored number
    db.tables["member_counts"][0]["synced_at"] = "2020-01-01T00:00:00+00:00"
    db.tables["member_counts"][0]["day"] = members.campaigns.ist_date(members.datetime.now(members.timezone.utc)).isoformat()
    assert members.sync(db, members.COOLDOWN_S)["value"] == 13        # after it: read again
    assert len(db.tables["member_counts"]) == 1                      # today's row was overwritten
    assert len(calls) == 2


def test_member_sync_failure_is_soft(monkeypatch):
    def boom():
        raise RuntimeError("telegram down")
    monkeypatch.setattr(members.telegram, "member_count", boom)
    members.maybe_sync(FakeDB())  # must not raise
