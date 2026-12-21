"""Reviewer page: how to join the test channel, and the failure switch. Also campaign days for the calendar."""
import base64
import io
import logging
from datetime import date

import qrcode
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..config import get_settings
from ..db import get_db
from ..services import campaigns, linkedin_auth, simulate
from ..services.publishers import telegram

router = APIRouter()
log = logging.getLogger("autopilot")


def telegram_link() -> str | None:
    s = get_settings()
    if s.telegram_channel_invite_url:
        return s.telegram_channel_invite_url
    if s.telegram_channel_id.startswith("@"):
        return f"https://t.me/{s.telegram_channel_id[1:]}"
    try:  # private channel: the bot (an admin) can read its invite link
        chat = telegram._call("getChat", {"chat_id": s.telegram_channel_id})
    except Exception:
        log.warning("could not read the Telegram channel link")
        return None
    return f"https://t.me/{chat['username']}" if chat.get("username") else chat.get("invite_link")


def _qr(url: str) -> str:
    out = io.BytesIO()
    qrcode.make(url, box_size=6, border=2).save(out, "PNG")
    return "data:image/png;base64," + base64.b64encode(out.getvalue()).decode()


@router.get("/reviewer")
def reviewer():
    link = telegram_link()
    return {"telegram_url": link, "telegram_qr": _qr(link) if link else None,
            "linkedin_url": get_settings().linkedin_profile_url or None, "linkedin_visibility": linkedin_auth.visibility(get_db()), "simulate": simulate.current(get_db())}


class SimulateIn(BaseModel):
    mode: str | None = None


@router.post("/reviewer/simulate")
def set_simulation(body: SimulateIn):
    if body.mode and body.mode not in simulate.MODES:
        raise HTTPException(400, "Unknown failure type")
    simulate.set_mode(get_db(), body.mode)
    return {"simulate": body.mode}


@router.get("/campaigns")
def campaign_days():
    days = [{"date": c["date"], "channel": c["channel"], "label": "Campaign post"} for c in campaigns.dated_posts()]
    days += [{"date": x["date"], "channel": None, "label": f"{x['name']} launch"} for x in campaigns.launches()]
    return sorted(days, key=lambda d: date.fromisoformat(d["date"]))
