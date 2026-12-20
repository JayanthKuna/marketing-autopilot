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
    from ..channels import CHANNELS
    from ..services import brand_context, planner
    listed = planner.pillar_channels()
    # "channels": the recommended ones we can actually publish to
    return [{**p, "channels": [c for c in CHANNELS if c in listed[p["pillar"]]]} for p in brand_context.pillars()]
