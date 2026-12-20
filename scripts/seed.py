"""Seed topics, products, test subscribers. Run: backend/.venv/Scripts/python scripts/seed.py"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.config import get_settings  # noqa: E402
from app.db import get_db  # noqa: E402
from app.services import brand_context  # noqa: E402


def main():
    db = get_db()
    topics = [{"code": t["topic_id"], "pillar": t["pillar"], "topic": t["topic"]} for t in brand_context.topics_seed()]
    db.table("topics").upsert(topics, on_conflict="code").execute()
    prods = [{"sku": p["sku"], "name": p["name"], "price_inr": int(p["price_inr"]), "pack_size": p["pack_size"],
              "key_facts": p["key_facts"], "sweetened_with": p["sweetened_with"]} for p in brand_context.products()]
    db.table("products").upsert(prods, on_conflict="sku").execute()
    emails = [e.strip().lower() for e in get_settings().test_subscriber_emails.split(",") if e.strip()]
    if emails:
        db.table("subscribers").upsert([{"email": e, "name": "Test subscriber"} for e in emails], on_conflict="email").execute()
    print(f"Seeded {len(topics)} topics, {len(prods)} products, {len(emails)} subscribers")


if __name__ == "__main__":
    main()
