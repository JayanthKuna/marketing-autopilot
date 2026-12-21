"use client";
import { ChannelTag } from "@/components/ChannelLogo";
import { useCallback, useEffect, useState } from "react";
import { Insights, type InsightData } from "@/components/Insights";
import { MetricsForm } from "@/components/MetricsForm";
import { StatusBadge } from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/time";
import type { Alert, Attempt, Channel, Status } from "@/types";

interface ActPost { id: string; channel: Channel; pillar: string | null; status: Status; subject: string | null; body: string; scheduled_at: string | null; published_at: string | null; attempts: number; last_error: string | null; attempt_log: Attempt[] }

export default function Activity() {
  const [tab, setTab] = useState<"log" | "insights">("log");
  const [data, setData] = useState<{ posts: ActPost[]; alerts: Alert[] } | null>(null);
  const [ins, setIns] = useState<InsightData | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [numbers, setNumbers] = useState("");

  const load = useCallback(() => {
    api<{ posts: ActPost[]; alerts: Alert[] }>("/activity").then(setData).catch((e) => setErr(e.message));
    api<InsightData>("/insights").then(setIns).catch((e) => setErr(e.message));
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  async function act(id: string, path: string) {
    setBusy(id); setErr("");
    try { await api(`/posts/${id}/${path}`, { method: "POST", body: {} }); } catch (e) { setErr((e as Error).message); }
    setBusy(""); load();
  }
  const loading = (tab === "log" ? !data : !ins) && !err;
  const unseen = data?.alerts.filter((a) => !a.acknowledged).length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button aria-pressed={tab === "log"} className={tab === "log" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("log")}>Publish log</button>
        <button aria-pressed={tab === "insights"} className={tab === "insights" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("insights")}>What performed well</button>
      </div>
      {err && <p role="alert" className="alert alert-error">{err} Reload the page, or wait a minute if the server is waking up.</p>}
      {loading && <div role="status" className="space-y-3"><p className="text-sm text-stone-600"><span className="spinner mr-1.5" aria-hidden="true" />Loading… the server can take a minute to wake up.</p><div className="skeleton h-16" /><div className="skeleton h-16" /></div>}

      {tab === "log" && data && (
        <>
          <div className="space-y-3">
            {data.posts.length === 0 && <p className="card text-sm text-stone-600">Nothing scheduled or published yet. <a className="underline" href="/studio">Generate a draft in the Studio</a>, then approve and schedule it to see it here.</p>}
            {data.posts.map((p) => (
              <div key={p.id} className="card !p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <ChannelTag channel={p.channel} className="text-sm" />
                  <StatusBadge status={p.status} />
                  <span className="min-w-[8rem] flex-1 truncate text-sm">{p.subject ?? p.body}</span>
                  <span className="text-xs text-stone-500">{p.published_at ? `published ${fmtDateTime(p.published_at)}` : `due ${fmtDateTime(p.scheduled_at)}`}</span>
                  {p.status === "published" && <button className="btn-secondary" aria-expanded={numbers === p.id} onClick={() => setNumbers(numbers === p.id ? "" : p.id)}>Numbers</button>}
                  {["failed", "missed", "needs_review"].includes(p.status) && <button className="btn-secondary" disabled={busy === p.id} onClick={() => act(p.id, "retry")}>Retry</button>}
                  {p.status === "needs_review" && <button className="btn-secondary" disabled={busy === p.id} onClick={() => act(p.id, "mark-published")}>Mark published</button>}
                </div>
                {numbers === p.id && <div className="mt-2"><MetricsForm postId={p.id} /></div>}
                {p.last_error && <p className="alert alert-error mt-2">{p.last_error}</p>}
                {p.attempt_log.length > 0 && (
                  <details className="mt-2 text-xs text-stone-600">
                    <summary className="cursor-pointer">{p.attempt_log.length} attempt{p.attempt_log.length > 1 ? "s" : ""}</summary>
                    <ul className="mt-1 space-y-0.5">
                      {p.attempt_log.map((a) => (
                        <li key={a.id}>#{a.attempt_no} {fmtDateTime(a.started_at)}: <b>{a.outcome}</b>{a.http_status ? ` (${a.http_status})` : ""}{a.error ? ` ${a.error}` : ""}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            ))}
          </div>
          <div className="card !p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Alerts sent to you</h3>
              <button className="btn-secondary !min-h-8 !px-3 !py-1 !text-xs" disabled={!unseen || busy === "alerts"}
                onClick={async () => { setBusy("alerts"); try { await api("/alerts/ack", { method: "POST", body: {} }); load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); } }}>
                {busy === "alerts" ? "Marking…" : unseen ? `Mark all ${unseen} as seen` : "All seen"}</button></div>
            {data.alerts.length === 0 && <p className="text-xs text-stone-500">No alerts.</p>}
            <ul className="space-y-1 text-sm">
              {data.alerts.map((a) => <li key={a.id} className={a.acknowledged ? "text-stone-400" : ""}>{a.ok ? "📨" : "⚠"} <b>{a.kind.replace("_", " ")}</b> via {a.sent_via} ({fmtDateTime(a.ts)}): {a.message}{a.acknowledged && " (seen)"}</li>)}
            </ul>
          </div>
        </>
      )}

      {tab === "insights" && ins && <Insights data={ins} />}
    </div>
  );
}
