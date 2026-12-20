import base64

import pytest
from fastapi import HTTPException

from app.routers import images as router
from app.routers import posts
from app.services import infographic
from tests.fakedb import FakeDB

JPEG = base64.b64encode(b"\xff\xd8\xff" + b"0" * 20).decode()


@pytest.fixture
def db(monkeypatch):
    db = FakeDB()
    monkeypatch.setattr(router, "get_db", lambda: db)
    monkeypatch.setattr(router.images, "store", lambda data: "https://example.test/p.jpg")
    return db


def test_upload_attaches_the_picture_and_needs_approval_again(db):
    p = db.add_post(status="scheduled")
    out = router.upload(p["id"], router.UploadIn(data="data:image/jpeg;base64," + JPEG, consent=True))
    assert out["image_mode"] == "upload" and out["status"] == "draft"


@pytest.mark.parametrize("body", [
    {"data": JPEG, "consent": False},
    {"data": base64.b64encode(b"<svg/>").decode(), "consent": True},
    {"data": "not base64!", "consent": True},
    {"data": JPEG, "consent": True, "caption": "Good for your heart"},
])
def test_bad_uploads_are_refused(db, body):
    p = db.add_post(status="draft")
    with pytest.raises(HTTPException) as e:
        router.upload(p["id"], router.UploadIn(**body))
    assert e.value.status_code == 400 and not p.get("image_url")


def test_published_posts_cannot_change_picture(db):
    p = db.add_post(status="published")
    with pytest.raises(HTTPException):
        router.remove(p["id"])


def test_infographic_is_drawn_and_long_text_still_fits():
    png = infographic.render({"title": "Three easy ways to start your morning with millets",
                              "points": ["Stir the breakfast mix into curd and top with chopped fruit " * 2] * 5})
    assert png.startswith(b"\x89PNG")


def test_infographic_wording_is_checked(monkeypatch):
    monkeypatch.setattr(infographic.guardrails, "layer2", lambda p: {"pass": True, "issues": [], "ran": True})
    with pytest.raises(infographic.InfographicError):
        infographic.check_text({"title": "Good for your heart", "points": ["Crunchy", "Tasty"]})
