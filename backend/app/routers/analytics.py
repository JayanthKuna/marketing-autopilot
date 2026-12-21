from collections import Counter, defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ..channels import CHANNELS
from ..db import get_db
from ..services import brand_context, campaigns, members, metrics, slots

router = APIRouter()


@router.get("/status")
def status():
    """Drives the red banner: anything the founder needs to look at."""
    db = get_db()
    bad = db.table("posts").select("id,channel,status,last_error,scheduled_at").in_("status", ["failed", "needs_review", "missed"]).execute().data
    review = db.table("posts").select("id", count="exact").eq("status", "draft").execute().count
    alerts = db.table("alerts").select("*").eq("acknowledged", False).order("ts", desc=True).limit(10).execute().data
    return {"problems": bad, "needs_review": review, "alerts": alerts}


@router.post("/alerts/ack")
def ack():
    get_db().table("alerts").update({"acknowledged": True}).eq("acknowledged", False).execute()
    return {"ok": True}


@router.get("/activity")
def activity():
    db = get_db()
    posts = db.table("posts").select("id,channel,pillar,status,subject,body,scheduled_at,published_at,attempts,error_kind,last_error") \
        .in_("status", ["published", "failed", "needs_review", "missed", "publishing", "scheduled"]).order("updated_at", desc=True).limit(80).execute().data
    attempts = db.table("publish_attempts").select("*").order("started_at", desc=True).limit(120).execute().data
    by_post = defaultdict(list)
    for a in attempts:
        by_post[a["post_id"]].append(a)
    for p in posts:
        p["attempt_log"] = sorted(by_post.get(p["id"], []), key=lambda a: a["attempt_no"])
    alerts = db.table("alerts").select("*").order("ts", desc=True).limit(30).execute().data
    return {"posts": posts, "alerts": alerts}


def _engagement(db):
    events = db.table("metrics_events").select("post_id,type,value").neq("type", "subscribers").limit(5000).execute().data
    return metrics.by_post(events)


def _ranked(posts: list[dict], per_post: dict) -> list[dict]:
    out = [{**p, "metrics": dict(per_post.get(p["id"], {})), "score": metrics.score(per_post.get(p["id"], Counter()))} for p in posts]
    return sorted(out, key=lambda p: p["score"], reverse=True)


def _best(ranked: list[dict], key: str) -> list[dict]:
    """Average engagement per channel or pillar, with its strongest post. Highest average first."""
    groups = defaultdict(list)
    for p in ranked:
        groups[p[key]].append(p)
    out = [{"name": k, "posts": len(v), "average": round(sum(p["score"] for p in v) / len(v), 1), "best": v[0] if v[0]["score"] else None}
           for k, v in groups.items() if k]
    return sorted(out, key=lambda g: g["average"], reverse=True)


def _takeaway(by_pillar: list[dict]) -> str:
    if not by_pillar or not by_pillar[0]["average"]:
        return "No clicks or reactions yet, so it is too early to say what works."
    top = by_pillar[0]
    early = " This rests on very few posts, so treat it as an early sign." if top["posts"] < 3 else ""
    return f"{top['name']} is getting the most response so far (average score {top['average']} across {top['posts']} published).{early}"


@router.get("/insights")
def insights():
    db = get_db()
    posts = db.table("posts").select("id,channel,pillar,status,subject,body,published_at").limit(1000).execute().data
    per_post = _engagement(db)
    totals: Counter = Counter()
    for m in per_post.values():
        totals.update(m)
    published = [p for p in posts if p["status"] == "published"]
    ranked = _ranked(published, per_post)
    by_pillar = _best(ranked, "pillar")
    pillar_counts = Counter(p["pillar"] for p in published)
    n = max(len(published), 1)
    pillar_mix = [{"pillar": p["pillar"], "actual": round(pillar_counts.get(p["pillar"], 0) / n, 2), "target": p["share"],
                   "count": pillar_counts.get(p["pillar"], 0)} for p in brand_context.pillars()]
    return {
        "counts": dict(Counter(p["status"] for p in posts)),
        "totals": dict(totals),
        "pillar_mix": pillar_mix,
        "top_posts": ranked[:10],
        "by_channel": _best(ranked, "channel"),
        "by_pillar": by_pillar,
        "takeaway": _takeaway(by_pillar),
        "subscribers": metrics.member_history(db),
        "members": members.current(db),
    }


