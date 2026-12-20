import csv
from functools import lru_cache

from ..config import DATA_DIR


def _csv(name: str) -> list[dict]:
    with open(DATA_DIR / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


@lru_cache
def brand_voice() -> str:
    return (DATA_DIR / "brand_voice.md").read_text(encoding="utf-8")


@lru_cache
def company_profile() -> str:
    return (DATA_DIR / "company_profile.md").read_text(encoding="utf-8")


@lru_cache
def pillars() -> list[dict]:
    rows = _csv("content_pillars.csv")
    for r in rows:
        r["share"] = float(r["share_of_posts"].strip("%")) / 100
    return rows


@lru_cache
def products() -> list[dict]:
    return _csv("products.csv")


@lru_cache
def topics_seed() -> list[dict]:
    return _csv("topics.csv")


def relevant_products(text: str) -> list[dict]:
    """Products mentioned in `text` (by name keyword); falls back to the whole catalogue."""
    t = text.lower()
    hits = [p for p in products() if any(w in t for w in _keywords(p["name"]))]
    return hits or products()


def _keywords(name: str) -> list[str]:
    n = name.lower().split("(")[0].strip()
    return [n] + [w for w in n.split() if w in {"chips", "puffs", "cookies", "namkeen", "breakfast", "tiffin", "gift", "choco"}]


def pillar_names() -> list[str]:
    return [p["pillar"] for p in pillars()]
