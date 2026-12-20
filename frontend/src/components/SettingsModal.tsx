"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { LinkedInSettings } from "./LinkedInSettings";
import type { AppSettings } from "@/types";

interface Sub { id: string; email: string; name: string | null; active: boolean }

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<AppSettings | null>(null);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const fail = (e: Error) => setErr(`Could not load settings: ${e.message}`);
  const load = () => { api<AppSettings>("/settings").then(setS).catch(fail); api<Sub[]>("/subscribers").then(setSubs).catch(fail); };
  useEffect(load, []);
  const patch = (b: Partial<AppSettings>) => api<AppSettings>("/settings", { method: "PATCH", body: b }).then(setS);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Settings</h2><button onClick={onClose}>✕</button></div>
        {err && <p className="text-sm text-red-700">{err}</p>}
        {!s && !err && <p className="text-sm text-stone-500">Loading… the server can take a minute to wake up.</p>}
        {s && (
          <div className="space-y-4 text-sm">
            <section>
              <h3 className="font-medium">Autopilot</h3>
              <p className="text-xs text-stone-500">Low-risk posts (Millet 101, Snack moments, Behind the scenes) that pass every brand check can approve themselves. Offers and founder stories always wait for you.</p>
              <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={s.auto_approve_telegram} onChange={(e) => patch({ auto_approve_telegram: e.target.checked })} /> Auto-approve low-risk Telegram posts</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={s.auto_approve_email} onChange={(e) => patch({ auto_approve_email: e.target.checked })} /> Auto-approve low-risk newsletters</label>
            </section>
            <LinkedInSettings />
            <section>
              <h3 className="font-medium">Connections</h3>
              {Object.entries(s.configured).map(([k, v]) => <div key={k}>{v ? "✅" : "❌"} {k}</div>)}
              <button className="btn-secondary mt-2" onClick={async () => { const r = await api<{ delivered: boolean }>("/alerts/test", { method: "POST", body: {} }); setMsg(r.delivered ? "Test alert sent" : "Alert could not be delivered, check Telegram/Brevo settings"); }}>Send test alert</button>
              {msg && <p className="mt-1 text-xs">{msg}</p>}
            </section>
            <section>
              <h3 className="font-medium">Newsletter subscribers ({subs.filter((x) => x.active).length})</h3>
              <ul className="max-h-32 overflow-auto">{subs.map((x) => (
                <li key={x.id} className="flex justify-between"><span className={x.active ? "" : "text-stone-400 line-through"}>{x.email}</span>
                  <button className="text-red-700" onClick={() => api(`/subscribers/${x.id}`, { method: "DELETE" }).then(load)}>remove</button></li>))}</ul>
              <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (email) api("/subscribers", { body: { email } }).then(() => { setEmail(""); load(); }); }}>
                <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="add test email" className="flex-1 rounded border px-2 py-1" />
                <button className="btn-secondary">Add</button>
              </form>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
