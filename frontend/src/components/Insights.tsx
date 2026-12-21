import { useEffect, useState } from "react";
import { ChannelLogo } from "@/components/ChannelLogo";
import { api } from "@/lib/api";
import { CHANNELS } from "@/lib/channels";
import type { Channel } from "@/types";

interface Ranked { id: string; channel: Channel; subject: string | null; body: string; metrics: Record<string, number>; score: number }
interface Group { name: string; posts: number; average: number; best: Ranked | null }
export interface InsightData {
  counts: Record<string, number>; totals: Record<string, number>; takeaway: string;
  pillar_mix: { pillar: string; actual: number; target: number; count: number }[];
  top_posts: Ranked[]; by_channel: Group[]; by_pillar: Group[];
  subscribers: { ts: string; value: number }[];
  members?: MemberInfo | null;
}
interface MemberInfo { value: number | null; last_member_sync_at: string | null; cached?: boolean; error?: string }
const NAMES: Record<string, string> = { link_click: "link clicks", clicked: "email clicks", opened: "opens", delivered: "delivered", bounced: "bounced", reactions: "reactions", views: "views", likes: "likes", comments: "comments", shares: "shares" };
const one = (v: number, name: string) => `${v} ${v === 1 && !["delivered", "bounced"].includes(name) ? name.replace(/s$/, "") : name}`;
const describe = (m: Record<string, number>) => Object.entries(m).filter(([k]) => NAMES[k]).map(([k, v]) => one(v, NAMES[k])).join(" · ") || "no activity yet";
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export function Insights({ data }: { data: InsightData }) {
  const t = data.totals;
  const [live, setLive] = useState<MemberInfo | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [wait, setWait] = useState(0); // seconds left before the next manual refresh
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  const info = live ?? data.members ?? null;
  const refresh = async () => { setRefreshing(true); try { setLive(await api<MemberInfo>("/telegram/members/refresh", { method: "POST", body: {} })); } finally { setRefreshing(false); setWait(30); } };
  const members = info?.value != null ? { ts: info.last_member_sync_at ?? "", value: info.value } : data.subscribers.at(-1);
  // compare with the newest reading that is at least a week older, else the first one
  const weekAgo = members && ([...data.subscribers].reverse().find((s) => +new Date(members.ts) - +new Date(s.ts) >= 7 * 86400000) ?? data.subscribers[0]);
  const change = members && weekAgo && weekAgo.ts !== members.ts ? members.value - weekAgo.value : null;

  return (
    <div className="space-y-4">
      <p className="alert alert-warn font-medium">{data.takeaway}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Published" value={data.counts.published ?? 0} note={`${data.counts.scheduled ?? 0} scheduled`} />
        <div className="rounded-xl border bg-white p-3">
          <div className="text-xs text-stone-500">Telegram members</div>
          <div className="text-2xl font-bold">{members?.value ?? "–"}</div>
          <div className="text-xs text-stone-500">{!members ? "No reading yet" : `${change === null ? "First reading" : `${change >= 0 ? "+" : ""}${change} since ${shortDay(weekAgo!.ts)}`} · updated ${info?.last_member_sync_at ? new Date(info.last_member_sync_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : shortDay(members.ts)} IST`}</div>
          <button className="btn-secondary mt-2 !px-2 !py-1 !text-xs" disabled={refreshing || wait > 0} onClick={refresh}>{refreshing ? <><span className="spinner" aria-hidden="true" />Refreshing metrics…</> : wait > 0 ? `Refresh again in ${wait}s` : "Refresh metrics"}</button>
          {live?.cached && !live.error && <div className="mt-1 text-xs text-stone-500">Already up to date (checked under a minute ago).</div>}
          {live?.error && <div role="alert" className="mt-1 text-xs text-red-700">Telegram did not answer; showing the last saved number.</div>}
          <div className="mt-1 text-[11px] leading-tight text-stone-400">Total from Telegram&apos;s member count: includes admins and the bot.</div>
        </div>
        <Stat label="Link clicks" value={t.link_click ?? 0} note="all channels" />
        <Stat label="Telegram reactions" value={t.reactions ?? 0} note="updated every few minutes" />
        <Stat label="Email opened" value={t.opened ?? 0} note={`${t.delivered ?? 0} delivered · approximate`} />
        <Stat label="Email clicks" value={t.clicked ?? 0} note={`${t.bounced ?? 0} bounced`} />
        <Stat label="LinkedIn likes + comments" value={(t.likes ?? 0) + (t.comments ?? 0)} note="typed in by you" />
        <Stat label="Failed or missed" value={(data.counts.failed ?? 0) + (data.counts.missed ?? 0)} note="see the publish log" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Ranking title="Best by channel" groups={data.by_channel} label={(n) => CHANNELS[n as Channel]?.label ?? n} />
        <Ranking title="Best by content pillar" groups={data.by_pillar} label={(n) => n} />
      </div>

      <div className="rounded-xl border bg-white p-3">
        <h3 className="mb-2 text-sm font-semibold">Top posts</h3>
        {data.top_posts.length === 0 && <p className="text-xs text-stone-500">Publish a post to see how it does.</p>}
        <ul className="space-y-1 text-sm">
          {data.top_posts.map((p) => (
            <li key={p.id} className="flex flex-wrap gap-2"><ChannelLogo channel={p.channel} /><span className="min-w-0 flex-1 truncate">{p.subject ?? p.body}</span>
              <span className="text-xs text-stone-600">{describe(p.metrics)}</span></li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl border bg-white p-3">
        <h3 className="mb-2 text-sm font-semibold">Published mix against goal</h3>
        {data.pillar_mix.map((m) => (
          <div key={m.pillar} className="mb-2 text-sm">
            <div className="flex justify-between gap-2"><span>{m.pillar}</span><span className="text-xs text-stone-500">{m.count} post{m.count === 1 ? "" : "s"} · {Math.round(m.actual * 100)}% (goal {Math.round(m.target * 100)}%)</span></div>
            <div className="relative h-2 rounded bg-stone-100"><div className="h-2 rounded bg-brand" style={{ width: `${m.actual * 100}%` }} />
              <div className="absolute -top-0.5 h-3 w-0.5 bg-stone-800" style={{ left: `${m.target * 100}%` }} title="goal" /></div>
          </div>
        ))}
        <p className="text-xs text-stone-500">The dark line marks the goal.</p>
      </div>
      <p className="text-xs text-stone-500">Posts are ranked by a score: 3 per click, 2 per reaction, like, comment or share, 1 per email open. Views are not counted.</p>
    </div>
  );
}

function Ranking({ title, groups, label }: { title: string; groups: Group[]; label: (name: string) => string }) {
  const max = Math.max(1, ...groups.map((g) => g.average));
  return (
    <div className="rounded-xl border bg-white p-3 text-sm">
      <h3 className="mb-2 font-semibold">{title}</h3>
      {groups.length === 0 && <p className="text-xs text-stone-500">Nothing published yet.</p>}
      {groups.map((g) => (
        <div key={g.name} className="mb-2">
          <div className="flex justify-between gap-2"><span>{label(g.name)}</span><span className="text-xs text-stone-500">average score {g.average} · {g.posts} post{g.posts === 1 ? "" : "s"}</span></div>
          <div className="h-2 rounded bg-stone-100"><div className="h-2 rounded bg-brand" style={{ width: `${(g.average / max) * 100}%` }} /></div>
          {g.best && <p className="truncate text-xs text-stone-500">Best: {g.best.subject ?? g.best.body}</p>}
        </div>
      ))}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number | string; note: string }) {
  return <div className="rounded-xl border bg-white p-3"><div className="text-xs text-stone-500">{label}</div><div className="text-2xl font-bold">{value}</div><div className="text-xs text-stone-500">{note}</div></div>;
}
