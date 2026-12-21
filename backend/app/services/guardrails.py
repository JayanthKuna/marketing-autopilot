"""Two-layer brand-safety gate. Layer 1: deterministic regex/rules. Layer 2: LLM judge.
`check()` returns {"hard": [...], "soft": [...], "ok": bool}. Any hard flag blocks approval and publishing."""
from __future__ import annotations

import re

from ..channels import CHANNELS, MAX_EMOJI, MAX_HASHTAGS_ALL
from . import brand_context, campaigns

HEALTH = [
    r"\bdiabet\w*", r"\bweight[\s-]?loss\b", r"\blose weight\b", r"\bfat[\s-]?loss\b", r"\bPCOS\b", r"\bPCOD\b",
    r"\bcholesterol\b", r"\bthyroid\b", r"\bblood (sugar|pressure)\b", r"\bhypertension\b", r"\bobesity\b",
    r"\b(cures?|cured|treating|treatment|prevents?|preventing|heals?|healing|remedy)\b",
    r"\bhelps? (with|in|to|manage|control|reduce|lower|fight)\b", r"\bboosts? (immunity|metabolism|energy)\b",
    r"\bimmunity\b", r"\bhelps? (you |kids )?(to )?(focus|concentrat\w+|sleep|digest\w*|stay (full|alert|active|sharp)|feel (full|light|energetic))\b",
    r"\b(improves?|sharpens?) (your )?(focus|concentration|memory|mood|sleep)\b", r"\bkeeps? you (full|fuller|energi[sz]ed|alert)\b", r"\bgut health\b", r"\bdigestion\b", r"\banti-?inflammatory\b", r"\bdisease\w*\b",
    r"\bgluten[\s-]?free\b", r"\blow[\s-]?gi\b", r"\bglycemic\b", r"\bmedical\b", r"\bclinically\b",
    r"\bslim\w*\b",
    r"\b(heart|gut|skin|bone)[\s-]?(health\w*|friendly)\b", r"\bgood for (your )?(health|heart|gut|skin|bones|sugar)\b",
    r"\bsugar (kam|control)\b", r"\b(wazan|vajan) (kam|ghata\w*)\b", r"\bfat[\s-]?burn\w*\b", r"\bdetox\w*\b",
]
AVOID_WORDS = [r"guilt[\s-]?free", r"super[\s-]?foods?", r"\bmiracle\b", r"\bclean[\s-]?eating\b"]
COMPETITOR = [r"\b(slurrp farm|true elements|yoga bar|rite bite|too yumm|kellogg'?s|quaker|haldiram'?s|lays|kurkure|bingo|saffola|britannia|parle|sunfeast|amul|nestle|nestlé)\b",
              r"\b(better|healthier|tastier) than\b", r"\bunlike (other|those) brands?\b", r"\bcompetitors?\b"]
CUSTOMER = [r"\bcustomer\s+(review|testimonial)s?\b", r"\b(customers?|buyers?)\s+(said|says?|wrote|writes?|told|tells?|shared)\b", r"\bsaid:?\s*[\"“]"]
HINGLISH = [r"\bka scene\b", r"\bsorted\b", r"\byaar\b", r"\bbhai\b", r"\bmast\b", r"\bkhana\b", r"\bchalo\b", r"\bnahi\b", r"\bhai\b", r"\bbilkul\b", r"\bzaroor\b"]
OFFER_WORDS = [r"₹|\bRs\.?\s?\d", r"\b\d+\s?%\s?off\b", r"\bfree shipping\b", r"\bdiscount\b", r"\bcombo\b", r"\blaunch(ing|ed)?\b", r"\boffer\b", r"\bsale\b", r"\brestock\b"]
PLACEHOLDER = re.compile(r"\[FOUNDER TO CONFIRM:[^\]]*\]", re.I)
EMOJI = re.compile("[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F000-\U0001F2FF\U00002B00-\U00002BFF]")
HASHTAG = re.compile(r"(?<!\w)#\w+")

BAKED = {"MM-RCH-01"}  # "baked" is only allowed for baked products (chips); cookies get explicit review below


def _find(patterns: list[str], text: str) -> list[str]:
    out = []
    for p in patterns:
        for m in re.finditer(p, text, re.I):
            out.append(m.group(0))
    return out


