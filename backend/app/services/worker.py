"""Scheduler tick: claim due posts atomically, re-check guardrails, publish, record, retry or alert."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from ..config import get_settings
from ..db import get_db
from . import alerts, guardrails, members, simulate
from .publishers.base import PublishError, Publisher
from .publishers.email import EmailPublisher
from .publishers.linkedin import LinkedInPublisher
from .publishers.telegram import TelegramPublisher


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.isoformat()


def backoff_minutes() -> list[int]:
    """Retry delays in minutes from RETRY_BACKOFF_MINUTES, e.g. 1,5,15."""
    return [int(x) for x in get_settings().retry_backoff_minutes.split(",")]


def get_publisher(channel: str, db) -> Publisher:
    """The adapter for a channel: telegram, email (Brevo) or linkedin."""
    return {"telegram": TelegramPublisher(), "email": EmailPublisher(db), "linkedin": LinkedInPublisher(db)}[channel]


def _update(db, post_id: str, **fields):
    fields["updated_at"] = iso(now())
    db.table("posts").update(fields).eq("id", post_id).execute()


def mark_missed(db) -> int:
    """Posts overdue by more than the window (e.g. backend was down) are not blindly posted."""
    cfg = db.table("settings").select("missed_window_hours").eq("id", 1).execute().data[0]
    cutoff = iso(now() - timedelta(hours=cfg["missed_window_hours"]))
    rows = db.table("posts").select("id,channel,scheduled_at,next_attempt_at").eq("status", "scheduled") \
        .lt("scheduled_at", cutoff).execute().data
    n = 0
    for r in rows:
        if r.get("next_attempt_at") and r["next_attempt_at"] > cutoff:
            continue  # a retry in progress
        _update(db, r["id"], status="missed", error_kind="missed",
                last_error=f"Not published: overdue by more than {cfg['missed_window_hours']}h. Reschedule or publish now.")
        alerts.notify(db, "missed", f"A {r['channel']} post scheduled for {r['scheduled_at']} was missed. Open the app to reschedule.", r["id"])
        n += 1
    return n


def process(db, post: dict, publisher: Publisher | None = None) -> str:
    """Publish one claimed post (status already 'publishing'). Returns final status."""
    pid = post["id"]
    attempt_no = post["attempts"]
    att = db.table("publish_attempts").insert({"post_id": pid, "attempt_no": attempt_no}).execute().data[0]

    def finish(outcome, http=None, error=None, response=None):
        db.table("publish_attempts").update({"finished_at": iso(now()), "outcome": outcome, "http_status": http,
                                             "error": error, "response": response}).eq("id", att["id"]).execute()

    # Final gate: content may have been edited after approval.
    report = guardrails.check(post)
    if not report["ok"]:
        msg = "Blocked by brand guardrails: " + "; ".join(f"{h['rule']} ({h['match']})" for h in report["hard"])
        _update(db, pid, status="failed", error_kind="permanent", last_error=msg, locked_at=None, guardrail_report=report)
        finish("permanent", error=msg)
        alerts.notify(db, "blocked", msg, pid)
        return "failed"

    try:
        fake = None if publisher else simulate.take(db)
        if fake:
            raise fake
        pub = publisher or get_publisher(post["channel"], db)
        res = pub.publish(post)
    except PublishError as e:
        finish("transient" if e.transient else "permanent", e.http_status, str(e))
        return _handle_error(db, post, e)
    except Exception as e:  # unexpected: outcome unknown, never auto-resend
        msg = f"Unexpected error, outcome unknown: {e}"
        finish("permanent", error=msg)
        _update(db, pid, status="needs_review", error_kind="unknown_outcome", last_error=msg, locked_at=None)
        alerts.notify(db, "needs_review", f"Check the channel before retrying: {msg}", pid)
        return "needs_review"

    _update(db, pid, status="published", published_at=iso(now()), external_id=res.external_id,
            error_kind=None, last_error=None, locked_at=None)
    finish("success", res.http_status, None, res.response)
    return "published"


def _handle_error(db, post: dict, e: PublishError) -> str:
    pid, attempts = post["id"], post["attempts"]
    delays = backoff_minutes()
    if e.transient and attempts <= len(delays):
        wait = delays[attempts - 1] * 60
        if e.retry_after:
            wait = max(wait, e.retry_after)
        _update(db, pid, status="scheduled", next_attempt_at=iso(now() + timedelta(seconds=wait)),
                error_kind="transient", last_error=f"Attempt {attempts} failed, retrying: {e}", locked_at=None)
        return "scheduled"
    kind = "transient" if e.transient else "permanent"
    why = "retries exhausted" if e.transient else "needs your attention (token/config/content)"
    msg = f"{post['channel']} publish failed ({why}): {e}"
    _update(db, pid, status="failed", error_kind=kind, last_error=msg, locked_at=None)
    alerts.notify(db, "publish_failed", msg, pid)
    return "failed"


def tick(db=None) -> dict:
    """One scheduler pass. Safe to run concurrently from several triggers."""
    db = db or get_db()
    s = get_settings()
    missed = mark_missed(db)
    # claim_due_posts (supabase/schema.sql) uses FOR UPDATE SKIP LOCKED, so two overlapping ticks never take the same post.
    claimed = db.rpc("claim_due_posts", {"batch_size": 5, "stale_minutes": s.stale_lock_minutes}).execute().data or []
    results = [process(db, p) for p in claimed]
    members.maybe_sync(db)  # persisted gate (about every 10 minutes), fail-soft, 20 s timeout
    return {"missed": missed, "claimed": len(claimed), "results": results}
