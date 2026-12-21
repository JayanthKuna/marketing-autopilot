"""Email via Brevo's transactional API."""
from __future__ import annotations

import hashlib
import html
import re
import uuid

import httpx

from ...config import get_settings
from .base import PermanentPublishError, PublishResult, Publisher, UnknownOutcomeError, classify_http, has_image, network_error

API = "https://api.brevo.com/v3/smtp/email"
CHUNK = 1000  # Brevo's max messageVersions per call
DUPLICATE_CODES = {"duplicate_parameter", "duplicate_request"}


def render_html(post: dict, unsubscribe_url: str) -> str:
    paras = [p.strip() for p in post["body"].split("\n\n") if p.strip()]
    inner = "".join(f"<p style='margin:0 0 14px'>{_linkify(html.escape(p)).replace(chr(10), '<br>')}</p>" for p in paras)
    img = f"<img src='{html.escape(post['image_url'])}' alt='' style='width:100%;border-radius:8px;margin-bottom:16px'>" \
        if has_image(post) else ""
    return (
        "<div style=\"font-family:Georgia,serif;max-width:560px;margin:auto;color:#2b2b2b;line-height:1.55\">"
        f"<div style='text-align:center;margin:0 0 18px'><img src='{html.escape(get_settings().public_backend_url.rstrip('/'))}/brand/logo.png' "
        "alt='Millet Mama' width='180' style='width:180px;max-width:60%;height:auto'></div>"
        f"<h2 style='color:#8a4b12'>{html.escape(post.get('subject') or '')}</h2>{img}{inner}"
        f"<hr style='border:none;border-top:1px solid #eee;margin:24px 0'>"
        f"<p style='font-size:12px;color:#888'>Millet Mama, Pune. <a href='{html.escape(unsubscribe_url)}'>Unsubscribe</a></p></div>"
    )


def _linkify(escaped: str) -> str:
    return re.sub(r"(https?://[^\s<]+)", r"<a href='\1'>\1</a>", escaped)


def _send(payload: dict) -> dict:
    s = get_settings()
    try:
        r = httpx.post(API, json=payload, headers={"api-key": s.brevo_api_key, "accept": "application/json"}, timeout=30)
    except httpx.HTTPError as e:
        raise network_error(e) from None
    if r.status_code >= 300:
        try:
            data = r.json()
        except ValueError:
            data = {"message": r.text[:200]}
        if data.get("code") in DUPLICATE_CODES and "idempotencyKey" in (payload.get("headers") or {}):
            raise UnknownOutcomeError("Brevo already received this send; check Brevo's transactional log before retrying")
        ra = r.headers.get("retry-after") or r.headers.get("x-sib-ratelimit-reset")
        raise classify_http(r.status_code, f"Brevo: {data.get('message')}", float(ra) if ra else None)
    return r.json() if r.content else {}


def _sender() -> dict:
    s = get_settings()
    return {"email": s.brevo_sender_email, "name": s.brevo_sender_name}


def send_one(to: str, subject: str, html_body: str, text_body: str) -> dict:
    return _send({"sender": _sender(), "to": [{"email": to}], "subject": subject,
                  "htmlContent": html_body, "textContent": text_body})


def idempotency_key(post: dict, chunk: int) -> str:
    """Same for every attempt at the same content, so a retry cannot send twice (Brevo keeps keys 30 min)."""
    content = hashlib.sha256(f"{post.get('subject')}|{post['body']}".encode()).hexdigest()
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"millet-mama:{post['id']}:{chunk}:{content}"))


class EmailPublisher(Publisher):
    """One personalised version per active subscriber (own unsubscribe link)."""

    def __init__(self, db):
        self.db = db

    def publish(self, post: dict) -> PublishResult:
        s = get_settings()
        subs = self.db.table("subscribers").select("email,unsubscribe_token").eq("active", True).order("email").execute().data
        if not subs:
            raise PermanentPublishError("No active subscribers to send to.")
        ids: list[str] = []
        for n, start in enumerate(range(0, len(subs), CHUNK)):
            versions = []
            for sub in subs[start:start + CHUNK]:
                unsub = f"{s.public_backend_url}/unsubscribe/{sub['unsubscribe_token']}"
                versions.append({"to": [{"email": sub["email"]}], "htmlContent": render_html(post, unsub),
                                 "textContent": f"{post['body']}\n\nUnsubscribe: {unsub}"})
            payload = {
                "sender": _sender(), "subject": post["subject"],
                "htmlContent": versions[0]["htmlContent"], "textContent": versions[0]["textContent"],
                "messageVersions": versions, "tags": [str(post["id"])],
                "headers": {"idempotencyKey": idempotency_key(post, n)},
            }
            try:
                res = _send(payload)
            except Exception as e:
                if n:  # earlier chunks already went out
                    raise UnknownOutcomeError(f"partly sent ({len(ids)} emails), then: {e}") from None
                raise
            ids += res.get("messageIds") or ([res["messageId"]] if res.get("messageId") else [])
        return PublishResult(external_id=",".join(ids)[:2000], http_status=201, response={"sent": len(ids)})
