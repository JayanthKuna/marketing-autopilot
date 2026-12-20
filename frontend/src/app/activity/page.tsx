"use client";
import { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { CHANNELS } from "@/lib/channels";
import { fmtDateTime } from "@/lib/time";
import type { Alert, Attempt, Channel, Status } from "@/types";

interface ActPost { id: string; channel: Channel; pillar: string | null; status: Status; subject: string | null; body: string; scheduled_at: string | null; published_at: string | null; attempts: number; last_error: string | null; attempt_log: Attempt[] }
interface Insights {
  counts: Record<string, number>; totals: Record<string, number>;
  pillar_mix: { pillar: string; actual: number; target: number; count: number }[];
  top_posts: { id: string; channel: Channel; subject: string | null; body: string; pillar: string | null; metrics: Record<string, number>; score: number }[];
  subscribers: { ts: string; value: number }[];
}

export default function Activity() {
  const [tab, setTab] = useState<"log" | "insights">("log");
  const [data, setData] = useState<{ posts: ActPost[]; alerts: Alert[] } | null>(null);
  const [ins, setIns] = useState<Insights | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(() => { api<{ posts: ActPost[]; alerts: Alert[] }>("/activity").then(setData); api<Insights>("/insights").then(setIns); }, []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  async function act(id: string, path: string) {
    setBusy(id);
    try { await api(`/posts/${id}/${path}`, { method: "POST", body: {} }); } catch (e) { alert((e as Error).message); }
    setBusy(""); load();
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button className={tab === "log" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("log")}>Publish log</button>
        <button className={tab === "insights" ? "btn-primary" : "btn-secondary"} onClick={() => setTab("insights")}>Insights</button>
      </div>

      {tab === "log" && data && (
        <>
          <div className="space-y-3">
            {data.posts.length === 0 && <p className="text-sm text-stone-500">Nothing published yet.</p>}
            {data.posts.map((p) => (
              <div key={p.id} className="rounded-xl border border-stone-200 bg-white p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-stone-800 px-2 py-0.5 text-xs font-semibold uppercase text-white">{p.channel}</span>
                  <StatusBadge status={p.status} />
                  <span className="min-w-0 flex-1 truncate text-sm">{p.subject ?? p.body}</span>
                  <span className="text-xs text-stone-500">{p.published_at ? `published ${fmtDateTime(p.published_at)}` : `due ${fmtDateTime(p.scheduled_at)}`}</span>
                  {["failed", "missed", "needs_review"].includes(p.status) && <button className="btn-secondary" disabled={busy === p.id} onClick={() => act(p.id, "retry")}>Retry</button>}
                  {p.status === "needs_review" && <button className="btn-secondary" disabled={busy === p.id} onClick={() => act(p.id, "mark-published")}>Mark published</button>}
                </div>
                {p.last_error && <p className="mt-2 rounded bg-red-50 p-2 text-sm text-red-800">{p.last_error}</p>}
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
          <div className="rounded-xl border border-stone-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Alerts sent to you</h3>
              <button className="text-xs text-stone-500 underline" onClick={() => api("/alerts/ack", { method: "POST", body: {} }).then(load)}>mark all seen</button></div>
            {data.alerts.length === 0 && <p className="text-xs text-stone-500">No alerts.</p>}
            <ul className="space-y-1 text-sm">
              {data.alerts.map((a) => <li key={a.id}>{a.ok ? "📨" : "⚠"} <b>{a.kind}</b> via {a.sent_via} ({fmtDateTime(a.ts)}): {a.message}</li>)}
            </ul>
          </div>
        </>
      )}

      {tab === "insights" && ins && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Published" value={ins.counts.published ?? 0} />
            <Stat label="Scheduled" value={ins.counts.scheduled ?? 0} />
            <Stat label="Failed / missed" value={(ins.counts.failed ?? 0) + (ins.counts.missed ?? 0)} />
            <Stat label="Emails delivered" value={ins.totals.delivered ?? 0} />
            <Stat label="Opened / clicked" value={`${ins.totals.opened ?? 0} / ${ins.totals.clicked ?? 0}`} />
            <Stat label="Link clicks (all)" value={ins.totals.link_click ?? 0} />
            <Stat label="Bounced" value={ins.totals.bounced ?? 0} />
            <Stat label="Telegram members" value={ins.subscribers.at(-1)?.value ?? "-"} />
          </div>
          <div className="rounded-xl border bg-white p-3">
            <h3 className="mb-2 text-sm font-semibold">Content mix: actual vs target</h3>
            {ins.pillar_mix.map((m) => (
              <div key={m.pillar} className="mb-1.5 text-sm">
                <div className="flex justify-between"><span>{m.pillar}</span><span className="text-stone-500">{m.count} posts · {Math.round(m.actual * 100)}% (target {Math.round(m.target * 100)}%)</span></div>
                <div className="relative h-2 rounded bg-stone-100"><div className="h-2 rounded bg-amber-600" style={{ width: `${m.actual * 100}%` }} />
                  <div className="absolute top-[-2px] h-3 w-0.5 bg-stone-800" style={{ left: `${m.target * 100}%` }} title="target" /></div>
              </div>
            ))}
          </div>
          <div className="rounded-xl border bg-white p-3">
            <h3 className="mb-2 text-sm font-semibold">Top posts</h3>
            {ins.top_posts.length === 0 && <p className="text-xs text-stone-500">Performance shows up here once posts are published and people click or open them. (Telegram does not share view counts with bots, so clicks on the tracked link stand in.)</p>}
            <ul className="space-y-1 text-sm">
              {ins.top_posts.map((p) => (
                <li key={p.id} className="flex gap-2"><span>{CHANNELS[p.channel].icon}</span><span className="flex-1 truncate">{p.subject ?? p.body}</span>
                  <span className="text-xs text-stone-600">{Object.entries(p.metrics).map(([k, v]) => `${k.replace("_", " ")} ${v}`).join(" · ") || "no activity yet"}</span></li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return <div className="rounded-xl border bg-white p-3"><div className="text-2xl font-bold">{value}</div><div className="text-xs text-stone-500">{label}</div></div>;
}
