"""Engagement numbers. Clicks and email events are one row each; reactions and typed-in numbers are one row holding a total."""
from __future__ import annotations

import logging
from collections import Counter, defaultdict

from ..config import get_settings
from . import campaigns, members

log = logging.getLogger("autopilot")

TOTAL_TYPES = {"reactions", "views", "likes", "comments", "shares"}   # value is the current total
MANUAL = {"telegram": ("views",), "linkedin": ("views", "likes", "comments", "shares")}


def by_post(events: list[dict]) -> dict[str, Counter]:
    out: dict[str, Counter] = defaultdict(Counter)
    for e in events:
        if e.get("post_id") and e["type"] != "subscribers":
            out[e["post_id"]][e["type"]] += int(e.get("value") or 0) if e["type"] in TOTAL_TYPES else 1
    return out


def score(m: Counter) -> int:
    """One number to rank posts by. Views are left out: they would swamp everything else."""
    return 3 * (m["link_click"] + m["clicked"]) + 2 * (m["reactions"] + m["likes"] + m["comments"] + m["shares"]) + m["opened"]


def set_total(db, post_id: str, kind: str, value: int, meta: dict | None = None) -> None:
    db.table("metrics_events").delete().eq("post_id", post_id).eq("type", kind).execute()
    db.table("metrics_events").insert({"post_id": post_id, "type": kind, "value": value, "meta": meta}).execute()


def member_history(db) -> list[dict]:
    """Telegram member count, one reading per IST day (the newest that day). Older readings come from before member_counts existed."""
    members.maybe_sync(db)
    by_day: dict = {}
    legacy = db.table("metrics_events").select("ts,value").eq("type", "subscribers").order("ts", desc=True).limit(200).execute().data
    for r in sorted(legacy, key=lambda r: r["ts"]):
        by_day[campaigns.ist_date(r["ts"])] = {"ts": r["ts"], "value": int(r["value"])}
    try:
        rows = db.table("member_counts").select("*").eq("chat_id", get_settings().telegram_channel_id).order("day", desc=True).limit(200).execute().data
    except Exception:  # 003_members.sql not run yet
        rows = []
    for r in sorted(rows, key=lambda r: r["synced_at"]):
        by_day[campaigns.ist_date(r["synced_at"])] = {"ts": r["synced_at"], "value": int(r["value"])}
    return [by_day[d] for d in sorted(by_day)]
