"""Telegram channel adapter: sends posts and reads the member count through the Bot API."""
from __future__ import annotations

import html

import httpx

from ...channels import CHANNELS
from ...config import get_settings
from .base import PublishResult, Publisher, UnknownOutcomeError, classify_http, has_image, network_error

API = "https://api.telegram.org"


def _text(post: dict) -> str:
    """HTML-escaped body plus hashtags. Link tracking is already inside body."""
    body = html.escape(post["body"])
    tags = " ".join(post.get("hashtags") or [])
    return f"{body}\n\n{html.escape(tags)}".strip()


def send_message(chat_id: str, text: str, parse_html: bool = True) -> dict:
    payload = {"chat_id": chat_id, "text": text, "disable_web_page_preview": False}
    if parse_html:
        payload["parse_mode"] = "HTML"
    return _call("sendMessage", payload)


def _call(method: str, payload: dict, timeout: float = 20) -> dict:
    s = get_settings()
    try:
        r = httpx.post(f"{API}/bot{s.telegram_bot_token}/{method}", json=payload, timeout=timeout)
    except httpx.HTTPError as e:
        raise network_error(e) from None  # from None: the URL holds the bot token
    try:
        data = r.json()
    except ValueError:
        data = {"description": r.text[:200]}
    if r.status_code != 200 or not data.get("ok"):
        retry_after = (data.get("parameters") or {}).get("retry_after")
        raise classify_http(r.status_code, f"Telegram {method}: {data.get('description', r.status_code)}", retry_after)
    return data["result"]


class TelegramPublisher(Publisher):
    def publish(self, post: dict) -> PublishResult:
        s = get_settings()
        text = _text(post)
        cap = CHANNELS["telegram"]["caption_max"]
        if has_image(post):
            if len(text) <= cap:
                res = _call("sendPhoto", {"chat_id": s.telegram_channel_id, "photo": post["image_url"],
                                          "caption": text, "parse_mode": "HTML"})
            else:  # caption too long: photo first, text second
                _call("sendPhoto", {"chat_id": s.telegram_channel_id, "photo": post["image_url"]})
                try:
                    res = _call("sendMessage", {"chat_id": s.telegram_channel_id, "text": text, "parse_mode": "HTML"})
                except Exception as e:  # photo is already live: a retry would post it twice
                    raise UnknownOutcomeError(f"photo posted but text failed: {e}") from None
        else:
            res = _call("sendMessage", {"chat_id": s.telegram_channel_id, "text": text, "parse_mode": "HTML"})
        return PublishResult(external_id=str(res.get("message_id")), http_status=200, response={"message_id": res.get("message_id")})


def member_count() -> int:
    s = get_settings()
    return int(_call("getChatMemberCount", {"chat_id": s.telegram_channel_id}, timeout=20))
