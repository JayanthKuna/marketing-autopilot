import csv
from datetime import date
from functools import lru_cache

from ..config import DATA_DIR
from . import campaigns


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


def product_line(p: dict, on: date) -> str:
    """One catalogue fact line, flagged when the product is not yet on sale on that day."""
    line = f"- {p['name']} (SKU {p['sku']}): Rs {p['price_inr']}, {p['pack_size']}, {p['key_facts']}, sweetened_with={p['sweetened_with']}"
    launch = campaigns.unlaunched(on).get(p["sku"])
    if launch:
        line += f" [NOT ON SALE until {launch:%d %B %Y}: only say it is launching then, never that it can be ordered or bought]"
    return line


@lru_cache
def recipes() -> list[dict]:
    """Recipes we wrote for testing (the client data has none)."""
    with open(campaigns.SUPPLEMENT_DIR / "recipes.csv", newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def pillar_names() -> list[str]:
    return [p["pillar"] for p in pillars()]
