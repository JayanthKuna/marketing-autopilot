"""Text infographics drawn by code, so every word is exact and passes the brand check first.
(Image models garble lettering, and words baked into a picture could not be checked.)"""
from __future__ import annotations

import io

from PIL import Image, ImageDraw, ImageFont

from . import brand_context, guardrails, llm

W, H, PAD = 1080, 1350, 80
CREAM, AMBER, INK, WHITE = "#faf7f2", "#b45309", "#2b2622", "#ffffff"

SCHEMA = {"type": "object", "properties": {"title": {"type": "string"}, "points": {"type": "array", "items": {"type": "string"}}},
          "required": ["title", "points"]}


class InfographicError(Exception):
    """Message is shown to the founder."""


def write_text(post: dict) -> dict:
    data = llm.generate_json(f"""Turn this Millet Mama post into an infographic.

BRAND VOICE:
{brand_context.brand_voice()}

POST:
{post.get('subject') or ''}
{post['body']}

Rules: title of at most 7 words. 3 to 5 points, each at most 12 words. Use only facts in the post. No links, hashtags or emojis.
No health claims and no customer quotes.
Return JSON with keys title and points.""", SCHEMA)
    title = (data.get("title") or "").strip()
    points = [p.strip() for p in data.get("points") or [] if p.strip()][:5]
    if not title or len(points) < 2:
        raise InfographicError("the AI did not return enough text")
    return {"title": title, "points": points}


def check_text(content: dict) -> None:
    text = "\n".join([content["title"], *content["points"]])
    report = guardrails.check({"channel": "telegram", "body": text, "hashtags": [], "subject": None})
    if not report["ok"]:
        raise InfographicError("its wording broke a brand rule: " + "; ".join(h["match"] or h["message"] for h in report["hard"]))


def _font(size: int):
    return ImageFont.load_default(size=size)  # font bundled inside Pillow, no file to ship


def _wrap(draw, text: str, font, width: int) -> list[str]:
    lines: list[str] = []
    for word in text.split():
        if lines and draw.textlength(f"{lines[-1]} {word}", font=font) <= width:
            lines[-1] += f" {word}"
        else:
            lines.append(word)
    return lines


def render(content: dict) -> bytes:
    img = Image.new("RGB", (W, H), CREAM)
    d = ImageDraw.Draw(img)
    clean = lambda s: s.replace("₹", "Rs ")  # the bundled font has no rupee sign

    title_font = _font(76)
    title = _wrap(d, clean(content["title"]), title_font, W - 2 * PAD)[:3]
    band = 130 + len(title) * 92
    d.rectangle([0, 0, W, band], fill=AMBER)
    for i, line in enumerate(title):
        d.text((PAD, 75 + i * 92), line, font=title_font, fill=WHITE, stroke_width=1, stroke_fill=WHITE)

    space = H - band - 200
    for size in (46, 40, 34, 28):  # shrink until every point fits
        font, step = _font(size), int(size * 1.35)
        blocks = [_wrap(d, clean(p), font, W - 2 * PAD - 110) for p in content["points"]]
        if sum(len(b) * step + 50 for b in blocks) <= space:
            break
    y = band + 70
    for n, lines in enumerate(blocks, 1):
        d.ellipse([PAD, y, PAD + 72, y + 72], fill=AMBER)
        d.text((PAD + 36, y + 36), str(n), font=_font(38), fill=WHITE, anchor="mm")
        for i, line in enumerate(lines):
            d.text((PAD + 110, y + 8 + i * step), line, font=font, fill=INK)
        y += max(len(lines) * step, 72) + 50

    d.line([PAD, H - 130, W - PAD, H - 130], fill=AMBER, width=4)
    d.text((PAD, H - 100), "Millet Mama  ·  Pune", font=_font(36), fill=AMBER)
    out = io.BytesIO()
    img.save(out, "PNG", optimize=True)
    return out.getvalue()


def make(post: dict) -> bytes:
    try:
        content = write_text(post)
    except RuntimeError as e:  # AI unavailable
        raise InfographicError(str(e)[:160]) from None
    check_text(content)
    return render(content)
