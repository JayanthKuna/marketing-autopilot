"""Per-channel format rules. `publishable` is the hook for adding manual channels later."""

CHANNELS = {
    "telegram": {
        "label": "Telegram",
        "publishable": True,
        "max_chars": 900,          # brand: short, friendly; hard Telegram limit is 4096 (1024 photo caption)
        "hard_max_chars": 4096,
        "caption_max": 1024,
        "max_hashtags": 3,
        "hinglish_ok": True,
        "has_subject": False,
        "brief": "Short, friendly, offer-led WhatsApp/Telegram style. 2-5 short lines. Hinglish allowed. One clear call to action.",
    },
    "linkedin": {
        "label": "LinkedIn",
        "publishable": True,
        "max_chars": 3000,
        "hard_max_chars": 3000,
        "min_words": 120,
        "max_words": 250,
        "max_hashtags": 3,
        "hinglish_ok": False,
        "has_subject": False,
        "brief": "Founder's personal profile. First person, a lesson or a story, no hard selling, 120-250 words. No Hinglish.",
    },
    "email": {
        "label": "Email newsletter",
        "publishable": True,
        "max_chars": 2500,
        "hard_max_chars": 10000,
        "max_hashtags": 0,
        "hinglish_ok": False,
        "has_subject": True,
        "subject_max": 49,         # brand: under 50 characters
        "brief": "One main story, one product highlight, one recipe or tip. Plain simple English, no Hinglish. Subject under 50 characters. No hashtags.",
    },
}
MAX_EMOJI = 2
MAX_HASHTAGS_ALL = 5
