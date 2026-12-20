from fastapi import APIRouter
from pydantic import BaseModel

from ..db import get_db

router = APIRouter()


class TopicIn(BaseModel):
    pillar: str
    topic: str


@router.get("/topics")
def list_topics():
    return get_db().table("topics").select("*").order("code").execute().data


@router.post("/topics")
def add_topic(body: TopicIn):
    return get_db().table("topics").insert({"pillar": body.pillar, "topic": body.topic.strip()}).execute().data[0]


@router.get("/pillars")
def pillars():
    from ..services import brand_context
    return brand_context.pillars()
