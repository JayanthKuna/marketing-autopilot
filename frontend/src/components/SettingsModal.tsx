"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { LinkedInSettings } from "./LinkedInSettings";
import type { AppSettings } from "@/types";
import { useEscape } from "@/lib/useEscape";

export function SettingsModal({ onClose }: { onClose: () => void }) {
  useEscape(onClose);
  const [s, setS] = useState<AppSettings | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const fail = (e: Error) => setErr(`Could not load settings: ${e.message}`);
  const load = () => { api<AppSettings>("/settings").then(setS).catch(fail); };
  useEffect(load, []);
  const patch = (b: Partial<AppSettings>) => api<AppSettings>("/settings", { method: "PATCH", body: b }).then(setS);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Settings</h2><button onClick={onClose}>✕</button></div>
        {err && <p role="alert" className="alert alert-error">{err}</p>}
        {!s && !err && <div role="status"><span className="spinner mr-1.5" aria-hidden="true" />Loading… the server can take a minute to wake up.</div>}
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
          </div>
        )}
      </div>
    </div>
  );
}
