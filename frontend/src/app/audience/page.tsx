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
      <h1 className="text-xl font-bold">Newsletter audience</h1>
      <p className="text-sm text-stone-600">Newsletters go to these addresses. This test list holds at most {max}. Addresses are partly hidden because everyone shares one login.</p>
      <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4 text-sm">
        <div className="font-medium">{active} of {max} in use</div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await api("/subscribers", { body: { email } }); setEmail(""); }); }}>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={full} placeholder={full ? "List is full: remove one first" : "you@example.com"} className="min-w-0 flex-1 rounded border px-2 py-1.5" />
          <button className="btn-primary" disabled={busy || full}>Add</button>
        </form>
        {err && <p className="text-red-700">{err}</p>}
        <ul className="divide-y">
          {list?.items.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-1.5">
              <span className={s.active ? "" : "text-stone-400 line-through"}>{s.email}{!s.active && " (unsubscribed)"}</span>
              <button className="text-red-700 hover:underline" disabled={busy} onClick={() => run(() => api(`/subscribers/${s.id}`, { method: "DELETE" }))}>Remove</button>
            </li>
          ))}
          {list && list.items.length === 0 && <li className="py-1.5 text-stone-500">No addresses yet.</li>}
        </ul>
      </div>
    </div>
  );
}
