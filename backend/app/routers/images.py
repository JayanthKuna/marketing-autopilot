"""Pictures on a draft: upload (also used by the editor), AI photo, infographic, remove."""
import base64
import binascii

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..db import get_db
from ..services import guardrails, images, infographic
from .posts import _get, _upd

router = APIRouter()
MAX_BYTES = 3 * 1024 * 1024


class UploadIn(BaseModel):
    data: str                 # base64 JPEG or PNG, resized by the browser
    consent: bool = False
    caption: str = ""         # text the editor drew onto the picture


class MakeIn(BaseModel):
    kind: str                 # photo | infographic
    prompt: str | None = None


def _editable(db, pid: str) -> dict:
    post = _get(db, pid)
    if post["status"] in ("publishing", "published"):
        raise HTTPException(409, f"Cannot change the picture of a {post['status']} post")
    return post


def _save(db, post: dict, **fields) -> dict:
    fields["auto_approved"] = False
    if post["status"] in ("approved", "scheduled"):
        fields["status"] = "draft"  # a new picture needs approval again
    return _upd(db, post["id"], **fields)


@router.post("/posts/{pid}/image")
def upload(pid: str, body: UploadIn):
    db = get_db()
    post = _editable(db, pid)
    if not body.consent:
        raise HTTPException(400, "Confirm you have the right to use this picture")
    banned = guardrails.layer1({"channel": "telegram", "body": body.caption})["hard"] if body.caption.strip() else []
    if banned:
        raise HTTPException(400, "The text on the picture breaks a brand rule: " + ", ".join(h["match"] for h in banned))
    try:
        raw = base64.b64decode(body.data.split(",", 1)[-1], validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "Unreadable picture") from None
    if not raw.startswith((b"\x89PNG", b"\xff\xd8\xff")):
        raise HTTPException(400, "Only JPEG or PNG pictures")
    if len(raw) > MAX_BYTES:
        raise HTTPException(400, "Picture is over 3 MB")
    try:
        url = images.store(raw)
    except images.ImageError as e:
        raise HTTPException(502, str(e)) from None
    return _save(db, post, image_url=url, image_mode="upload")


@router.post("/posts/{pid}/image/make")
def make(pid: str, body: MakeIn):
    db = get_db()
    post = _editable(db, pid)
    try:
        if body.kind == "infographic":
            return _save(db, post, image_url=images.store(infographic.make(post)), image_mode="infographic")
        if body.kind == "photo":
            prompt = (body.prompt or post.get("image_prompt") or "").strip()
            if not prompt:
                raise HTTPException(400, "Describe the picture you want")
            if guardrails.banned_in(prompt):
                raise HTTPException(400, "Remove wording the brand never uses from the description")
            return _save(db, post, image_url=images.generate_and_store(prompt), image_mode="generate", image_prompt=prompt)
    except (images.ImageError, infographic.InfographicError) as e:
        raise HTTPException(502, f"No picture was made: {e}") from None
    raise HTTPException(400, "Unknown picture type")


@router.delete("/posts/{pid}/image")
def remove(pid: str):
    db = get_db()
    return _save(db, _editable(db, pid), image_url=None, image_mode="none")
