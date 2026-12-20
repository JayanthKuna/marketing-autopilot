import logging
from contextlib import asynccontextmanager

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .deps import require_api_key
from .routers import analytics, generate, images, plan, posts, public, settings, testing, topics
from .services import worker

log = logging.getLogger("autopilot")


def _safe_tick():
    try:
        worker.tick()
    except Exception:
        log.exception("tick failed")


def _snapshot_subscribers():
    try:
        from .db import get_db
        from .services.publishers import telegram
        get_db().table("metrics_events").insert({"type": "subscribers", "value": telegram.member_count()}).execute()
    except Exception:
        log.exception("subscriber snapshot failed")


def _warn_linkedin_expiry():
    try:
        from .db import get_db
        from .services import alerts, linkedin_auth
        db = get_db()
        conn = linkedin_auth.connection(db)
        if conn and linkedin_auth.days_left(conn) < 7:
            alerts.notify(db, "linkedin_expiry", f"LinkedIn access expires on {conn['expires_at'][:10]}. Open Settings and connect again.")
    except Exception:
        log.exception("linkedin expiry check failed")


def _daily_plan():
    try:
        from .db import get_db
        from .services import slots
        db = get_db()
        slots.ensure_slots(db)
        slots.write_due(db)
    except Exception:
        log.exception("daily planning failed")


def _poll_reactions():
    try:
        from .db import get_db
        from .services import reactions
        reactions.poll(get_db())
    except Exception as e:  # no network, or another poll running: the next run picks it up
        log.warning("reaction poll failed: %s", e)


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    sched = BackgroundScheduler(timezone="UTC")
    if s.enable_worker:
        sched.add_job(_safe_tick, "interval", seconds=s.tick_seconds, max_instances=1, coalesce=True, id="tick")
        sched.add_job(_snapshot_subscribers, "cron", hour=0, minute=30, id="subs")
        sched.add_job(_poll_reactions, "interval", minutes=5, max_instances=1, coalesce=True, id="reactions")
        sched.add_job(_warn_linkedin_expiry, "cron", hour=3, minute=30, id="linkedin_expiry")
        sched.add_job(_daily_plan, "cron", hour=0, minute=45, id="plan")  # 06:15 IST
    sched.start()
    yield
    sched.shutdown(wait=False)


app = FastAPI(title="Millet Mama Autopilot", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=[get_settings().frontend_origin], allow_methods=["*"], allow_headers=["*"])

app.include_router(public.router)
for r in (topics, generate, plan, posts, images, analytics, settings, testing):
    app.include_router(r.router, prefix="/api", dependencies=[Depends(require_api_key)])
