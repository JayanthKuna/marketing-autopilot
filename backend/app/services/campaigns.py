"""Dates the client data does not carry (season windows, launches), read from app/supplement/."""
from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

SUPPLEMENT_DIR = Path(__file__).resolve().parents[1] / "supplement"
IST = timezone(timedelta(hours=5, minutes=30))


@lru_cache
def _data() -> dict:
    return json.loads((SUPPLEMENT_DIR / "campaigns.json").read_text(encoding="utf-8"))


def ist_date(when: datetime | str | None = None) -> date:
    """The calendar day in India for an instant; today if none is given."""
    if isinstance(when, str):
        when = datetime.fromisoformat(when)
    return (when or datetime.now(timezone.utc)).astimezone(IST).date()


def in_season(code: str | None, on: date) -> bool:
    """Topics without a window are always in season. Windows are either yearly (MM-DD) or one-off (YYYY-MM-DD)."""
    window = _data()["topic_windows"].get(code or "")
    if not window:
        return True
    start, end = window["from"], window["to"]
    day = on.isoformat() if len(start) == 10 else on.isoformat()[5:]
    if start <= end:
        return start <= day <= end
    return day >= start or day <= end  # yearly window that crosses New Year


def dated_posts() -> list[dict]:
    """Launch and festival posts fixed to a day."""
    return _data()["dated_posts"]


def launches() -> list[dict]:
    return _data()["launches"]


def unlaunched(on: date) -> dict[str, date]:
    """SKU -> launch date, for products not yet on sale on `on`."""
    out = {}
    for launch in _data()["launches"]:
        when = date.fromisoformat(launch["date"])
        if on < when:
            out[launch["sku"]] = when
    return out
