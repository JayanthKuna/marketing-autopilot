from collections import Counter, defaultdict

from fastapi import APIRouter

from ..db import get_db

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


@router.get("/insights")
def insights():
    db = get_db()
    posts = db.table("posts").select("id,channel,pillar,status,subject,body,published_at").execute().data
    events = db.table("metrics_events").select("post_id,type,value,ts").limit(5000).execute().data
    per_post: dict[str, Counter] = defaultdict(Counter)
    totals: Counter = Counter()
    sub_series = []
    for e in events:
        if e["type"] == "subscribers":
            sub_series.append({"ts": e["ts"], "value": e["value"]})
            continue
        per_post[e["post_id"]][e["type"]] += 1
        totals[e["type"]] += 1
    published = [p for p in posts if p["status"] == "published"]
    pillar_counts = Counter(p["pillar"] for p in published)
    from ..services import brand_context
    targets = {p["pillar"]: p["share"] for p in brand_context.pillars()}
    n = max(len(published), 1)
    pillar_mix = [{"pillar": k, "actual": round(pillar_counts.get(k, 0) / n, 2), "target": v, "count": pillar_counts.get(k, 0)} for k, v in targets.items()]
    top = []
    for p in published:
        m = per_post.get(p["id"], Counter())
        score = m["link_click"] + m["clicked"] * 2 + m["opened"]
        top.append({**p, "metrics": dict(m), "score": score})
    top.sort(key=lambda x: x["score"], reverse=True)
    return {
        "counts": dict(Counter(p["status"] for p in posts)),
        "totals": dict(totals),
        "pillar_mix": pillar_mix,
        "top_posts": top[:10],
        "subscribers": sorted(sub_series, key=lambda s: s["ts"])[-30:],
    }
