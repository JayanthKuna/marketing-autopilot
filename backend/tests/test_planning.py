"""Approval of planned posts, repeat planning, channel and season choice, launch wording."""
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.routers import posts
from app.services import brand_context, campaigns, guardrails, planner, slots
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


def _plan_db():
    db = _topics_db()
    db.tables["settings"][0].update(telegram_max_per_week=1, email_min_days_between=14)
    return db


def test_planning_twice_does_not_duplicate():
    db = _plan_db()
    assert slots.ensure_slots(db, today=date(2027, 2, 7)) > 0
    assert slots.ensure_slots(db, today=date(2027, 2, 7)) == 0


def test_fortnight_follows_the_rhythm():
    db = _plan_db()
    slots.ensure_slots(db, today=date(2027, 2, 7))  # a Sunday
    rows = db.tables["plan_slots"]
    counts = {c: sum(r["channel"] == c for r in rows) for c in slots.RHYTHM}
    assert counts == {"linkedin": 6, "telegram": 2, "email": 1}
    pillar = {t["id"]: t["pillar"] for t in db.tables["topics"]}
    for r in rows:
        listed = r["channel"] in planner.pillar_channels()[pillar[r["topic_id"]]]
        assert listed != r["outside_best_channel"]  # off-channel only when clearly marked
    assert sum(r["outside_best_channel"] for r in rows) == 1


def test_campaign_posts_take_their_day():
    db = _plan_db()
    slots.ensure_slots(db, today=date(2027, 1, 7))
    launch = [r for r in db.tables["plan_slots"] if r["slot_date"] == "2027-01-15" and r["channel"] == "telegram"]
    assert [r["topic_id"] for r in launch] == ["T24"]


def test_off_channel_suggestions_are_not_written_automatically(monkeypatch):
    db = _plan_db()
    day = (campaigns.ist_date() + timedelta(days=1)).isoformat()
    db.tables["plan_slots"] = [{"id": "s1", "slot_date": day, "channel": "linkedin", "topic_id": "T07",
                               "status": "suggested", "outside_best_channel": True}]
    monkeypatch.setattr(slots, "write_slot", lambda *a: pytest.fail("must wait for the founder"))
    assert slots.write_due(db) == 0


@pytest.mark.parametrize("text", ["Good for your heart", "No added sugar here", "wazan kam karo", "Our gut-friendly mix"])
def test_more_never_say_wording_is_caught(text):
    assert guardrails.banned_in(text)


def test_our_recipes_pass_the_brand_rules():
    for r in brand_context.recipes():
        assert not guardrails.banned_in(f"{r['name']} {r['steps']}"), r["name"]


def _customer_flags(body):
    return [f for f in guardrails.layer1({"channel": "telegram", "body": body})["hard"] if f["rule"] == "customer_content"]


@pytest.mark.parametrize("body", ["A customer said they finished a long afternoon with our puffs.", "Customers tell us it is their desk favourite."])
def test_unnamed_customer_reviews_are_held(body):
    assert _customer_flags(body)


@pytest.mark.parametrize("body", ["A crunchy way to finish a long afternoon.", "Our customer support team packs a smile.", "Tell us what you snack on."])
def test_ordinary_warm_lines_pass(body):
    assert not _customer_flags(body)


def test_off_channel_posts_get_a_caution_not_a_block():
    post = {"channel": "telegram", "pillar": "Founder journey", "body": "How we started."}
    out = guardrails.layer1(post)
    assert not out["hard"]
    assert any(f["rule"] == "channel_choice" and "LinkedIn" in f["message"] for f in out["soft"])
    assert not guardrails.layer1({**post, "pillar": "Snack moments"})["soft"]


def test_writer_drops_the_sales_push_only_off_channel(monkeypatch):
    from app.services import generator
    seen = []
    monkeypatch.setattr(generator, "_ask", lambda prompt, channel: seen.append(prompt) or {})
    monkeypatch.setattr(generator, "_build", lambda *a, **k: None)
    for pillar in ("Millet 101", "Offers and launches"):
        generator.generate_post({"pillar": pillar, "topic": "x"}, "telegram")
    assert generator.OFF_CHANNEL in seen[0] and generator.OFF_CHANNEL not in seen[1]
