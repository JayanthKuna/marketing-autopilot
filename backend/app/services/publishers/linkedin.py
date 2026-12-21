"""LinkedIn personal profile via the self-serve 'Share on LinkedIn' product (ugcPosts + asset upload)."""
from __future__ import annotations

from datetime import datetime, timezone

import httpx

from .. import linkedin_auth
from .base import (PermanentPublishError, PublishResult, Publisher, TransientPublishError, UnknownOutcomeError,
                   classify_http, has_image, network_error)

API = "https://api.linkedin.com/v2"
UPLOAD_KEY = "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"


def _message(r: httpx.Response) -> str:
    try:
        return str(r.json().get("message") or r.status_code)[:300]
    except ValueError:
        return r.text[:200] or str(r.status_code)


def _prepare(method: str, url: str, **kw) -> httpx.Response:
    """A step before the post exists: nothing is public yet, so any network failure is safe to retry."""
    try:
        r = httpx.request(method, url, timeout=60, **kw)
    except httpx.HTTPError as e:
        raise TransientPublishError(f"LinkedIn image step failed to connect: {type(e).__name__}") from None
    if r.status_code >= 300:
        raise classify_http(r.status_code, f"LinkedIn image step: {_message(r)}")
    return r


def _upload_image(image_url: str, owner: str, headers: dict) -> str:
    picture = _prepare("GET", image_url)
    reg = _prepare("POST", f"{API}/assets?action=registerUpload", headers=headers, json={"registerUploadRequest": {
        "recipes": ["urn:li:digitalmediaRecipe:feedshare-image"], "owner": owner,
        "serviceRelationships": [{"relationshipType": "OWNER", "identifier": "urn:li:userGeneratedContent"}]}}).json()["value"]
    _prepare("PUT", reg["uploadMechanism"][UPLOAD_KEY]["uploadUrl"], content=picture.content,
             headers={"Authorization": headers["Authorization"]})
    return reg["asset"]


# Added at send time, after the draft passed the brand checks, so viewers can see these are test posts.
# Appended here, at publish time, after the guardrails have already checked the body. Keeping it out of the
# stored text means the brand-voice check never sees (or rewrites) the disclaimer.
DEMO_FOOTER = "\n\n— Automated demo post via Marketing Autopilot (software engineering project)"


class LinkedInPublisher(Publisher):
    def __init__(self, db):
        self.db = db

    def publish(self, post: dict) -> PublishResult:
        conn = linkedin_auth.connection(self.db)
        if not conn:
            raise PermanentPublishError("LinkedIn is not connected. Open Settings and press Connect LinkedIn.")
        if datetime.fromisoformat(conn["expires_at"]) <= datetime.now(timezone.utc):
            raise PermanentPublishError("LinkedIn access has expired. Open Settings and connect again.", 401)
        headers = {"Authorization": f"Bearer {conn['access_token']}", "X-Restli-Protocol-Version": "2.0.0"}
        text = f"{post['body']}\n\n{' '.join(post.get('hashtags') or [])}".strip() + DEMO_FOOTER
        share: dict = {"shareCommentary": {"text": text}, "shareMediaCategory": "NONE"}
        if has_image(post):
            asset = _upload_image(post["image_url"], conn["account_urn"], headers)
            share.update(shareMediaCategory="IMAGE", media=[{"status": "READY", "media": asset}])
        payload = {"author": conn["account_urn"], "lifecycleState": "PUBLISHED",
                   "specificContent": {"com.linkedin.ugc.ShareContent": share},
                   "visibility": {"com.linkedin.ugc.MemberNetworkVisibility": linkedin_auth.visibility(self.db)}}
        try:
            r = httpx.post(f"{API}/ugcPosts", json=payload, headers=headers, timeout=30)
        except httpx.HTTPError as e:
            raise network_error(e) from None
        if r.status_code >= 300:
            message = _message(r)
            if "duplicate" in message.lower():
                raise UnknownOutcomeError("LinkedIn says this text is already posted; check your profile before retrying")
            raise classify_http(r.status_code, f"LinkedIn: {message}")
        post_id = r.headers.get("x-restli-id")
        return PublishResult(external_id=post_id, http_status=r.status_code, response={"id": post_id})
