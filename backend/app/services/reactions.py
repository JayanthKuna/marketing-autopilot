"""Telegram reaction counts. The bot (a channel admin) receives them as updates, read by polling.
The position in the update queue is kept in `connections` to avoid another database script."""
from __future__ import annotations

from ..config import get_settings
from . import members, metrics
from .publishers import telegram

KEY = "telegram_offset"


def _is_our_channel(chat: dict) -> bool:
    wanted = get_settings().telegram_channel_id
    return wanted in (str(chat.get("id")), f"@{chat.get('username')}")


def apply(db, update: dict) -> bool:
    """Store a message_reaction_count update against the matching Telegram post. Returns True if a post changed."""
    event = update.get("message_reaction_count")
    if not event or not _is_our_channel(event.get("chat", {})):
        return False
    post = db.table("posts").select("id").eq("channel", "telegram").eq("external_id", str(event["message_id"])).execute().data
    if not post:
        return False
    counts = {r["type"].get("emoji", "custom"): r["total_count"] for r in event.get("reactions", [])}
    metrics.set_total(db, post[0]["id"], "reactions", sum(counts.values()), counts)
    return True


def poll(db) -> int:
    """Fetch new updates once. Returns how many posts changed."""
    row = db.table("connections").select("access_token").eq("provider", KEY).execute().data
    # chat_member is added to the existing type: a join or leave refreshes the real count (my_chat_member is not requested).
    params = {"allowed_updates": ["message_reaction_count", "chat_member"], "timeout": 0}
    if row:
        params["offset"] = int(row[0]["access_token"])
    updates = telegram._call("getUpdates", params)
    changed = sum(apply(db, u) for u in updates)
    if any(_is_our_channel(u["chat_member"].get("chat", {})) for u in updates if "chat_member" in u):
        members.maybe_sync(db, members.COOLDOWN_S)
    if updates:
        db.table("connections").upsert({"provider": KEY, "access_token": str(updates[-1]["update_id"] + 1)}, on_conflict="provider").execute()
    return changed
