"use client";
import { ChannelLogo, ChannelTag } from "@/components/ChannelLogo";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Channel } from "@/types";

interface Month {
  channels: { channel: Channel; target: number; published: number; planned: number; suggested: number }[];
  pillars: { pillar: string; actual: number; target: number }[];
  gaps: string[]; drafts: number; problems: number;
  top: { id: string; channel: Channel; title: string; score: number }[];
}
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** "YYYY-MM": planned against target, what is missing and what did best. */
export function MonthGlance({ month, refresh }: { month: string; refresh: number }) {
  const [data, setData] = useState<Month | null>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => { api<Month>(`/month?month=${month}`).then(setData).catch(() => setData(null)); }, [month, refresh]);
  if (!data) return null;

  return (
    <section aria-label="Month at a glance" className="rounded-xl border border-stone-200 bg-white p-3 text-sm">
      <button className="flex w-full items-center justify-between font-semibold" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>Month at a glance</span>
        <span className="text-xs font-normal text-stone-500">{data.drafts} to review · {data.problems} problem{data.problems === 1 ? "" : "s"} · {open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-4">
            {data.channels.map((c) => (
              <div key={c.channel}>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5"><ChannelTag channel={c.channel} /><span className="text-xs text-stone-500">{c.published} published · {c.planned} planned · goal {c.target}</span></div>
                <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-stone-100" title={`${c.published} published, ${c.planned} planned, ${c.suggested} suggested`}>
                  <div className="bg-brand" style={{ width: `${Math.min(100, (c.published / (c.target || 1)) * 100)}%` }} />
                  <div className="bg-amber-300" style={{ width: `${Math.min(100, (c.planned / (c.target || 1)) * 100)}%` }} />
                </div>
              </div>
            ))}
            <p className="pt-1 text-xs text-stone-500">Dark = published, light = planned.</p>
          </div>
          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-stone-500">Pillar mix (goal)</h3>
            {data.pillars.map((p) => (
              <div key={p.pillar} className="flex justify-between gap-2"><span>{p.pillar}</span><span className="text-xs text-stone-500">{Math.round(p.actual * 100)}% ({Math.round(p.target * 100)}%)</span></div>
            ))}
          </div>
          <div className="space-y-2">
            <div>
              <h3 className="text-xs font-semibold text-stone-500">Empty days ahead</h3>
              <p>{data.gaps.length ? `${data.gaps.slice(0, 4).map(day).join(", ")}${data.gaps.length > 4 ? ` +${data.gaps.length - 4} more` : ""}` : "None"}</p>
              {data.gaps.length > 0 && <p className="text-xs text-stone-500">Use Suggest posts to fill them.</p>}
            </div>
            <div>
              <h3 className="text-xs font-semibold text-stone-500">Top posts</h3>
              {data.top.length === 0 && <p className="text-xs text-stone-500">Appears once published posts get clicks or reactions.</p>}
              <ol className="list-decimal pl-4">{data.top.map((p) => <li key={p.id} className="truncate"><ChannelLogo channel={p.channel} size={14} /> {p.title}</li>)}</ol>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