def layer1(post: dict, product_names: list[str] | None = None) -> dict:
    """Fast rule check (no AI): returns {hard, soft} flags for banned phrases, claims and channel limits."""
    ch = CHANNELS[post["channel"]]
    body = post.get("body") or ""
    subject = post.get("subject") or ""
    tags = post.get("hashtags") or []
    full = f"{subject}\n{body}\n{' '.join(tags)}"
    hard: list[dict] = []
    soft: list[dict] = []

    def add(lst, rule, match, msg):
        lst.append({"rule": rule, "match": match, "message": msg})

    for m in _find(HEALTH, full):
        add(hard, "health_claim", m, "Health/medical wording is never allowed")
    for m in _find(AVOID_WORDS, full):
        add(hard, "banned_word", m, "Word is on the avoid list")
    for m in _find(COMPETITOR, full):
        add(hard, "competitor", m, "Do not mention or compare with other brands")
    for m in _find(CUSTOMER, full):
        add(hard, "customer_content", m, "Reads as a customer review, which needs written permission. Say it in your own voice instead")
    if re.search(r"\bno added sugar\b", full, re.I):
        add(hard, "sugar_free", "no added sugar", "Never imply a product has no sweetener")
    if re.search(r"sugar[\s-]?free", full, re.I):
        add(hard, "sugar_free", "sugar-free", "Never say sugar-free (products use jaggery or sugar)")
    if PLACEHOLDER.search(full):
        add(hard, "placeholder", PLACEHOLDER.search(full).group(0), "Founder must fill in this placeholder first")

    if re.search(r"\bbaked\b", full, re.I):
        mentioned = [p for p in brand_context.products() if p["name"].lower() in full.lower()]
        non_baked = [p["name"] for p in mentioned if p["sku"] not in BAKED and "baked" not in p["key_facts"].lower()]
        if non_baked:
            add(hard, "baked_claim", "baked", f"'Baked' is only for baked products; check: {', '.join(non_baked)}")

    if len(EMOJI.findall(full)) > MAX_EMOJI:
        add(hard, "emoji", "emoji", f"More than {MAX_EMOJI} emojis")
    ntags = len(set(HASHTAG.findall(full)))
    if ntags > MAX_HASHTAGS_ALL:
        add(hard, "hashtags", f"{ntags} hashtags", f"More than {MAX_HASHTAGS_ALL} hashtags")
    elif ntags > ch["max_hashtags"]:
        add(soft, "hashtags", f"{ntags} hashtags", f"{ch['label']} works best with at most {ch['max_hashtags']}")
    caps = [w for w in re.findall(r"\b[A-Z]{4,}\b", full) if w not in {"PCOS", "PCOD", "FOUNDER", "CONFIRM"}]
    if caps:
        add(hard, "all_caps", caps[0], "ALL CAPS shouting")

    if len(body) > ch["hard_max_chars"]:
        add(hard, "length", f"{len(body)} chars", f"Over the {ch['hard_max_chars']} character platform limit")
    elif len(body) > ch["max_chars"]:
        add(soft, "length", f"{len(body)} chars", f"Longer than the {ch['max_chars']} character target")
    if ch.get("min_words"):
        words = len(re.sub(r"https?://\S+", "", body).split())
        if not ch["min_words"] <= words <= ch["max_words"]:
            add(soft, "word_count", f"{words} words", f"{ch['label']} posts should be {ch['min_words']}-{ch['max_words']} words")
    from .planner import off_channel, pillar_channels
    if off_channel(post.get("pillar"), post["channel"]):
        best = ", ".join(CHANNELS[c]["label"] for c in CHANNELS if c in pillar_channels()[post["pillar"]])
        add(soft, "channel_choice", "", f"{post['pillar']} posts are best on {best}. You can still publish this one")
    if ch["has_subject"]:
        if not subject.strip():
            add(hard, "subject_missing", "", "Email needs a subject line")
        elif len(subject) > ch["subject_max"]:
            add(hard, "subject_length", f"{len(subject)} chars", "Subject must be under 50 characters")
    if not body.strip():
        add(hard, "empty", "", "Post body is empty")
    if not ch["hinglish_ok"]:
        for m in _find(HINGLISH, full):
            add(soft, "hinglish", m, f"Hinglish is not used on {ch['label']}")
    return {"hard": hard, "soft": soft}


