"""LinkedIn sign-in (OAuth authorisation code flow) and the stored token. The token never leaves the backend."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx

from ..config import get_settings

AUTHORIZE = "https://www.linkedin.com/oauth/v2/authorization"
TOKEN = "https://www.linkedin.com/oauth/v2/accessToken"
USERINFO = "https://api.linkedin.com/v2/userinfo"
SCOPES = "openid profile w_member_social"
STATE_TTL = 600


class LinkedInAuthError(Exception):
    """Message is shown in the browser, so no secrets in it."""


def configured() -> bool:
    s = get_settings()
    return bool(s.linkedin_client_id and s.linkedin_client_secret)


def redirect_uri() -> str:
    return f"{get_settings().public_backend_url.rstrip('/')}/oauth/linkedin/callback"


def _sign(payload: str) -> str:
    return hmac.new(get_settings().app_api_key.encode(), f"linkedin:{payload}".encode(), hashlib.sha256).hexdigest()


def make_state(now: float | None = None) -> str:
    payload = f"{int(now or time.time()) + STATE_TTL}.{secrets.token_hex(8)}"
    return f"{payload}.{_sign(payload)}"


def valid_state(state: str) -> bool:
    """Only our own signed, unexpired state is accepted, so a stranger cannot attach their account."""
    payload, _, signature = state.rpartition(".")
    expires = payload.partition(".")[0]
    if not get_settings().app_api_key or not expires.isdigit():
        return False
    return hmac.compare_digest(signature.encode(), _sign(payload).encode()) and int(expires) > time.time()


def auth_url() -> str:
    q = {"response_type": "code", "client_id": get_settings().linkedin_client_id, "redirect_uri": redirect_uri(),
         "state": make_state(), "scope": SCOPES}
    return f"{AUTHORIZE}?{urlencode(q)}"


def connect(db, code: str) -> str:
    """Swap the code for a token, look up who it belongs to, store it. Returns the account name."""
    s = get_settings()
    try:
        r = httpx.post(TOKEN, data={"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri(),
                                    "client_id": s.linkedin_client_id, "client_secret": s.linkedin_client_secret}, timeout=30)
        if r.status_code != 200:
            raise LinkedInAuthError(f"LinkedIn refused the sign-in ({r.status_code}). Check the client secret and redirect URL.")
        token = r.json()
        me = httpx.get(USERINFO, headers={"Authorization": f"Bearer {token['access_token']}"}, timeout=30)
        if me.status_code != 200:
            raise LinkedInAuthError("Signed in, but could not read the profile. Is 'Sign In with LinkedIn using OpenID Connect' added?")
        who = me.json()
    except httpx.HTTPError:
        raise LinkedInAuthError("Could not reach LinkedIn. Try again.") from None
    now = datetime.now(timezone.utc)
    db.table("connections").upsert({
        "provider": "linkedin", "access_token": token["access_token"],
        "expires_at": (now + timedelta(seconds=int(token.get("expires_in", 0)))).isoformat(),
        "account_urn": f"urn:li:person:{who['sub']}", "account_name": who.get("name"), "updated_at": now.isoformat(),
    }, on_conflict="provider").execute()
    return who.get("name") or "your profile"


def connection(db) -> dict | None:
    rows = db.table("connections").select("*").eq("provider", "linkedin").execute().data
    return rows[0] if rows else None


def disconnect(db) -> None:
    db.table("connections").delete().eq("provider", "linkedin").execute()


def days_left(conn: dict) -> int:
    return (datetime.fromisoformat(conn["expires_at"]) - datetime.now(timezone.utc)).days
