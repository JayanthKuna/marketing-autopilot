"""Tiny in-memory stand-in for the supabase client, enough for worker tests."""
import itertools
import uuid
from datetime import datetime, timezone


class Q:
    def __init__(self, db, name):
        self.db, self.name = db, name
        self.op, self.payload, self.filters = "select", None, []

    def select(self, *_a, **_k): self.op = "select"; return self
    def insert(self, row): self.op, self.payload = "insert", row; return self
    def update(self, row): self.op, self.payload = "update", row; return self
    def delete(self): self.op = "delete"; return self
    def upsert(self, row, on_conflict): self.op, self.payload, self.key = "upsert", row, on_conflict; return self
    def eq(self, k, v): self.filters.append(lambda r: r.get(k) == v); return self
    def gte(self, k, v): self.filters.append(lambda r: r.get(k) is not None and r[k] >= v); return self
    def order(self, *_a, **_k): return self
    def limit(self, _n): return self
    def lt(self, k, v): self.filters.append(lambda r: r.get(k) is not None and r[k] < v); return self

    def execute(self):
        rows = self.db.tables.setdefault(self.name, [])
        if self.op == "insert":
            row = {"id": str(uuid.uuid4()), **self.payload}
            rows.append(row)
            return type("R", (), {"data": [row]})
        if self.op == "upsert":
            keys = self.key.split(",")
            found = [r for r in rows if all(r.get(k) == self.payload[k] for k in keys)]
            for r in found:
                r.update(self.payload)
            if not found:
                rows.append({"id": str(uuid.uuid4()), **self.payload})
            return type("R", (), {"data": found or rows[-1:]})
        match = [r for r in rows if all(f(r) for f in self.filters)]
        if self.op == "delete":
            for r in match:
                rows.remove(r)
        if self.op == "update":
            for r in match:
                r.update(self.payload)
        return type("R", (), {"data": match})


class FakeDB:
    def __init__(self):
        self.tables = {"settings": [{"id": 1, "missed_window_hours": 2}], "posts": [], "publish_attempts": [], "alerts": []}

    def table(self, name): return Q(self, name)

    def add_post(self, **kw):
        p = {"id": str(uuid.uuid4()), "channel": "telegram", "status": "scheduled", "subject": None, "body": "Crunchy ragi chips for your desk.",
             "hashtags": [], "attempts": 0, "scheduled_at": datetime.now(timezone.utc).isoformat(), "next_attempt_at": None,
             "pillar": "Snack moments", **kw}
        self.tables["posts"].append(p)
        return p

    def claim(self):
        """Mimics claim_due_posts: moves scheduled -> publishing exactly once."""
        out = []
        for p in self.tables["posts"]:
            if p["status"] == "scheduled":
                p["status"] = "publishing"; p["attempts"] += 1
                out.append(p)
        return out
