from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..channels import CHANNELS
from ..db import get_db
from ..services import brand_context, generator, guardrails

router = APIRouter()


class GenerateIn(BaseModel):
    topic_id: str | None = None
    topic_text: str | None = None
    pillar: str | None = None
    channels: list[str]
    image_mode: str = "none"   # none | generate | infographic | prompt_only
    notes: str | None = None   # facts only the founder knows
    image_kind: str = "photo"  # photo | infographic: what a "prompt_only" brief should describe


def _settings(db) -> dict:
    return db.table("settings").select("*").eq("id", 1).execute().data[0]


def _recent_openings(db, channel: str) -> list[str]:
    rows = db.table("posts").select("body").eq("channel", channel).order("created_at", desc=True).limit(4).execute().data
    return [r["body"][:80].replace("\n", " ") for r in rows]


def create_posts(db, topic: dict, channels: list[str], image_mode: str, scheduled: dict | None = None,
                 notes: str | None = None, image_kind: str = "photo") -> list[dict]:
    settings = _settings(db)
    avoid = {c: _recent_openings(db, c) for c in channels}
    with ThreadPoolExecutor(max_workers=3) as ex:
        drafts = list(ex.map(lambda c: generator.generate_post(
            topic, c, image_mode, publish_at=(scheduled or {}).get(c), notes=notes, avoid=avoid[c], image_kind=image_kind), channels))
    out = []
    for d in drafts:
        if generator.can_auto_approve(d, settings):
            d["status"], d["auto_approved"] = "approved", True
        if scheduled and d["channel"] in scheduled:
            d["scheduled_at"] = scheduled[d["channel"]]
            if d["status"] == "approved":
                d["status"] = "scheduled"
        note = d.pop("image_note", None)  # response only, not a column
        row = db.table("posts").insert(d).execute().data[0]
        out.append({**row, "image_note": note} if note else row)
    if topic.get("id"):
        db.table("topics").update({"times_used": (topic.get("times_used") or 0) + 1,
                                   "last_used_at": "now()"}).eq("id", topic["id"]).execute()
    return out


@router.post("/generate")
def generate(body: GenerateIn):
    db = get_db()
    bad = [c for c in body.channels if c not in CHANNELS]
    if bad or not body.channels:
        raise HTTPException(400, f"Unknown or empty channels: {bad}")
    if body.image_mode not in ("none", "generate", "infographic", "prompt_only"):
        raise HTTPException(400, "Invalid image_mode")
    if body.image_kind not in ("photo", "infographic"):
        raise HTTPException(400, "Invalid image_kind")
    banned = guardrails.banned_in(f"{body.topic_text or ''} {body.notes or ''}")
    if banned:
        raise HTTPException(400, f"Remove wording the brand never uses before generating: {', '.join(banned)}")
    if body.topic_id:
        rows = db.table("topics").select("*").eq("id", body.topic_id).execute().data
        if not rows:
            raise HTTPException(404, "Topic not found")
        topic = rows[0]
    elif body.topic_text and body.pillar in brand_context.pillar_names():
        topic = db.table("topics").insert({"pillar": body.pillar, "topic": body.topic_text.strip()}).execute().data[0]
    else:
        raise HTTPException(400, "Provide topic_id, or topic_text and a valid pillar")
    return create_posts(db, topic, body.channels, body.image_mode, notes=(body.notes or "").strip() or None, image_kind=body.image_kind)
