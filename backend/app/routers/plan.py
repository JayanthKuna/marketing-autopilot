from datetime import date, timedelta

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel

from ..db import get_db
from ..services import campaigns, planner, slots

router = APIRouter()


class PlanIn(BaseModel):
    weeks: int = 2


def _slot(db, sid: str) -> dict:
    rows = db.table("plan_slots").select("*").eq("id", sid).execute().data
    if not rows:
        raise HTTPException(404, "Suggestion not found")
    return rows[0]


@router.post("/plan")
def plan(body: PlanIn, bg: BackgroundTasks):
    """Suggest the next N weeks at once (no AI), then write the next few days in the background."""
    db = get_db()
    created = slots.ensure_slots(db, days=7 * max(1, min(body.weeks, 4)))
    bg.add_task(slots.write_due, db)
    return {"created": created}


@router.get("/slots")
def list_slots(start: str, end: str):
    db = get_db()
    rows = db.table("plan_slots").select("*").eq("status", "suggested").gte("slot_date", start[:10]) \
        .lt("slot_date", end[:10]).order("slot_date").execute().data
    topics = {t["id"]: t for t in db.table("topics").select("id,topic,pillar").execute().data}
    today = campaigns.ist_date().isoformat()
    return [{**r, "topic": topics[r["topic_id"]]["topic"], "pillar": topics[r["topic_id"]]["pillar"],
             "when": slots.slot_time(date.fromisoformat(r["slot_date"]), r["channel"]).isoformat()}
            for r in rows if r["topic_id"] in topics and r["slot_date"] >= today]


@router.post("/slots/{sid}/write")
def write(sid: str):
    db = get_db()
    slot = _slot(db, sid)
    if slot["status"] != "suggested":
        raise HTTPException(409, "This suggestion was already written or skipped")
    try:
        post = slots.write_slot(db, slot)
    except RuntimeError as e:  # AI unavailable or out of quota
        raise HTTPException(502, str(e)[:300]) from None
    if not post:
        raise HTTPException(409, "Already being written")
    return post


@router.post("/slots/{sid}/skip")
def skip(sid: str):
    db = get_db()
    _slot(db, sid)
    db.table("plan_slots").update({"status": "skipped"}).eq("id", sid).execute()
    return {"ok": True}


@router.post("/slots/{sid}/swap")
def swap(sid: str):
    """Another topic from a pillar that lists this channel."""
    db = get_db()
    slot = _slot(db, sid)
    day = date.fromisoformat(slot["slot_date"])
    pick = planner.pick_topics(db, [(slot["channel"], slots.slot_time(day, slot["channel"]))], exclude={slot["topic_id"]})[0]
    if not pick:
        raise HTTPException(409, "No other topic fits this channel and date")
    db.table("plan_slots").update({"topic_id": pick["id"], "outside_best_channel": False}).eq("id", sid).execute()
    return {"ok": True}
