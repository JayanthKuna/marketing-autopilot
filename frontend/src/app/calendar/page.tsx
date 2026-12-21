"use client";
import { ChannelLogo } from "@/components/ChannelLogo";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MonthGlance } from "@/components/MonthGlance";
import { PostCard } from "@/components/PostCard";
import { PostEditor } from "@/components/PostEditor";
import { StatusBadge } from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { CHANNEL_COLOR, CHANNEL_IDS, CHANNELS } from "@/lib/channels";
import { fmtTime, istDay } from "@/lib/time";
import { SlotCard } from "@/components/SlotCard";
import type { Channel, Post, Slot, Status } from "@/types";

type View = "month" | "week" | "list";
interface Campaign { date: string; channel: Channel | null; label: string }

const DOT: Record<Status, string> = {
  draft: "border-stone-400 bg-stone-100", approved: "border-sky-400 bg-sky-50", scheduled: "border-indigo-400 bg-indigo-50",
  publishing: "border-amber-400 bg-amber-50", published: "border-emerald-500 bg-emerald-50", failed: "border-red-500 bg-red-50",
  needs_review: "border-orange-500 bg-orange-50", missed: "border-red-500 bg-red-50",
};

// The page is pre-built ahead of time, so anything depending on today's date must render in the browser only.
const subscribe = () => () => {};
export default function CalendarPage() {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <Calendar /> : <p className="text-sm text-stone-500">Loading the calendar…</p>;
}

