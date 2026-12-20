from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..config import get_settings
from ..db import get_db
from ..services import alerts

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
                       "gemini": bool(cfg.gemini_api_key),
                       "images": bool(cfg.cloudflare_account_id and cfg.cloudflare_api_token)}
    return s


@router.patch("/settings")
def patch(body: SettingsIn):
    f = {k: v for k, v in body.model_dump().items() if v is not None}
    if f:
        get_db().table("settings").update(f).eq("id", 1).execute()
    return get_()


class SubIn(BaseModel):
    email: str
    name: str | None = None


@router.get("/subscribers")
def subs():
    return get_db().table("subscribers").select("id,email,name,active").order("created_at").execute().data


@router.post("/subscribers")
def add_sub(body: SubIn):
    if "@" not in body.email:
        raise HTTPException(400, "Invalid email")
    return get_db().table("subscribers").upsert({"email": body.email.lower().strip(), "name": body.name, "active": True}, on_conflict="email").execute().data[0]


@router.delete("/subscribers/{sid}")
def del_sub(sid: str):
    get_db().table("subscribers").delete().eq("id", sid).execute()
    return {"ok": True}


@router.post("/alerts/test")
def test_alert():
    ok = alerts.notify(get_db(), "test", "This is a test alert from Millet Mama Autopilot.")
    return {"delivered": ok}
