"""Founder failure notices. Tries Telegram DM and email; records each attempt in `alerts`."""
from __future__ import annotations

import logging

from ..config import get_settings
from .publishers import email as email_pub
from .publishers import telegram as tg

log = logging.getLogger("autopilot")


def notify(db, kind: str, message: str, post_id: str | None = None) -> bool:
    """Tell the founder about a problem. True if at least one of Telegram DM or email (ALERT_EMAIL) got through."""
    s = get_settings()
    any_ok = False
    if s.telegram_founder_chat_id and s.telegram_bot_token:
        ok = True
        try:
            tg.send_message(s.telegram_founder_chat_id, f"Millet Mama alert ({kind})\n{message}", parse_html=False)
        except Exception as e:  # alert path must never raise
            ok = False
        _record(db, post_id, kind, message, "telegram", ok)
        any_ok |= ok
    if s.alert_email and s.brevo_api_key:
        ok = True
        try:
            email_pub.send_one(s.alert_email, f"[Millet Mama] {kind}", f"<p>{message}</p>", message)
        except Exception:
            ok = False
        _record(db, post_id, kind, message, "email", ok)
        any_ok |= ok
    if not any_ok:  # still leave a trace the UI banner can show
        _record(db, post_id, kind, message, "none", False)
    return any_ok


def _record(db, post_id, kind, message, via, ok):
    try:
        db.table("alerts").insert({"post_id": post_id, "kind": kind, "message": message[:1000], "sent_via": via, "ok": ok}).execute()
    except Exception:
        log.warning("could not record alert %s", kind)
