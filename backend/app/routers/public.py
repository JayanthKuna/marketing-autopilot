"""Unauthenticated endpoints: link tracking, unsubscribe, Brevo webhooks, scheduler tick (secret-protected)."""
import hmac
import html
import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse

from ..config import get_settings
from ..db import get_db
from ..services import linkedin_auth, worker

router = APIRouter()


@router.get("/health")
def health():
    return {"ok": True}


@router.get("/brand/logo.png")
def brand_logo():
    """The Millet Mama logo, fetched by email clients from the email header."""
    return FileResponse(Path(__file__).resolve().parent.parent / "static" / "logo.png", media_type="image/png",
                        headers={"Cache-Control": "public, max-age=86400"})


@router.get("/r/{code}")
def redirect(code: str, request: Request):
    db = get_db()
    rows = db.table("posts").select("id,channel").eq("link_code", code).execute().data
    s = get_settings()
    if not rows:
        return RedirectResponse(s.shop_url)
    p = rows[0]
    ua = request.headers.get("user-agent", "")
    is_bot = any(b in ua.lower() for b in ("bot", "crawler", "preview", "telegram"))
    if not is_bot:
        db.table("metrics_events").insert({"post_id": p["id"], "type": "link_click", "meta": {"channel": p["channel"]}}).execute()
    sep = "&" if "?" in s.shop_url else "?"
    return RedirectResponse(f"{s.shop_url}{sep}utm_source={p['channel']}&utm_medium=autopilot&utm_campaign={code}")


@router.get("/unsubscribe/{token}", response_class=HTMLResponse)
def unsubscribe(token: str):
    get_db().table("subscribers").update({"active": False}).eq("unsubscribe_token", token).execute()
    return "<h3 style='font-family:sans-serif'>You're unsubscribed from Millet Mama. Sorry to see you go.</h3>"


@router.get("/oauth/linkedin/callback", response_class=HTMLResponse)
def linkedin_callback(code: str = "", state: str = "", error_description: str = ""):
    def page(message: str, status: int = 200):
        return HTMLResponse(f"<div style='font-family:sans-serif;margin:3em'><h3>{html.escape(message)}</h3>"
                            "<p>You can close this tab and return to the app.</p></div>", status_code=status)

    if not linkedin_auth.valid_state(state):
        return page("This sign-in link is not valid or has expired. Start again from Settings.", 400)
    if not code:
        return page(f"LinkedIn was not connected: {error_description or 'no permission given'}", 400)
    try:
        name = linkedin_auth.connect(get_db(), code)
    except linkedin_auth.LinkedInAuthError as e:
        return page(str(e), 400)
    return page(f"LinkedIn connected as {name}.")


@router.post("/internal/tick")
def tick(x_tick_secret: str = Header(default="")):
    secret = get_settings().internal_tick_secret
    if not secret or not hmac.compare_digest(x_tick_secret, secret):
        raise HTTPException(401, "Bad tick secret")
    return worker.tick()


EVENTS = {"delivered": "delivered", "unique_opened": "opened", "opened": "opened", "click": "clicked",
          "hard_bounce": "bounced", "soft_bounce": "bounced", "invalid_email": "bounced", "blocked": "bounced",
          "spam": "complained", "unsubscribed": "unsubscribed"}


@router.post("/webhooks/brevo")
async def brevo_webhook(request: Request, token: str = "", authorization: str = Header(default="")):
    """Brevo does not sign payloads, so a shared token is required (Bearer header or ?token=)."""
    expected = get_settings().brevo_webhook_token
    given = authorization.removeprefix("Bearer ").strip() or token
    if not expected or not hmac.compare_digest(given.encode(), expected.encode()):
        raise HTTPException(401, "Bad token")
    evt = await request.json()
    kind = EVENTS.get(evt.get("event", ""))
    if not kind:
        return {"ignored": True}
    db = get_db()
    message_id = evt.get("message-id")
    if kind == "unsubscribed" and evt.get("email"):
        db.table("subscribers").update({"active": False}).eq("email", evt["email"].lower()).execute()
    tags = evt.get("tags") or evt.get("tag") or []
    if isinstance(tags, str):
        try:
            tags = json.loads(tags)
        except ValueError:
            tags = [tags]
    post_id = None
    for tag in tags:
        if db.table("posts").select("id").eq("id", tag).execute().data if _is_uuid(tag) else False:
            post_id = tag
    if not post_id and message_id:
        r = db.table("posts").select("id").like("external_id", f"%{message_id}%").execute().data
        post_id = r[0]["id"] if r else None
    if post_id:
        meta = {"message_id": message_id, "email": evt.get("email")}
        seen = kind == "opened" and db.table("metrics_events").select("id").eq("post_id", post_id).eq("type", kind) \
            .contains("meta", meta).execute().data
        if not seen:
            db.table("metrics_events").insert({"post_id": post_id, "type": kind, "meta": meta}).execute()
    return {"ok": True}


def _is_uuid(value) -> bool:
    try:
        uuid.UUID(str(value))
        return True
    except ValueError:
        return False