@router.post("/telegram/members/refresh")
def refresh_members():
    """Re-read the Telegram member count now. Within 45 s of the last read the stored number is returned instead."""
    db = get_db()
    try:
        return members.sync(db, members.COOLDOWN_S)
    except Exception as e:
        last = members.current(db)
        return {**(last or {"value": None, "last_member_sync_at": None}), "cached": True, "error": str(e)[:150]}


@router.get("/month")
def month(month: str):
    """One month at a glance. `month` is YYYY-MM, in Indian time."""
    try:
        first = date.fromisoformat(f"{month}-01")
    except ValueError:
        raise HTTPException(400, "month must be YYYY-MM") from None
    days = [first + timedelta(days=i) for i in range(31) if (first + timedelta(days=i)).month == first.month]
    db = get_db()
    cfg = db.table("settings").select("*").eq("id", 1).execute().data[0]
    posts = db.table("posts").select("id,channel,pillar,status,subject,body,scheduled_at,published_at").limit(1000).execute().data
    dated = []
    for p in posts:
        when = p["published_at"] or p["scheduled_at"]
        if when and campaigns.ist_date(when).replace(day=1) == first:
            dated.append({**p, "day": campaigns.ist_date(when)})
    rows = db.table("plan_slots").select("channel,slot_date,status").eq("status", "suggested").execute().data
    suggested = [(s["channel"], date.fromisoformat(s["slot_date"])) for s in rows]
    suggested = [(c, d) for c, d in suggested if d.replace(day=1) == first]

    weekdays = {c: [d for d in days if d.weekday() in slots.RHYTHM[c][0]] for c in slots.RHYTHM}
    targets = {"linkedin": len(weekdays["linkedin"]),
               "telegram": len(weekdays["telegram"]) * min(1, cfg["telegram_max_per_week"]),
               "email": max(1, len(days) // cfg["email_min_days_between"])}
    channels = [{"channel": c, "target": targets[c],
                 "published": sum(p["channel"] == c and p["status"] == "published" for p in dated),
                 "planned": sum(p["channel"] == c and p["status"] != "published" for p in dated),
                 "suggested": sum(sc == c for sc, _ in suggested)} for c in CHANNELS]

    # Days still ahead where the rhythm expects a LinkedIn or Telegram post and there is nothing.
    covered = {(p["channel"], p["day"]) for p in dated} | set(suggested)
    today = campaigns.ist_date()
    gaps = sorted({d.isoformat() for c in ("linkedin", "telegram") for d in weekdays[c] if d > today and (c, d) not in covered})

    pillar_counts = Counter(p["pillar"] for p in dated)
    total = max(sum(pillar_counts.values()), 1)
    top = [p for p in _ranked([p for p in dated if p["status"] == "published"], _engagement(db)) if p["score"]][:3]
    return {
        "channels": channels,
        "pillars": [{"pillar": p["pillar"], "actual": round(pillar_counts.get(p["pillar"], 0) / total, 2), "target": p["share"]}
                    for p in brand_context.pillars()],
        "gaps": gaps,
        "drafts": sum(p["status"] == "draft" for p in dated),
        "problems": sum(p["status"] in ("failed", "missed", "needs_review") for p in dated),
        "top": [{"id": p["id"], "channel": p["channel"], "title": p["subject"] or p["body"][:80], "score": p["score"]} for p in top],
    }


def _post(db, pid: str) -> dict:
    rows = db.table("posts").select("id,channel,status").eq("id", pid).execute().data
    if not rows:
        raise HTTPException(404, "Post not found")
    return rows[0]


@router.get("/posts/{pid}/metrics")
def post_metrics(pid: str):
    db = get_db()
    post = _post(db, pid)
    events = db.table("metrics_events").select("post_id,type,value").eq("post_id", pid).limit(2000).execute().data
    return {"metrics": dict(metrics.by_post(events).get(pid, {})), "manual": list(metrics.MANUAL.get(post["channel"], ()))}


class MetricsIn(BaseModel):
    views: int | None = Field(default=None, ge=0, le=10_000_000)
    likes: int | None = Field(default=None, ge=0, le=10_000_000)
    comments: int | None = Field(default=None, ge=0, le=10_000_000)
    shares: int | None = Field(default=None, ge=0, le=10_000_000)


@router.post("/posts/{pid}/metrics")
def save_metrics(pid: str, body: MetricsIn):
    db = get_db()
    post = _post(db, pid)
    if post["status"] != "published":
        raise HTTPException(409, "Numbers can only be added to published posts")
    for kind, value in body.model_dump(exclude_none=True).items():
        if kind in metrics.MANUAL.get(post["channel"], ()):
            metrics.set_total(db, pid, kind, value, {"source": "typed in"})
    return post_metrics(pid)
