"""Telegram member count: synced about every 10 minutes (from the tick), on a join or leave, or on demand.
The count always comes from getChatMemberCount, never from +1/-1 arithmetic. One row per channel per IST day."""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from ..config import get_settings
from . import campaigns
from .publishers import telegram

log = logging.getLogger("autopilot")
SYNC_EVERY_S = 600   # background sync
COOLDOWN_S = 45      # a manual refresh inside this window returns the stored number


def current(db) -> dict | None:
    """The newest stored reading: {value, last_member_sync_at}."""
    rows = db.table("member_counts").select("*").eq("chat_id", get_settings().telegram_channel_id).order("synced_at", desc=True).limit(3).execute().data
    if not rows:
        return None
    r = max(rows, key=lambda x: x["synced_at"])
    return {"value": int(r["value"]), "last_member_sync_at": r["synced_at"]}


def sync(db, min_age: int = SYNC_EVERY_S) -> dict:
    """Read Telegram unless the stored number is younger than min_age seconds. Returns the number and whether it was cached."""
    last = current(db)
    now = datetime.now(timezone.utc)
    if last and (now - datetime.fromisoformat(last["last_member_sync_at"])).total_seconds() < min_age:
        return {**last, "cached": True}
    value = telegram.member_count()
    db.table("member_counts").upsert({"chat_id": get_settings().telegram_channel_id, "day": campaigns.ist_date(now).isoformat(),
                                      "value": value, "synced_at": now.isoformat()}, on_conflict="chat_id,day").execute()
    return {"value": value, "last_member_sync_at": now.isoformat(), "cached": False}


def maybe_sync(db, min_age: int = SYNC_EVERY_S) -> None:
    """Fail-soft: a Telegram or database problem is logged and never breaks the caller."""
    try:
        sync(db, min_age)
    except Exception as e:
        log.warning("member count sync failed: %s", str(e)[:120])
