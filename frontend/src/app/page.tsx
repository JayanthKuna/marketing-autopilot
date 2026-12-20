"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PostEditor } from "@/components/PostEditor";
import { StatusBadge } from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { CHANNELS } from "@/lib/channels";
import { fmtTime, istDay } from "@/lib/time";
import { SlotCard } from "@/components/SlotCard";
import type { Post, Slot, Status } from "@/types";

const DOT: Record<Status, string> = {
  draft: "border-stone-400 bg-stone-100", approved: "border-sky-400 bg-sky-50", scheduled: "border-indigo-400 bg-indigo-50",
  publishing: "border-amber-400 bg-amber-50", published: "border-emerald-500 bg-emerald-50", failed: "border-red-500 bg-red-50",
  needs_review: "border-orange-500 bg-orange-50", missed: "border-red-500 bg-red-50",
};

export default function Calendar() {
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [posts, setPosts] = useState<Post[]>([]);
  const [unscheduled, setUnscheduled] = useState<Post[]>([]);
  const [open, setOpen] = useState<Post | null>(null);
  const [weeks, setWeeks] = useState(2);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [planning, setPlanning] = useState(false);
  const [msg, setMsg] = useState("");

  const gridStart = useMemo(() => { const d = new Date(cursor); d.setDate(1 - ((d.getDay() + 6) % 7)); return d; }, [cursor]);
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => { const d = new Date(gridStart); d.setDate(d.getDate() + i); return d; }), [gridStart]);

  const load = useCallback(async () => {
    const start = new Date(gridStart.getTime() - 86400000).toISOString();
    const end = new Date(gridStart.getTime() + 43 * 86400000).toISOString();
    const [p, u] = await Promise.all([api<Post[]>(`/posts?start=${start}&end=${end}`), api<Post[]>("/posts/unscheduled")]);
    setPosts(p); setUnscheduled(u);
    setSlots(await api<Slot[]>(`/slots?start=${start.slice(0, 10)}&end=${end.slice(0, 10)}`).catch(() => []));
  }, [gridStart]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const byDay = useMemo(() => {
    const m: Record<string, Post[]> = {};
    for (const p of posts) if (p.scheduled_at) (m[istDay(p.scheduled_at)] ||= []).push(p);
    return m;
  }, [posts]);

  const today = istDay(new Date());
  const needsReview = [...unscheduled.filter((p) => p.status === "draft"), ...posts.filter((p) => p.status === "draft")];
  const todays = byDay[today] ?? [];

  async function plan() {
    setPlanning(true); setMsg("Suggesting posts...");
    try { const r = await api<{ created: number }>("/plan", { body: { weeks } }); setMsg(`Added ${r.created} suggestions. Drafts for the next 3 days are being written and will appear shortly.`); await load(); }
    catch (e) { setMsg((e as Error).message); } finally { setPlanning(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{cursor.toLocaleString("en-IN", { month: "long", year: "numeric" })}</h1>
        <button className="btn-secondary" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>←</button>
        <button className="btn-secondary" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</button>
        <button className="btn-secondary" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>→</button>
        <div className="ml-auto flex items-center gap-2 text-sm">
          <select value={weeks} onChange={(e) => setWeeks(+e.target.value)} className="rounded border px-2 py-1.5">
            {[1, 2, 4].map((w) => <option key={w} value={w}>next {w} week{w > 1 ? "s" : ""}</option>)}
          </select>
          <button className="btn-primary" disabled={planning} onClick={plan}>✨ Suggest posts</button>
        </div>
      </div>
      {msg && <p className="text-sm text-stone-600">{msg}</p>}

      <div className="grid gap-3 md:grid-cols-3">
        <Strip title={`Today (${todays.length})`} posts={todays} onOpen={setOpen} empty="Nothing scheduled today" />
        <Strip title={`Needs your review (${needsReview.length})`} posts={needsReview} onOpen={setOpen} empty="All caught up" />
        <Strip title="Failed or missed" posts={posts.filter((p) => ["failed", "missed", "needs_review"].includes(p.status))} onOpen={setOpen} empty="No problems 🎉" />
      </div>

      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <div className="grid grid-cols-7 border-b bg-stone-50 text-center text-xs font-medium text-stone-500">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const key = d.toLocaleDateString("en-CA");
            const items = byDay[key] ?? [];
            const inMonth = d.getMonth() === cursor.getMonth();
            return (
              <div key={key} className={`min-h-24 border-b border-r p-1 ${inMonth ? "" : "bg-stone-50 text-stone-400"} ${key === today ? "bg-amber-50" : ""}`}>
                <div className="text-xs">{d.getDate()}</div>
                {items.map((p) => (
                  <button key={p.id} onClick={() => setOpen(p)} className={`mt-1 block w-full truncate rounded border-l-4 px-1 py-0.5 text-left text-[11px] ${DOT[p.status]}`}>
                    {CHANNELS[p.channel].icon} {p.scheduled_at && fmtTime(p.scheduled_at)} {p.subject ?? p.body.slice(0, 20)}
                  </button>
                ))}
                {slots.filter((s) => s.slot_date === key).map((s) => (
                  <button key={s.id} onClick={() => setSlot(s)} title={s.topic}
                    className={`mt-1 block w-full truncate rounded border border-dashed px-1 py-0.5 text-left text-[11px] ${s.outside_best_channel ? "border-violet-400 text-violet-700" : "border-stone-400 text-stone-600"}`}>
                    {CHANNELS[s.channel].icon} + {s.topic}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {unscheduled.length > 0 && <Strip title={`Drafts without a date (${unscheduled.length})`} posts={unscheduled} onOpen={setOpen} empty="" />}

      {slot && <SlotCard slot={slot} onClose={() => setSlot(null)} onChanged={load} onWritten={(p) => { setSlot(null); setOpen(p); load(); }} />}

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
              <span>{CHANNELS[p.channel].icon}</span>
              <span className="flex-1 truncate">{p.subject ?? p.body}</span>
              <StatusBadge status={p.status} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
