"""Gemini content generator: one structured call per channel, then guardrails, risk level, tracked link, optional image."""
from __future__ import annotations

from datetime import date, datetime

from ..channels import CHANNELS
from . import brand_context, campaigns, guardrails, images, infographic, links, llm, planner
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

# Email is written in three named parts so none can be skipped.
EMAIL_SCHEMA = {
    "type": "object",
    "properties": {**{k: v for k, v in SCHEMA["properties"].items() if k != "body"},
                   "story": {"type": "string"}, "product_pick": {"type": "string"}, "try_this": {"type": "string"}},
    "required": ["subject", "story", "product_pick", "try_this", "hashtags", "image_prompt"],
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
- No customer names, quotes or reviews, named or unnamed: never write what a customer said, felt or did. Speak to the reader as 'you' instead. No competitor mentions. No invented numbers, statistics or offer terms.
- Max {max_emoji} emojis, no ALL CAPS words, simple English, short sentences, one idea.
- If the post needs a personal fact only the founder knows (a number, date, name, story detail), write [FOUNDER TO CONFIRM: what is needed] instead of inventing it.
- Where a link belongs (soft call to action), write the literal token {{LINK}} exactly once.
- hashtags: {hashtag_rule}. Return them with the # sign. Do not put hashtags inside body.
- subject: {subject_rule}
- image_prompt: a short brief for a designer or image model describing one appealing, text-free food photo scene for this post (millet snacks, warm natural light). No people's faces, no logos, no text in the image.
Return JSON with keys {keys}."""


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
        recipes = "\n".join(f"- {r['name']}: {r['steps']}" for r in brand_context.recipes())
        bits.append("story = one main story; product_pick = two or three sentences on one product, ending with a soft call to action and {LINK}; try_this = one recipe or tip taken only from this list "
                    f"(do not add to it):\n{recipes}")
    return "\n".join(bits)


OFF_CHANNEL = ("This channel is not a usual one for this content pillar. Keep the pillar's own theme and tone. Ignore any 'offer-led' instruction: "
               "no sales push, price, offer or buy-now wording. A gentle link is enough.")


def _products_text(topic_text: str, on: date) -> str:
    return "\n".join(brand_context.product_line(p, on) for p in brand_context.relevant_products(topic_text))


def generate_post(topic: dict, channel: str, image_mode: str = "none", feedback: str | None = None,
                  publish_at: datetime | str | None = None, notes: str | None = None,
                  avoid: list[str] | None = None, image_kind: str = "photo") -> dict:
    """Write one draft for a topic and channel with Gemini. Returns a post row ready to insert (guardrails are run by the caller)."""
    ch = CHANNELS[channel]
    pillar = topic["pillar"]
    desc = next((p["description"] for p in brand_context.pillars() if p["pillar"] == pillar), "")
    on = campaigns.ist_date(publish_at)
    extra = _extra(pillar, channel)
    if planner.off_channel(pillar, channel):
        extra += f"\n{OFF_CHANNEL}"
    if notes:
        extra += f"\nFACTS FROM THE FOUNDER (true, you may use them, do not add to them): {notes}"
    if avoid:
        extra += "\nDo not open like these recent posts: " + " | ".join(avoid)
    if image_mode == "prompt_only" and image_kind == "infographic":
        extra += ("\nFor image_prompt, write a brief for a designer to make an INFOGRAPHIC instead of a photo: a short title, "
                  "3 to 5 key points (plain facts only, no health claims), and a layout and colour suggestion (deep green and gold, clean, lots of space).")
    if feedback:
        extra += f"\nREVISION NOTE: {feedback}"
    prompt = PROMPT.format(
        keys="subject, story, product_pick, try_this, hashtags, image_prompt" if channel == "email" else "subject, body, hashtags, image_prompt",
        publish_date=f"{on:%A, %d %B %Y}",
        voice=brand_context.brand_voice(), company=brand_context.company_profile(),
        products=_products_text(topic["topic"], on), channel_label=ch["label"], pillar=pillar, pillar_desc=desc,
        topic=topic["topic"], channel_brief=ch["brief"], extra=extra,
        max_emoji=2, hashtag_rule=f"at most {ch['max_hashtags']}" if ch["max_hashtags"] else "none (empty list)",
        subject_rule="under 50 characters" if ch["has_subject"] else "empty string",
    )
    return _build(_ask(prompt, channel), topic, channel, image_mode, prompt, revise=True)


def _ask(prompt: str, channel: str) -> dict:
    if channel != "email":
        return llm.generate_json(prompt, SCHEMA)
    data = llm.generate_json(prompt, EMAIL_SCHEMA)
    pick = data.get("product_pick") or ""
    if "LINK}" not in f"{data.get('story')}{pick}{data.get('try_this')}":
        pick = f"{pick.strip()}\nShop: {{LINK}}"  # without it, clicks cannot be tracked
    parts = [data.get("story"), "Product pick\n" + pick, "Try this\n" + (data.get("try_this") or "")]
    return {**data, "body": "\n\n".join(x.strip() for x in parts if x and x.strip())}


REWRITES = {
    "fix": "Fix every problem listed below. Change as little else as possible.",
    "shorter": "Make it noticeably shorter while keeping the main idea and staying within the channel rules.",
    "cheekier": "Make it warmer and a little cheekier, like a friend who knows food. Do not add facts.",
}


def rewrite(post: dict, action: str) -> dict:
    """New subject and body for an existing draft. The tracked link is always kept."""
    ch = CHANNELS[post["channel"]]
    url = links.tracked_url(post["link_code"])
    report = guardrails.check(post)
    problems = "; ".join(f"{f['match']} {f['message']}".strip() for f in report["hard"] + report["soft"])
    on = campaigns.ist_date(post.get("scheduled_at"))
    prompt = f"""You edit one Millet Mama {ch['label']} post. Publish date: {on:%d %B %Y}.

BRAND VOICE:
{brand_context.brand_voice()}

PRODUCT FACTS (the only ones you may state):
{_products_text(post.get('subject') or post['body'], on)}

CHANNEL RULES: {ch['brief']} {OFF_CHANNEL if planner.off_channel(post.get('pillar'), post['channel']) else ''}
TASK: {REWRITES[action]}
PROBLEMS FOUND: {problems or 'none'}
Keep this link exactly once, unchanged: {url}
Never invent facts. Keep any [FOUNDER TO CONFIRM: ...] that is still unanswered.

SUBJECT: {post.get('subject') or ''}
BODY:
{post['body']}

Return JSON with keys subject and body."""
    data = llm.generate_json(prompt, {"type": "object", "properties": {"subject": {"type": "string"}, "body": {"type": "string"}},
                                      "required": ["subject", "body"]})
    body = (data.get("body") or "").replace("{{LINK}}", url).strip()
    if not body:
        raise RuntimeError("The AI returned an empty post")
    if url not in body and url in post["body"]:
        body += f"\n\n{url}"
    return {"body": body, "subject": (data.get("subject") or post.get("subject") or "").strip() if ch["has_subject"] else None}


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
        data = _ask(f"{prompt}\n\nYour previous draft was rejected. Rewrite it without these problems: {notes}", channel)
        return _build(data, topic, channel, image_mode, prompt, revise=False)
    post["risk_level"] = risk_level(post)
    if image_mode == "infographic":
        try:
            post["image_url"] = images.store(infographic.make(post))
        except (images.ImageError, infographic.InfographicError) as e:
            post["image_mode"] = "none"
            post["image_note"] = f"No infographic was made ({e}). You can try again from the draft."
    if image_mode == "generate" and post["image_prompt"]:
        try:
            post["image_url"] = images.generate_and_store(post["image_prompt"])
        except images.ImageError as e:  # fall back to a designer brief and say why
            post["image_mode"] = "prompt_only"
            post["image_note"] = f"No picture was made ({e}). The brief is saved for your designer."
    return post


def risk_level(post: dict) -> str:
    """"low" only for the three low-risk pillars with no offer wording or founder-to-confirm placeholder; otherwise "high"."""
    text = f"{post.get('subject') or ''} {post.get('body') or ''}"
    if post.get("pillar") not in LOW_RISK_PILLARS:
        return "high"
    if guardrails.has_offer_language(text) or "[FOUNDER TO CONFIRM" in text.upper():
        return "high"
    return "low"


def can_auto_approve(post: dict, settings: dict) -> bool:
    """True only when the channel's auto-approve switch is on, the post is low risk, and the guardrail judge actually ran and passed."""
    flag = settings.get(f"auto_approve_{post['channel']}")
    rep = post.get("guardrail_report") or {}
    # A person should always see an AI picture before it goes out.
    return bool(flag and post.get("image_mode") != "generate" and not has_image(post) and post["risk_level"] == "low" and rep.get("ok") and not rep.get("soft")
                and (rep.get("judge") or {}).get("ran"))
