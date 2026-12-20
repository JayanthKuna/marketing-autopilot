"""Approval of planned posts, repeat planning, channel and season choice, launch wording."""
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.routers import plan as plan_router
from app.routers import posts
from app.services import brand_context, campaigns, planner
from tests.fakedb import FakeDB


def _at(days):
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


@pytest.fixture
def db(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(posts, "get_db", lambda: db)
    monkeypatch.setattr(posts.guardrails, "check", lambda p, use_judge=True: {"ok": True, "hard": [], "soft": []})
    return db


def test_approving_a_planned_draft_schedules_it(db):
    p = db.add_post(status="draft", scheduled_at=_at(2))
    assert posts.approve(p["id"])["status"] == "scheduled"


def test_approving_an_undated_draft_only_approves(db):
    p = db.add_post(status="draft", scheduled_at=None)
    assert posts.approve(p["id"])["status"] == "approved"


def test_approving_after_the_planned_time_asks_for_a_new_one(db):
    p = db.add_post(status="draft", scheduled_at=_at(-1))
    with pytest.raises(HTTPException) as e:
        posts.approve(p["id"])
    assert e.value.status_code == 409 and p["status"] == "draft"


def test_planning_twice_does_not_duplicate(monkeypatch):
    db = FakeDB()
    db.tables["settings"][0].update(telegram_max_per_week=1, email_min_days_between=14)
    monkeypatch.setattr(plan_router, "get_db", lambda: db)
    monkeypatch.setattr(plan_router.planner, "pick_topics", lambda _db, slots: [{"id": None}] * len(slots))

    def fake_create(_db, _topic, channels, _mode, scheduled):
        return [db.add_post(channel=c, status="draft", scheduled_at=scheduled[c]) for c in channels]

    monkeypatch.setattr(plan_router, "create_posts", fake_create)
    body = plan_router.PlanIn(weeks=4)
    assert plan_router.plan(body)["created"] == 6
    assert plan_router.plan(body)["created"] == 0


def _topics_db():
    db = FakeDB()
    db.tables["topics"] = [{"id": t["topic_id"], "code": t["topic_id"], "pillar": t["pillar"], "topic": t["topic"],
                            "times_used": 0, "last_used_at": None} for t in brand_context.topics_seed()]
    return db


def test_topics_only_go_to_their_listed_channels():
    allowed = planner.pillar_channels()
    slots = [(c, datetime(2027, 1, d, 12, tzinfo=timezone.utc)) for d in range(1, 8) for c in ("telegram", "email")]
    for (channel, _), topic in zip(slots, planner.pick_topics(_topics_db(), slots)):
        assert channel in allowed[topic["pillar"]]
        assert topic["pillar"] != "Founder journey"  # LinkedIn only


def test_out_of_season_topics_are_skipped():
    assert not campaigns.in_season("T11", date(2026, 12, 20))  # monsoon
    assert campaigns.in_season("T11", date(2027, 7, 1))
    assert campaigns.in_season("T24", date(2027, 1, 15))
    assert not campaigns.in_season("T24", date(2027, 1, 16))
    assert campaigns.in_season("T01", date(2027, 7, 1))


def test_unlaunched_product_is_flagged_until_launch_day():
    cookie = next(p for p in brand_context.products() if p["sku"] == "MM-RCC-05")
    assert "NOT ON SALE" in brand_context.product_line(cookie, date(2027, 1, 14))
    assert "NOT ON SALE" not in brand_context.product_line(cookie, date(2027, 1, 15))
