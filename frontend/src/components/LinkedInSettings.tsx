"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/time";

interface Status { configured: boolean; connected: boolean; redirect_uri: string; visibility: string; name?: string; expires_at?: string; days_left?: number }

export function LinkedInSettings() {
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => { api<Status>("/linkedin").then(setS).catch((e) => setErr(e.message)); }, []);
  // Sign-in happens in another tab, so refresh when the founder comes back.
  useEffect(() => { load(); window.addEventListener("focus", load); return () => window.removeEventListener("focus", load); }, [load]);
  if (!s) return err ? <p className="text-red-700">{err}</p> : null;

  const connect = () => api<{ url: string }>("/linkedin/auth-url").then((r) => window.open(r.url, "_blank")).catch((e) => setErr(e.message));
  const disconnect = () => {
    if (window.confirm("Disconnect LinkedIn? Scheduled LinkedIn posts will fail until you connect again.")) api("/linkedin", { method: "DELETE" }).then(load);
  };

  return (
    <section>
      <h3 className="font-medium">LinkedIn profile</h3>
      {s.connected ? (
        <p>✅ Connected as <b>{s.name}</b>. Posts are visible to {s.visibility === "PUBLIC" ? "everyone" : "your connections"}.
          {s.expires_at && <span className={`block text-xs ${(s.days_left ?? 0) < 7 ? "text-red-700" : "text-stone-500"}`}>Access expires {fmtDateTime(s.expires_at)}</span>}</p>
      ) : (
        <p className="text-xs text-stone-500">{s.configured ? "Not connected." : "Add the LinkedIn client ID and secret on the server first."} Redirect URL for the LinkedIn app: <code className="break-all">{s.redirect_uri}</code></p>
      )}
      <label className="mt-2 block text-xs">Who can see new LinkedIn posts
        <select value={s.visibility} onChange={(e) => api("/linkedin/visibility", { method: "PUT", body: { visibility: e.target.value } }).then(load).catch((x) => setErr(x.message))} className="mt-1 block w-full rounded border px-2 py-1.5 text-sm">
          <option value="CONNECTIONS">Only my connections (safer)</option>
          <option value="PUBLIC">Anyone with the link (lets reviewers see it)</option>
        </select>
        <span className="text-stone-500">Applies to posts published from now on. Posts already published keep their setting.</span>
      </label>
      <div className="mt-2 flex gap-2">
        <button className="btn-secondary" disabled={!s.configured} onClick={connect}>{s.connected ? "Reconnect" : "Connect LinkedIn"}</button>
        {s.connected && <button className="btn-secondary" onClick={disconnect}>Disconnect</button>}
      </div>
      {err && <p className="text-xs text-red-700">{err}</p>}
    </section>
  );
}
