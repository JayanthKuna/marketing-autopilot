"""'Plan my week': pick topics by pillar share, skip recently used, respect channel cadence."""
from __future__ import annotations

import random
from datetime import datetime, timedelta, timezone

from . import brand_context


def pick_topics(db, n: int) -> list[dict]:
    topics = db.table("topics").select("*").execute().data
    shares = {p["pillar"]: p["share"] for p in brand_context.pillars()}
    # pillar deficit over the last 30 days vs target share
    since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    recent = db.table("posts").select("pillar").gte("created_at", since).execute().data
    counts = {k: 0 for k in shares}
    for r in recent:
        if r["pillar"] in counts:
            counts[r["pillar"]] += 1
    total = max(sum(counts.values()), 1)
    chosen: list[dict] = []
    for _ in range(n):
        order = sorted(shares, key=lambda k: counts[k] / total - shares[k])
        for pillar in order:
            pool = [t for t in topics if t["pillar"] == pillar and t not in chosen]
            if pool:
                pool.sort(key=lambda t: (t["times_used"], t["last_used_at"] or ""))
                best = [t for t in pool if t["times_used"] == pool[0]["times_used"]]
                t = random.choice(best)
                chosen.append(t)
                counts[pillar] += 1
                total += 1
                break
    return chosen


def next_slot(base: datetime, offset_days: int, hour: int = 9) -> datetime:
    """IST hour -> UTC (IST = UTC+5:30)."""
    day = (base + timedelta(days=offset_days)).replace(hour=0, minute=0, second=0, microsecond=0)
    return day + timedelta(hours=hour) - timedelta(hours=5, minutes=30)
