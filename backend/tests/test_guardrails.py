import pytest

from app.services import guardrails


def post(body, channel="telegram", subject=None, tags=None):
    return {"channel": channel, "body": body, "subject": subject, "hashtags": tags or []}


def rules(p):
    return {h["rule"] for h in guardrails.layer1(p)["hard"]}


@pytest.mark.parametrize("text", [
    "Ragi helps with diabetes", "Great for weight loss!", "A natural PCOS friendly snack", "Lowers cholesterol",
    "It prevents disease", "boosts immunity every day", "Try our detox mix", "Gluten free crunch",
    "It helps you focus.", "Keeps you full till dinner", "A snack that improves concentration",
])
def test_health_claims_blocked(text):
    assert "health_claim" in rules(post(text))


@pytest.mark.parametrize("text", ["A guilt-free snack", "Our superfood chips", "a miracle grain", "clean eating made easy"])
def test_banned_words(text):
    assert "banned_word" in rules(post(text))


def test_sugar_free_blocked():
    assert "sugar_free" in rules(post("Bajra Jaggery Cookies, totally sugar-free"))
    assert "sugar_free" in rules(post("Sugar free treat"))


def test_competitor_and_customer():
    assert "competitor" in rules(post("Better than Haldiram's"))
    assert "customer_content" in rules(post("One of our customers said: love it"))


def test_emoji_hashtag_caps():
    assert "emoji" in rules(post("Crunch 😋🔥✨"))
    assert "hashtags" in rules(post("hi", tags=["#a", "#b", "#c", "#d", "#e", "#f"]))
    assert "all_caps" in rules(post("This is CRUNCHY snacking"))


def test_email_subject_limit_and_placeholder():
    assert "subject_length" in rules(post("body", "email", subject="x" * 60))
    assert "subject_missing" in rules(post("body", "email", subject=""))
    assert "placeholder" in rules(post("We grew [FOUNDER TO CONFIRM: number of orders] fast"))


def test_baked_only_for_baked_products():
    assert "baked_claim" in rules(post("Foxtail Millet Breakfast Mix is baked fresh"))
    assert "baked_claim" not in rules(post("Ragi Chips Classic Salted are baked, not fried"))


def test_clean_post_passes():
    p = post("Snack-time ka scene sorted. Crunchy ragi chips for your desk drawer. Grab a pack today.")
    assert guardrails.layer1(p)["hard"] == []
    assert guardrails.check(p, use_judge=False)["ok"]
