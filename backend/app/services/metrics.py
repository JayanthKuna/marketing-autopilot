"""Engagement numbers. Clicks and email events are one row each; reactions and typed-in numbers are one row holding a total."""
from __future__ import annotations

import logging
from collections import Counter, defaultdict
from datetime import datetime, timezone

from . import campaigns
from .publishers import telegram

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
    """Telegram member count, one reading a day. Takes today's if the nightly job missed it (server asleep)."""
    rows = db.table("metrics_events").select("ts,value").eq("type", "subscribers").order("ts", desc=True).limit(200).execute().data
    rows = sorted(rows, key=lambda r: r["ts"])
    now = datetime.now(timezone.utc)
    if not rows or campaigns.ist_date(rows[-1]["ts"]) < campaigns.ist_date(now):
        try:
            row = {"type": "subscribers", "value": telegram.member_count(), "ts": now.isoformat()}
            db.table("metrics_events").insert(row).execute()
            rows.append(row)
        except Exception:  # keep showing the last known number
            log.warning("could not read the Telegram member count")
    return [{"ts": r["ts"], "value": int(r["value"])} for r in rows]
