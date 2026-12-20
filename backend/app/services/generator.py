"""Gemini content generator: one structured call per channel, then guardrails, risk level, tracked link, optional image."""
from __future__ import annotations

from datetime import date, datetime

from ..channels import CHANNELS
from ..config import get_settings
from . import brand_context, campaigns, guardrails, images, links, llm
from .publishers.base import has_image

LOW_RISK_PILLARS = {"Millet 101", "Snack moments", "Behind the scenes"}

SCHEMA = {
    "type": "object",
    "properties": {
        "subject": {"type": "string"},
        "body": {"type": "string"},
        "hashtags": {"type": "array", "items": {"type": "string"}},
        "image_prompt": {"type": "string"},
    },
    "required": ["subject", "body", "hashtags", "image_prompt"],
}

PROMPT = """You write marketing content for Millet Mama, a small Pune startup selling millet snacks.

BRAND VOICE (follow exactly):
{voice}

COMPANY CONTEXT:
{company}

PRODUCT FACTS (the ONLY facts you may state about products; do not invent prices, offers, stats, ingredients or claims):
{products}

TASK: Write one {channel_label} post.
It will be published on {publish_date}. Do not mention a season, festival or event that does not fit that date.
Content pillar: {pillar} ({pillar_desc})
Topic: {topic}
Channel rules: {channel_brief}
{extra}

HARD RULES:
- No health or medical claims of any kind, no weight-loss promises, never "sugar-free", no claims about effects on body or mind (focus, energy, fullness, feeling light or heavy), even in tips, no remarks about other snacks, no "guilt-free/superfood/miracle/detox/clean eating".
- No customer names, quotes or reviews. No competitor mentions. No invented numbers, statistics or offer terms.
- Max {max_emoji} emojis, no ALL CAPS words, simple English, short sentences, one idea.
- If the post needs a personal fact only the founder knows (a number, date, name, story detail), write [FOUNDER TO CONFIRM: what is needed] instead of inventing it.
- Where a link belongs (soft call to action), write the literal token {{LINK}} exactly once.
- hashtags: {hashtag_rule}. Return them with the # sign. Do not put hashtags inside body.
- subject: {subject_rule}
- image_prompt: a short brief for a designer or image model describing one appealing, text-free food photo scene for this post (millet snacks, warm natural light). No people's faces, no logos, no text in the image.
Return JSON with keys subject, body, hashtags, image_prompt."""


def _extra(pillar: str, channel: str) -> str:
    bits = []
    if pillar == "Founder journey":
        bits.append("Founder's voice, first person (Priya). A lesson or a story, no hard selling.")
    if pillar == "Offers and launches":
        bits.append("Use only product facts given. Do not invent discounts, shipping terms or deadlines.")
    if channel == "linkedin":
        bits.append("Founder's voice, first person (Priya). A lesson or a story from building the company, no hard selling, no Hinglish. "
                    "120 to 250 words in short paragraphs separated by blank lines.")
    if channel == "email":
        bits.append("Structure: one main story, then a 'Product pick' paragraph, then a 'Try this' recipe or tip. Separate sections with blank lines.")
    return "\n".join(bits)


def _products_text(topic_text: str, on: date) -> str:
    return "\n".join(brand_context.product_line(p, on) for p in brand_context.relevant_products(topic_text))


def generate_post(topic: dict, channel: str, image_mode: str = "none", feedback: str | None = None,
                  publish_at: datetime | str | None = None) -> dict:
    ch = CHANNELS[channel]
    pillar = topic["pillar"]
    desc = next((p["description"] for p in brand_context.pillars() if p["pillar"] == pillar), "")
    on = campaigns.ist_date(publish_at)
    prompt = PROMPT.format(
        publish_date=f"{on:%A, %d %B %Y}",
        voice=brand_context.brand_voice(), company=brand_context.company_profile(),
        products=_products_text(topic["topic"], on), channel_label=ch["label"], pillar=pillar, pillar_desc=desc,
        topic=topic["topic"], channel_brief=ch["brief"], extra=_extra(pillar, channel) + (f"\nREVISION NOTE: {feedback}" if feedback else ""),
        max_emoji=2, hashtag_rule=f"at most {ch['max_hashtags']}" if ch["max_hashtags"] else "none (empty list)",
        subject_rule="under 50 characters" if ch["has_subject"] else "empty string",
    )
    data = llm.generate_json(prompt, SCHEMA)
    return _build(data, topic, channel, image_mode, prompt, revise=True)


def _build(data: dict, topic: dict, channel: str, image_mode: str, prompt: str, revise: bool) -> dict:
    ch, pillar = CHANNELS[channel], topic["pillar"]
    code = links.new_code()
    url = links.tracked_url(code)
    body = (data["body"] or "").replace("{{LINK}}", url).replace("{LINK}", url)
    tags = [t if t.startswith("#") else f"#{t}" for t in (data.get("hashtags") or [])][: ch["max_hashtags"]]
    post = {
        "topic_id": topic.get("id"), "pillar": pillar, "channel": channel, "status": "draft",
        "subject": (data.get("subject") or "").strip() if ch["has_subject"] else None,
        "body": body.strip(), "hashtags": tags, "image_mode": image_mode,
        "image_prompt": data.get("image_prompt"), "link_code": code,
    }
    post["guardrail_report"] = guardrails.check(post)
    # One automatic rewrite when blocked. Placeholders are left for the founder to fill in.
    fixable = [h for h in post["guardrail_report"]["hard"] if h["rule"] != "placeholder"]
    if revise and fixable:
        notes = "; ".join(f"{h['match']}: {h['message']}" for h in fixable)
        data = llm.generate_json(f"{prompt}\n\nYour previous draft was rejected. Rewrite it without these problems: {notes}", SCHEMA)
        return _build(data, topic, channel, image_mode, prompt, revise=False)
    post["risk_level"] = risk_level(post)
    if image_mode == "generate" and post["image_prompt"]:
        try:
            post["image_url"] = images.generate_and_store(post["image_prompt"])
        except images.ImageError as e:  # fall back to a designer brief and say why
            post["image_mode"] = "prompt_only"
            post["image_note"] = f"No picture was made ({e}). The brief is saved for your designer."
    return post


def risk_level(post: dict) -> str:
    text = f"{post.get('subject') or ''} {post.get('body') or ''}"
    if post.get("pillar") not in LOW_RISK_PILLARS:
        return "high"
    if guardrails.has_offer_language(text) or "[FOUNDER TO CONFIRM" in text.upper():
        return "high"
    return "low"


def can_auto_approve(post: dict, settings: dict) -> bool:
    flag = settings.get(f"auto_approve_{post['channel']}")
    rep = post.get("guardrail_report") or {}
    # A person should always see an AI picture before it goes out.
    return bool(flag and post.get("image_mode") != "generate" and not has_image(post) and post["risk_level"] == "low" and rep.get("ok") and not rep.get("soft")
                and (rep.get("judge") or {}).get("ran"))
