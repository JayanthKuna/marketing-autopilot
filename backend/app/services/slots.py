"""The publishing calendar: suggest what goes out on which day (no AI), then write drafts a few days ahead."""
from __future__ import annotations

import logging
from datetime import date, datetime, time, timedelta

from . import campaigns, planner

log = logging.getLogger("autopilot")

# channel -> (weekdays with Monday=0, IST publish time)
RHYTHM = {"linkedin": ((0, 2, 4), time(9, 30)), "telegram": ((3,), time(18, 0)), "email": ((1,), time(9, 0))}
HORIZON_DAYS = 14
WRITE_AHEAD_DAYS = 3


def slot_time(day: date, channel: str) -> datetime:
    return datetime.combine(day, RHYTHM[channel][1], campaigns.IST)


def _taken(db) -> list[tuple[str, date]]:
    """(channel, day) pairs already used by a slot or a dated post."""
    slots = db.table("plan_slots").select("channel,slot_date").execute().data
    posts = db.table("posts").select("channel,scheduled_at").execute().data
    return [(s["channel"], date.fromisoformat(s["slot_date"])) for s in slots] + \
           [(p["channel"], campaigns.ist_date(p["scheduled_at"])) for p in posts if p["scheduled_at"]]


def _has_room(taken, channel: str, day: date, cfg: dict) -> bool:
    days = [d for c, d in taken if c == channel]
    if day in days:
        return False
    if channel == "telegram":
        return sum(d.isocalendar()[:2] == day.isocalendar()[:2] for d in days) < cfg["telegram_max_per_week"]
    if channel == "email":
        return all(abs((d - day).days) >= cfg["email_min_days_between"] for d in days)
    return True


def is_alternative(channel: str, day: date) -> bool:
    """Snack moments is not listed for LinkedIn. To cover its share we offer (never assume) every other Friday."""
    return channel == "linkedin" and day.weekday() == 4 and day.isocalendar()[1] % 2 == 0


def ensure_slots(db, days: int = HORIZON_DAYS, today: date | None = None) -> int:
    """Fill the coming days with suggestions. Safe to run repeatedly."""
    today = today or campaigns.ist_date()
    cfg = db.table("settings").select("*").eq("id", 1).execute().data[0]
    topics = db.table("topics").select("*").execute().data
    by_code = {t.get("code"): t for t in topics}
    taken = _taken(db)
    horizon = [today + timedelta(days=i) for i in range(1, days + 1)]

    new: list[dict] = []

    def add(day, channel, topic_id=None, outside=False, note=None):
        new.append({"slot_date": day.isoformat(), "channel": channel, "topic_id": topic_id,
                    "outside_best_channel": outside, "status": "suggested"})
        taken.append((channel, day))

    for c in campaigns.dated_posts():  # launch and festival posts claim their day first
        day, topic = date.fromisoformat(c["date"]), by_code.get(c["topic"])
        if day in horizon and topic and _has_room(taken, c["channel"], day, cfg):
            add(day, c["channel"], topic["id"])

    open_days = []
    for day in horizon:
        for channel, (weekdays, _) in RHYTHM.items():
            if day.weekday() in weekdays and _has_room(taken, channel, day, cfg):
                open_days.append((day, channel))
                taken.append((channel, day))

    used = {s["topic_id"] for s in db.table("plan_slots").select("topic_id,status").execute().data if s["status"] == "suggested"}
    used |= {r["topic_id"] for r in new}
    picks = planner.pick_topics(db, [(ch, slot_time(d, ch)) for d, ch in open_days], exclude=used,
                                outside={i for i, (d, ch) in enumerate(open_days) if is_alternative(ch, d)})
    for (day, channel), topic in zip(open_days, picks):
        if topic:
            new.append({"slot_date": day.isoformat(), "channel": channel, "topic_id": topic["id"],
                        "outside_best_channel": is_alternative(channel, day), "status": "suggested"})

    made = 0
    for row in new:
        try:
            db.table("plan_slots").insert(row).execute()
            made += 1
        except Exception:  # another run took the same channel and day
            log.warning("slot %s %s already exists", row["slot_date"], row["channel"])
    return made


def write_slot(db, slot: dict) -> dict | None:
    """Turn a suggestion into a draft. Returns None if someone else is already writing it."""
    from ..routers.generate import create_posts

    claimed = db.table("plan_slots").update({"status": "drafted"}).eq("id", slot["id"]).eq("status", "suggested").execute().data
    if not claimed:
        return None
    try:
        topic = db.table("topics").select("*").eq("id", slot["topic_id"]).execute().data[0]
        when = slot_time(date.fromisoformat(slot["slot_date"]), slot["channel"])
        post = create_posts(db, topic, [slot["channel"]], "none", {slot["channel"]: when.isoformat()})[0]
    except Exception:
        db.table("plan_slots").update({"status": "suggested"}).eq("id", slot["id"]).execute()
        raise
    db.table("plan_slots").update({"post_id": post["id"]}).eq("id", slot["id"]).execute()
    return post


def write_due(db, days: int = WRITE_AHEAD_DAYS) -> int:
    """Write drafts for the next few days. Alternative (off-channel) suggestions wait for the founder."""
    today = campaigns.ist_date()
    last = today + timedelta(days=days)
    rows = db.table("plan_slots").select("*").eq("status", "suggested").execute().data
    made = 0
    for s in sorted(rows, key=lambda r: r["slot_date"]):
        day = date.fromisoformat(s["slot_date"])
        if s["outside_best_channel"] or not s["topic_id"] or not today <= day <= last:
            continue
        if slot_time(day, s["channel"]) <= datetime.now(campaigns.IST):
            continue
        try:
            made += write_slot(db, s) is not None
        except Exception:
            log.exception("could not write slot %s", s["id"])
    return made
