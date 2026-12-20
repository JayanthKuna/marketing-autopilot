from datetime import datetime, timedelta, timezone

from fastapi import APIRouter
from pydantic import BaseModel

from ..db import get_db
from ..services import planner
from .generate import create_posts, _settings

router = APIRouter()


class PlanIn(BaseModel):
    weeks: int = 1
    image_mode: str = "none"


@router.post("/plan")
def plan(body: PlanIn):
    """Fill the next N weeks: 1 Telegram post per week (brand cadence) and 1 email every 2 weeks."""
    db = get_db()
    cfg = _settings(db)
    base = datetime.now(timezone.utc)
    # Every dated post holds its slot, drafts included, so planning twice does not duplicate.
    existing = db.table("posts").select("channel,scheduled_at").execute().data
    sched = [(e["channel"], e["scheduled_at"]) for e in existing if e["scheduled_at"]]

    def near(channel, when, days):
        return any(c == channel and abs(datetime.fromisoformat(t) - when) < timedelta(days=days) for c, t in sched)

    plan_items: list[tuple[str, datetime]] = []
    for w in range(max(1, min(body.weeks, 6))):
        tg = planner.next_slot(base, w * 7 + 1, hour=18)
        if not near("telegram", tg, 7 / cfg["telegram_max_per_week"] / 2):
            plan_items.append(("telegram", tg))
        em = planner.next_slot(base, w * 7 + 3, hour=9)
        if not near("email", em, cfg["email_min_days_between"]) and not any(c == "email" and abs(t - em) < timedelta(days=cfg["email_min_days_between"]) for c, t in plan_items):
            plan_items.append(("email", em))

    created = []
    for (channel, when), topic in zip(plan_items, planner.pick_topics(db, plan_items)):
        if not topic:
            continue
        created += create_posts(db, topic, [channel], body.image_mode, {channel: when.isoformat()})
    return {"created": len(created), "posts": created}
