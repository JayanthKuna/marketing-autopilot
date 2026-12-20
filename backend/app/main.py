import logging
from contextlib import asynccontextmanager

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .deps import require_api_key
from .routers import analytics, generate, plan, posts, public, settings, topics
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    s = get_settings()
    sched = BackgroundScheduler(timezone="UTC")
    if s.enable_worker:
        sched.add_job(_safe_tick, "interval", seconds=s.tick_seconds, max_instances=1, coalesce=True, id="tick")
        sched.add_job(_snapshot_subscribers, "cron", hour=0, minute=30, id="subs")
    sched.start()
    yield
    sched.shutdown(wait=False)


app = FastAPI(title="Millet Mama Autopilot", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=[get_settings().frontend_origin], allow_methods=["*"], allow_headers=["*"])

app.include_router(public.router)
for r in (topics, generate, plan, posts, analytics, settings):
    app.include_router(r.router, prefix="/api", dependencies=[Depends(require_api_key)])