def banned_in(text: str) -> list[str]:
    """Never-say and avoid-list wording found in a free text such as a custom topic."""
    found = _find(HEALTH + AVOID_WORDS + COMPETITOR, text) + re.findall(r"sugar[\s-]?free|no added sugar", text, re.I)
    return sorted(set(found))


def has_offer_language(text: str) -> bool:
    return bool(_find(OFFER_WORDS, text))


JUDGE_PROMPT = """You are a strict compliance reviewer for Millet Mama, an Indian millet snack brand.
Review the post below against these HARD RULES and the product facts. Be strict about health claims, invented facts and testimonials, and relaxed about playful tone.

HARD RULES:
- No health or medical claims: never imply a product cures, treats, prevents or helps with any disease or condition (diabetes, weight loss, PCOS, cholesterol...), including indirect or implied claims.
- Never promise weight loss.
- No functional claims: never say or imply that a food, drink or habit changes health or how the body or mind works (focus, concentration, energy, stamina, fullness, digestion, immunity, sleep, weight, hydration), even in a tip.
- This brand is meant to sound warm and playful. Cheerful or sensory language is NOT a claim and must pass: "happy munching", "tiffin time just got happier", "a crunchy way to finish a long afternoon", "beat the 4pm desk slump with something crunchy", "cosy chai evenings", "no greasy fingers". Naming a moment or a feeling of enjoyment is fine.
- Flag only when a reasonable reader would take it as a promise about health or performance. When a line is just cheerful, pass it.
- Never say "sugar-free" for products with jaggery or any sweetener.
- No customer names, photos or reviews. No invented testimonials: flag anything presented as what a customer or another real person said, felt or did.
- Never mention competitors' products.
- No invented statistics, prices, offer terms or facts that are not in the product facts.
- A product marked NOT ON SALE may be announced as launching, never offered for order or described as available.
- Avoid: guilt-free, superfood, miracle, detox, clean eating.
- A first-person founder story may include company history and business details (a person approves every one). Still flag invented product facts, prices and offers.

PRODUCT FACTS:
{products}

APPROVED RECIPES (these may be described; they are not invented facts):
{recipes}

POST ({channel}):
Subject: {subject}
Body:
{body}

Also rate how well it matches this voice: warm, a little cheeky, like a friend who knows food, short simple sentences, one idea, never preachy.
Return JSON: {{"pass": boolean, "issues": [string], "voice_score": integer 1-5, "voice_note": string}}. "pass" is false if any hard rule is broken or any fact is invented. The voice score never affects "pass"."""

JUDGE_SCHEMA = {"type": "object", "properties": {"pass": {"type": "boolean"}, "issues": {"type": "array", "items": {"type": "string"}},
                                                 "voice_score": {"type": "integer"}, "voice_note": {"type": "string"}},
                "required": ["pass", "issues", "voice_score", "voice_note"]}


def layer2(post: dict) -> dict:
    from . import llm
    on = campaigns.ist_date(post.get("scheduled_at"))
    prods = "\n".join(brand_context.product_line(p, on) for p in brand_context.products())
    try:
        r = llm.generate_json(JUDGE_PROMPT.format(products=prods, recipes="\n".join(f"- {x['name']}: {x['steps']}" for x in brand_context.recipes()), channel=post["channel"], subject=post.get("subject") or "-",
                                                  body=post.get("body") or ""), JUDGE_SCHEMA, temperature=0.0)
        return {"pass": bool(r.get("pass")), "issues": r.get("issues", []), "ran": True,
                "voice_score": r.get("voice_score"), "voice_note": r.get("voice_note")}
    except Exception as e:
        # Judge unavailable: do not silently pass. Layer 1 still enforced; mark as not-run so auto-approve is denied.
        return {"pass": True, "issues": [], "ran": False, "error": str(e)[:200]}


def check(post: dict, use_judge: bool = True) -> dict:
    """Full guardrail report: rules first, then the AI judge only if no hard flag. ok is False when any hard flag exists."""
    l1 = layer1(post)
    hard = list(l1["hard"])
    soft = list(l1["soft"])
    judge = {"ran": False, "pass": True, "issues": []}
    if use_judge and not hard:
        judge = layer2(post)
        if judge["ran"] and not judge["pass"]:
            for i in judge["issues"] or ["Judge flagged this post"]:
                hard.append({"rule": "llm_judge", "match": "", "message": i})
    return {"ok": not hard, "hard": hard, "soft": soft, "judge": judge}
