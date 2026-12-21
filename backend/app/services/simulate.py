"""One-shot failure switch so reviewers can watch retry and alerts without breaking a real token.
Kept as a row in `connections` to avoid another database script."""
from __future__ import annotations

from .publishers.base import PermanentPublishError, TransientPublishError

KEY = "simulate_failure"
MODES = {
    "transient": lambda: TransientPublishError("Simulated: the platform returned a server error", 503),
    "permanent": lambda: PermanentPublishError("Simulated: access token revoked", 401),
}


def current(db) -> str | None:
    rows = db.table("connections").select("*").eq("provider", KEY).execute().data
    return rows[0]["access_token"] if rows else None


def set_mode(db, mode: str | None) -> None:
    db.table("connections").delete().eq("provider", KEY).execute()
    if mode:
        db.table("connections").insert({"provider": KEY, "access_token": mode}).execute()


def take(db):
    """The error to raise for the next send, if armed. Disarms itself; never blocks a normal publish."""
    try:
        mode = current(db)
        if mode not in MODES:
            return None
        set_mode(db, None)
        return MODES[mode]()
    except Exception:
        return None
