"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

interface Sub { id: string; email: string; active: boolean }
interface List { max: number; items: Sub[] }

export default function Audience() {
  const [list, setList] = useState<List | null>(null);
  const [email, setEmail] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { api<List>("/subscribers").then(setList).catch((e) => setErr(e.message)); }, []);
  useEffect(load, [load]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setErr("");
    try { await fn(); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  const max = list?.max ?? 10;
  const active = list?.items.filter((s) => s.active).length ?? 0;
  const full = !!list && active >= max;

  return (
    <div className="max-w-lg space-y-4">
      <h1>Email seed list</h1>
      <p className="text-sm text-stone-600">Newsletters go to these addresses. This list holds at most {max} emails. Addresses are partly hidden because everyone shares one login.</p>
      <div className="card space-y-3 text-sm">
        <div className="flex items-center gap-2 font-medium">{active} of {max} emails in use{full && <span className="badge bg-amber-100 text-amber-900">Full</span>}</div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await api("/subscribers", { body: { email } }); setEmail(""); }); }}>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={full} placeholder={full ? "List is full: remove one first" : "you@example.com"} className="min-w-0 flex-1 rounded border px-2 py-1.5" />
          <button className="btn-primary" disabled={busy || full}>{busy ? "Adding…" : "Add email"}</button>
        </form>
        {err && <p role="alert" className="alert alert-error">{err}</p>}
        <ul className="divide-y">
          {list?.items.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-1.5">
              <span className={s.active ? "" : "text-stone-400 line-through"}>{s.email}{!s.active && " (unsubscribed)"}</span>
              <button className="text-red-700 hover:underline" disabled={busy} onClick={() => run(() => api(`/subscribers/${s.id}`, { method: "DELETE" }))}>Remove</button>
            </li>
          ))}
          {!list && !err && <li className="py-1.5"><div className="skeleton h-8" /></li>}
          {list && list.items.length === 0 && <li className="py-1.5 text-stone-500">No emails yet. Add your own above to receive the newsletter.</li>}
        </ul>
      </div>
    </div>
  );
}
