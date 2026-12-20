from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel

from ..channels import CHANNELS
from ..db import get_db
from ..services import generator, guardrails, worker

router = APIRouter()


def _get(db, pid: str) -> dict:
    rows = db.table("posts").select("*").eq("id", pid).execute().data
    if not rows:
        raise HTTPException(404, "Post not found")
    return rows[0]


def _now():
    return datetime.now(timezone.utc)


def _upd(db, pid, **f):
    f["updated_at"] = _now().isoformat()
    return db.table("posts").update(f).eq("id", pid).execute().data[0]


@router.get("/posts")
def list_posts(start: str | None = None, end: str | None = None, status: str | None = None):
    q = get_db().table("posts").select("*").order("scheduled_at", desc=False, nullsfirst=False)
    if start:
        q = q.gte("scheduled_at", start)
    if end:
        q = q.lt("scheduled_at", end)
    if status:
        q = q.eq("status", status)
    return q.limit(500).execute().data


@router.get("/posts/unscheduled")
def unscheduled():
    return get_db().table("posts").select("*").is_("scheduled_at", "null").in_("status", ["draft", "approved"]) \
        .order("created_at", desc=True).limit(100).execute().data


@router.get("/posts/{pid}")
def get_post(pid: str):
    db = get_db()
    post = _get(db, pid)
    post["attempt_log"] = db.table("publish_attempts").select("*").eq("post_id", pid).order("attempt_no").execute().data
    return post


class EditIn(BaseModel):
    subject: str | None = None
    body: str | None = None
    hashtags: list[str] | None = None
    image_mode: str | None = None
    image_prompt: str | None = None


@router.patch("/posts/{pid}")
def edit(pid: str, body: EditIn):
    db = get_db()
    post = _get(db, pid)
    if post["status"] in ("publishing", "published"):
        raise HTTPException(409, f"Cannot edit a {post['status']} post")
    fields = {k: v for k, v in body.model_dump().items() if v is not None}
    merged = {**post, **fields}
    report = guardrails.check(merged)
    fields.update(guardrail_report=report, risk_level=generator.risk_level(merged), auto_approved=False)
    if post["status"] in ("approved", "scheduled"):
        fields["status"] = "draft"  # edits need re-approval
    return _upd(db, pid, **fields)


class TextIn(BaseModel):
    channel: str
    subject: str | None = None
    body: str = ""
    hashtags: list[str] = []


@router.post("/check-text")
def check_text(body: TextIn):
    """Instant rule check while typing: deterministic rules only, no AI, nothing saved."""
    if body.channel not in CHANNELS:
        raise HTTPException(400, "Unknown channel")
    return guardrails.layer1(body.model_dump())


class RewriteIn(BaseModel):
    action: str


@router.post("/posts/{pid}/rewrite")
def rewrite(pid: str, body: RewriteIn):
    db = get_db()
    post = _get(db, pid)
    if post["status"] in ("publishing", "published"):
        raise HTTPException(409, f"Cannot edit a {post['status']} post")
    if body.action not in generator.REWRITES:
        raise HTTPException(400, "Unknown action")
    try:
        fields = generator.rewrite(post, body.action)
    except RuntimeError as e:
        raise HTTPException(502, str(e)[:300]) from None
    merged = {**post, **fields}
    fields.update(guardrail_report=guardrails.check(merged), risk_level=generator.risk_level(merged), auto_approved=False)
    if post["status"] in ("approved", "scheduled"):
        fields["status"] = "draft"  # new words need approval again
    return _upd(db, pid, **fields)


@router.post("/posts/{pid}/check")
def recheck(pid: str):
    db = get_db()
    post = _get(db, pid)
    report = guardrails.check(post)
    return _upd(db, pid, guardrail_report=report, risk_level=generator.risk_level(post))


def _require_clean(db, post: dict) -> dict:
    report = guardrails.check(post)
    if not report["ok"]:
        _upd(db, post["id"], guardrail_report=report)
        raise HTTPException(422, {"message": "Blocked by brand guardrails", "hard": report["hard"]})
    return report


@router.post("/posts/{pid}/approve")
def approve(pid: str):
    db = get_db()
    post = _get(db, pid)
    if post["status"] not in ("draft", "failed", "missed", "needs_review", "approved"):
        raise HTTPException(409, f"Cannot approve a {post['status']} post")
    status = "approved"
    if post["status"] in ("draft", "approved") and post.get("scheduled_at"):
        # The worker only publishes 'scheduled', so a planned post must move there on approval.
        if datetime.fromisoformat(post["scheduled_at"]) <= _now():
            raise HTTPException(409, "The planned time has passed. Pick a new time and use Approve & schedule.")
        status = "scheduled"
    report = _require_clean(db, post)
    return _upd(db, pid, status=status, guardrail_report=report, error_kind=None, last_error=None)


class ScheduleIn(BaseModel):
    scheduled_at: datetime


@router.post("/posts/{pid}/schedule")
def schedule(pid: str, body: ScheduleIn):
    db = get_db()
    post = _get(db, pid)
    if post["status"] in ("publishing", "published"):
        raise HTTPException(409, f"Cannot schedule a {post['status']} post")
    report = _require_clean(db, post)
    when = body.scheduled_at if body.scheduled_at.tzinfo else body.scheduled_at.replace(tzinfo=timezone.utc)
    return _upd(db, pid, status="scheduled", scheduled_at=when.isoformat(), next_attempt_at=None, attempts=post["attempts"],
                guardrail_report=report, error_kind=None, last_error=None)


@router.post("/posts/{pid}/publish-now")
def publish_now(pid: str, bg: BackgroundTasks):
    db = get_db()
    post = _get(db, pid)
    if post["status"] in ("publishing", "published"):
        raise HTTPException(409, f"Cannot publish a {post['status']} post")
    report = _require_clean(db, post)
    out = _upd(db, pid, status="scheduled", scheduled_at=_now().isoformat(), next_attempt_at=None,
               guardrail_report=report, error_kind=None, last_error=None)
    bg.add_task(worker.tick)
    return out


@router.post("/posts/{pid}/retry")
def retry(pid: str, bg: BackgroundTasks):
    db = get_db()
    post = _get(db, pid)
    if post["status"] not in ("failed", "missed", "needs_review"):
        raise HTTPException(409, "Only failed, missed or needs_review posts can be retried")
    report = _require_clean(db, post)
    out = _upd(db, pid, status="scheduled", scheduled_at=_now().isoformat(), next_attempt_at=None,
               guardrail_report=report, error_kind=None, last_error=None)
    bg.add_task(worker.tick)
    return out


@router.post("/posts/{pid}/mark-published")
def mark_published(pid: str):
    db = get_db()
    post = _get(db, pid)
    if post["status"] not in ("needs_review", "failed", "missed"):
        raise HTTPException(409, "Nothing to resolve")
    return _upd(db, pid, status="published", published_at=_now().isoformat(), error_kind=None,
                last_error="Marked published manually after checking the channel.")


@router.delete("/posts/{pid}")
def delete(pid: str):
    db = get_db()
    post = _get(db, pid)
    if post["status"] in ("publishing", "published"):
        raise HTTPException(409, "Cannot delete a published post")
    db.table("posts").delete().eq("id", pid).execute()
    return {"ok": True}
