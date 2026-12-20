"""'Plan my content': pick topics by pillar share, only on a pillar's listed channels and in season."""
from __future__ import annotations

import random
from datetime import datetime, timedelta, timezone

from . import brand_context, campaigns

# Names used in content_pillars.csv -> our channel ids. Telegram stands in for WhatsApp.
CHANNEL_NAMES = {"email": "email", "whatsapp": "telegram", "telegram": "telegram", "linkedin": "linkedin", "instagram": "instagram"}


def pillar_channels() -> dict[str, set[str]]:
    return {p["pillar"]: {CHANNEL_NAMES.get(c.strip().lower(), c.strip().lower()) for c in p["best_channels"].split(";")}
            for p in brand_context.pillars()}


def off_channel(pillar: str | None, channel: str) -> bool:
    """True when the client's content_pillars.csv does not list this channel for the pillar."""
    listed = pillar_channels().get(pillar or "")
    return bool(listed) and channel not in listed


def pick_topics(db, slots: list[tuple[str, datetime]], exclude: set | None = None,
                outside: set[int] | None = None) -> list[dict | None]:
    """One topic (or None) per (channel, when) slot, in the same order.
    Slots whose index is in `outside` take Snack moments although the channel is not listed for it."""
    topics = db.table("topics").select("*").execute().data
    shares = {p["pillar"]: p["share"] for p in brand_context.pillars()}
    channels = pillar_channels()
    # pillar deficit over the last 30 days vs target share
    since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    recent = db.table("posts").select("pillar").gte("created_at", since).execute().data
    counts = {k: 0 for k in shares}
    for r in recent:
        if r["pillar"] in counts:
            counts[r["pillar"]] += 1
    total = max(sum(counts.values()), 1)
    chosen: list[dict | None] = []
    taken = set(exclude or ())
    for i, (channel, when) in enumerate(slots):
        on = campaigns.ist_date(when)
        pick = None
        if i in (outside or ()):
            wanted = ["Snack moments"]
        else:
            wanted = [k for k in sorted(shares, key=lambda k: counts[k] / total - shares[k]) if channel in channels[k]]
        for pillar in wanted:
            pool = [t for t in topics if t["pillar"] == pillar and t["id"] not in taken and campaigns.in_season(t.get("code"), on)]
            if not pool:
                continue
            least = min(t["times_used"] for t in pool)
            pick = random.choice([t for t in pool if t["times_used"] == least])
            counts[pillar] += 1
            total += 1
            taken.add(pick["id"])
            break
        chosen.append(pick)
    return chosen


def next_slot(base: datetime, offset_days: int, hour: int = 9) -> datetime:
    """IST hour -> UTC (IST = UTC+5:30)."""
    day = (base + timedelta(days=offset_days)).replace(hour=0, minute=0, second=0, microsecond=0)
    return day + timedelta(hours=hour) - timedelta(hours=5, minutes=30)