function Calendar() {
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [focus, setFocus] = useState(() => new Date()); // the day the week view is built around
  const [posts, setPosts] = useState<Post[]>([]);
  const [unscheduled, setUnscheduled] = useState<Post[]>([]);
  const [open, setOpen] = useState<Post | null>(null);
  const [card, setCard] = useState<Post | null>(null);
  const [view, setView] = useState<View>("month");
  const [hidden, setHidden] = useState<Channel[]>([]);
  const [status, setStatus] = useState("");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  // campaign markers are optional: ignore a failed load
  useEffect(() => { api<Campaign[]>("/campaigns").then(setCampaigns).catch(() => {}); }, []);
  const [weeks, setWeeks] = useState(2);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [planning, setPlanning] = useState(false);
  const [msg, setMsg] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const gridStart = useMemo(() => { const d = new Date(cursor); d.setDate(1 - ((d.getDay() + 6) % 7)); return d; }, [cursor]);
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => { const d = new Date(gridStart); d.setDate(d.getDate() + i); return d; }), [gridStart]);

  const load = useCallback(async () => {
    const start = new Date(gridStart.getTime() - 86400000).toISOString();
    const end = new Date(gridStart.getTime() + 43 * 86400000).toISOString();
    try {
      const [p, u] = await Promise.all([api<Post[]>(`/posts?start=${start}&end=${end}`), api<Post[]>("/posts/unscheduled")]);
      setPosts(p); setUnscheduled(u); setLoaded(true); setRefresh((n) => n + 1);
    } catch (e) { setMsg(`Could not load the calendar: ${(e as Error).message}`); return; }
    setSlots(await api<Slot[]>(`/slots?start=${start.slice(0, 10)}&end=${end.slice(0, 10)}`).catch(() => []));
  }, [gridStart]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const byDay = useMemo(() => {
    const m: Record<string, Post[]> = {};
    for (const p of posts)
      if (p.scheduled_at && !hidden.includes(p.channel) && (!status || p.status === status)) (m[istDay(p.scheduled_at)] ||= []).push(p);
    return m;
  }, [posts, hidden, status]);

  const today = istDay(new Date());
  const needsReview = [...unscheduled.filter((p) => p.status === "draft"), ...posts.filter((p) => p.status === "draft")];
  const todays = byDay[today] ?? [];

  const shownSlots = slots.filter((s) => !hidden.includes(s.channel) && !status);
  // Week view shows the week holding today, or the first week of another month.
  const now = new Date();
  const sameMonth = (d: Date) => d.getMonth() === cursor.getMonth() && d.getFullYear() === cursor.getFullYear();
  const anchor = sameMonth(focus) ? focus : cursor;
  const anchorIndex = days.findIndex((d) => d.toDateString() === anchor.toDateString());
  const weekStart = Math.max(0, anchorIndex - (anchorIndex % 7));
  const shownDays = view === "week" ? days.slice(weekStart, weekStart + 7)
    : view === "list" ? days.filter((d) => {
      const k = d.toLocaleDateString("en-CA");
      return d.getMonth() === cursor.getMonth() && (byDay[k] || shownSlots.some((s) => s.slot_date === k) || campaigns.some((c) => c.date === k));
    })
    : days;

  const firstOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
  const isCurrent = view === "week" ? shownDays[0] && shownDays.some((d) => d.toDateString() === now.toDateString()) : sameMonth(now);
  function step(dir: 1 | -1) { // month view moves a month, week view moves a week
    if (view === "week") { const f = new Date(anchor); f.setDate(f.getDate() + 7 * dir); setFocus(f); setCursor(firstOf(f)); }
    else { const m = new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1); setCursor(m); setFocus(m); }
  }
  const unit = view === "week" ? "week" : "month";
  const weekLabel = view === "week" && shownDays.length ? `${shownDays[0].toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${shownDays[6].toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "";

  async function plan() {
    setPlanning(true); setMsg("Suggesting posts...");
    try { const r = await api<{ created: number }>("/plan", { body: { weeks } }); setMsg(`Added ${r.created} suggestions. Drafts for the next 3 days are being written and will appear shortly.`); await load(); }
    catch (e) { setMsg((e as Error).message); } finally { setPlanning(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1>{cursor.toLocaleString("en-IN", { month: "long", year: "numeric" })}</h1>
        {weekLabel && <span className="text-sm text-stone-500">Week of {weekLabel}</span>}
        <div className="inline-flex overflow-hidden rounded-lg border border-stone-300 bg-white" role="group" aria-label="Calendar navigation">
          <button className="px-3 py-1.5 text-sm hover:bg-stone-50" aria-label={`Previous ${unit}`} title={`Previous ${unit}`} onClick={() => step(-1)}>← <span className="hidden sm:inline">Prev</span></button>
          <button className="border-x border-stone-300 px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:text-stone-400" disabled={!!isCurrent} title={`Jump to this ${unit}`}
            onClick={() => { const d = new Date(); setCursor(firstOf(d)); setFocus(d); }}>Today</button>
          <button className="px-3 py-1.5 text-sm hover:bg-stone-50" aria-label={`Next ${unit}`} title={`Next ${unit}`} onClick={() => step(1)}><span className="hidden sm:inline">Next</span> →</button>
        </div>
        <div className="ml-auto flex items-center gap-2 text-sm">
          <select value={weeks} onChange={(e) => setWeeks(+e.target.value)} className="rounded border px-2 py-1.5">
            {[1, 2, 4].map((w) => <option key={w} value={w}>next {w} week{w > 1 ? "s" : ""}</option>)}
          </select>
          <button className="btn-primary" disabled={planning} onClick={plan}>{planning ? <><span className="spinner" aria-hidden="true" />Suggesting posts…</> : "✨ Suggest posts"}</button>
        </div>
      </div>
      {msg && <p role="status" className="alert alert-info">{msg}</p>}
      {!loaded && !msg && <div role="status" className="space-y-2"><p className="text-sm text-stone-600"><span className="spinner mr-1.5" aria-hidden="true" />Loading the calendar… the server can take a minute to wake up.</p><div className="skeleton h-40" /></div>}
      <MonthGlance month={`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`} refresh={refresh} />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Strip title={`Today (${todays.length})`} posts={todays} onOpen={setCard} empty="Nothing scheduled today" />
        <Strip title={`Needs your review (${needsReview.length})`} posts={needsReview} onOpen={setCard} empty="All caught up" />
        <Strip title="Failed or missed" posts={posts.filter((p) => ["failed", "missed", "needs_review"].includes(p.status))} onOpen={setCard} empty="No problems 🎉" />
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div className="inline-flex overflow-hidden rounded-lg border border-stone-300">
          {(["month", "week", "list"] as View[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`px-3 py-1.5 capitalize ${view === v ? "bg-amber-700 text-white" : "bg-white"}`}>{v}</button>)}
        </div>
        {CHANNEL_IDS.map((c) => (
          <button key={c} aria-pressed={!hidden.includes(c)} onClick={() => setHidden((h) => (h.includes(c) ? h.filter((x) => x !== c) : [...h, c]))}
            className={`chip flex items-center gap-1.5 ${hidden.includes(c) ? "opacity-40" : ""}`}><span className={`h-2.5 w-2.5 rounded-full ${CHANNEL_COLOR[c]}`} />{CHANNELS[c].label}</button>
        ))}
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border px-2 py-1">
          <option value="">All statuses</option>
          {["draft", "scheduled", "published", "failed", "missed", "needs_review"].map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}
        </select>
        <span className="text-xs text-stone-500">Solid = post · dashed = suggestion</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        {view !== "list" && (
          <div className="grid min-w-[640px] grid-cols-7 border-b bg-stone-50 text-center text-xs font-medium text-stone-500">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}
          </div>
        )}
        <div className={view === "list" ? "divide-y" : "grid min-w-[640px] grid-cols-7"}>
          {view === "list" && shownDays.length === 0 && <p className="p-4 text-sm text-stone-500">Nothing this month with these filters.</p>}
          {shownDays.map((d) => {
            const key = d.toLocaleDateString("en-CA");
            const inMonth = view !== "month" || d.getMonth() === cursor.getMonth();
            const size = view === "list" ? "px-3 py-2" : `min-w-0 border-b border-r ${view === "week" ? "min-h-64" : "min-h-28"}`;
            return (
              <div key={key} className={`group p-1 ${size} ${inMonth ? "" : "bg-stone-50 text-stone-400"} ${key === today ? "bg-amber-50" : ""}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className={key === today ? "font-bold text-brand" : ""}>{view === "list" ? d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : d.getDate()}</span>
                  {key >= today && <Link href={`/studio?on=${key}`} aria-label={`New post on ${key}`} title="New post on this day" className="px-1 text-base leading-none text-stone-400 hover:text-amber-800 focus:opacity-100 group-hover:opacity-100 md:opacity-0">+</Link>}
                </div>
                {campaigns.filter((c) => c.date === key && !c.channel).map((c) => <div key={c.label} className="mt-1 rounded bg-rose-100 px-1 text-[11px] text-rose-800">🚀 {c.label}</div>)}
                {(byDay[key] ?? []).map((p) => (
                  <button key={p.id} onClick={() => setCard(p)} title={`${p.status.replace("_", " ")}: ${p.subject ?? p.body}`} className={`mt-1 flex w-full items-center gap-1 rounded border-l-4 px-1 py-0.5 text-left text-[11px] ${DOT[p.status]}`}>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${CHANNEL_COLOR[p.channel]}`} /><span className="truncate">{p.scheduled_at && fmtTime(p.scheduled_at)} {p.subject ?? p.body}</span>
                  </button>
                ))}
                {shownSlots.filter((x) => x.slot_date === key).map((x) => (
                  <button key={x.id} onClick={() => setSlot(x)} title={x.topic} className={`mt-1 flex w-full items-center gap-1 rounded border border-dashed px-1 py-0.5 text-left text-[11px] ${x.outside_best_channel ? "border-violet-400 text-violet-700" : "border-stone-400 text-stone-600"}`}>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${CHANNEL_COLOR[x.channel]}`} /><span className="truncate">{x.topic}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {unscheduled.length > 0 && <Strip title={`Drafts without a date (${unscheduled.length})`} posts={unscheduled} onOpen={setCard} empty="" />}

      {slot && <SlotCard slot={slot} onClose={() => setSlot(null)} onChanged={load} onWritten={(p) => { setSlot(null); setOpen(p); load(); }} />}
      {card && <PostCard post={card} onClose={() => setCard(null)} onChanged={load} onEdit={() => { setOpen(card); setCard(null); }} />}

      {open && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={() => { setOpen(null); load(); }}>
          <div className="h-full w-full max-w-xl overflow-y-auto bg-stone-50 p-4" onClick={(e) => e.stopPropagation()}>
            <button className="mb-2 text-sm text-stone-600" onClick={() => { setOpen(null); load(); }}>← Close</button>
            <PostEditor key={open.id} post={open} onChange={(p) => { if (!p) { setOpen(null); } load(); }} />
          </div>
        </div>
      )}
    </div>
  );
}

function Strip({ title, posts, onOpen, empty }: { title: string; posts: Post[]; onOpen: (p: Post) => void; empty: string }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {posts.length === 0 && empty && <p className="text-xs text-stone-500">{empty}</p>}
      <ul className="space-y-1">
        {posts.slice(0, 6).map((p) => (
          <li key={p.id}>
            <button onClick={() => onOpen(p)} className="flex w-full items-center gap-2 text-left text-sm hover:bg-stone-50">
              <ChannelLogo channel={p.channel} size={14} />
              <span className="flex-1 truncate">{p.subject ?? p.body}</span>
              <StatusBadge status={p.status} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
