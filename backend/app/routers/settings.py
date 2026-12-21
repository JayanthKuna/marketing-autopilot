import re

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..config import get_settings
from ..db import get_db
from ..services import alerts, linkedin_auth

router = APIRouter()


class SettingsIn(BaseModel):
    auto_approve_telegram: bool | None = None
    auto_approve_email: bool | None = None
    missed_window_hours: int | None = None
    telegram_max_per_week: int | None = None
    email_min_days_between: int | None = None


@router.get("/settings")
def get_():
    s = get_db().table("settings").select("*").eq("id", 1).execute().data[0]
    cfg = get_settings()
    s["configured"] = {"telegram": bool(cfg.telegram_bot_token and cfg.telegram_channel_id), "email": bool(cfg.brevo_api_key and cfg.brevo_sender_email),
                       "linkedin": linkedin_auth.configured(), "gemini": bool(cfg.gemini_api_key),
                       "images": bool(cfg.cloudflare_account_id and cfg.cloudflare_api_token)}
    return s


@router.patch("/settings")
def patch(body: SettingsIn):
    f = {k: v for k, v in body.model_dump().items() if v is not None}
    if f:
        get_db().table("settings").update(f).eq("id", 1).execute()
    return get_()


@router.get("/linkedin")
def linkedin_status():
    base = {"configured": linkedin_auth.configured(), "redirect_uri": linkedin_auth.redirect_uri(),
            "visibility": linkedin_auth.visibility(get_db()), "connected": False}
    try:
        conn = linkedin_auth.connection(get_db())
    except Exception:  # table missing: 002_mvp2.sql not run yet
        return base
    if conn:
        base.update(connected=True, name=conn["account_name"], expires_at=conn["expires_at"], days_left=linkedin_auth.days_left(conn))
    return base


@router.get("/linkedin/auth-url")
def linkedin_auth_url():
    if not linkedin_auth.configured():
        raise HTTPException(400, "Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET on the server first")
    return {"url": linkedin_auth.auth_url()}


class VisibilityIn(BaseModel):
    visibility: str


@router.put("/linkedin/visibility")
def linkedin_visibility(body: VisibilityIn):
    v = body.visibility.upper()
    if v not in linkedin_auth.VISIBILITIES:
        raise HTTPException(400, "Choose CONNECTIONS or PUBLIC")
    linkedin_auth.set_visibility(get_db(), v)
    return {"visibility": v}


@router.delete("/linkedin")
def linkedin_disconnect():
    linkedin_auth.disconnect(get_db())
    return {"ok": True}


class SubIn(BaseModel):
    email: str
    name: str | None = None


MAX_SUBSCRIBERS = 10   # test list
EMAIL = re.compile(r"[^@\s,;]+@[^@\s,;]+\.[^@\s,;]{2,}")


def _mask(email: str) -> str:
    """Everyone shares one login, so full addresses are never sent back to the screen."""
    name, _, domain = email.partition("@")
    return f"{name[:2]}{'*' * max(len(name) - 2, 3)}@{domain}"


@router.get("/subscribers")
def subs():
    rows = get_db().table("subscribers").select("id,email,active").order("created_at").execute().data
    return {"max": MAX_SUBSCRIBERS, "items": [{"id": r["id"], "email": _mask(r["email"]), "active": r["active"]} for r in rows]}


@router.post("/subscribers")
def add_sub(body: SubIn):
    email = body.email.lower().strip()
    if not EMAIL.fullmatch(email):
        raise HTTPException(400, "Enter one valid email address")
    db = get_db()
    active = [r["email"] for r in db.table("subscribers").select("email").eq("active", True).execute().data]
    if email not in active and len(active) >= MAX_SUBSCRIBERS:
        raise HTTPException(409, f"The test list is full ({MAX_SUBSCRIBERS} addresses). Remove one first.")
    db.table("subscribers").upsert({"email": email, "name": body.name, "active": True}, on_conflict="email").execute()
    return {"ok": True}


@router.delete("/subscribers/{sid}")
def del_sub(sid: str):
    get_db().table("subscribers").delete().eq("id", sid).execute()
    return {"ok": True}


@router.post("/alerts/test")
def test_alert():
    ok = alerts.notify(get_db(), "test", "This is a test alert from Millet Mama Autopilot.")
    return {"delivered": ok}
