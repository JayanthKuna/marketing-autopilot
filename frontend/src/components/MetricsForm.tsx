"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface Data { metrics: Record<string, number>; manual: string[] }
const AUTO: Record<string, string> = { link_click: "Link clicks", reactions: "Reactions", delivered: "Delivered", opened: "Opened", clicked: "Email clicks", bounced: "Bounced" };

/** What a published post has earned, plus a form for numbers that cannot be fetched. */
export function MetricsForm({ postId }: { postId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  useEffect(() => { api<Data>(`/posts/${postId}/metrics`).then(setData).catch((e) => setNote(e.message)); }, [postId]);
  if (!data) return note ? <p role="alert" className="alert alert-error text-xs">{note}</p> : <div className="skeleton h-12" role="status" aria-label="Loading numbers" />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(typed).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)]));
    try { setData(await api<Data>(`/posts/${postId}/metrics`, { body })); setTyped({}); setNote("Saved"); }
    catch (err) { setNote((err as Error).message); }
  }
  const automatic = Object.entries(data.metrics).filter(([k]) => AUTO[k]);

  return (
    <div className="space-y-2 rounded-lg bg-stone-50 p-2 text-xs">
      <p>{automatic.length ? automatic.map(([k, v]) => `${AUTO[k]}: ${v}`).join(" · ") : "No clicks or reactions recorded yet."}</p>
      {data.manual.length > 0 && (
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          {data.manual.map((k) => (
            <label key={k} className="capitalize">{k}
              <input type="number" min={0} inputMode="numeric" value={typed[k] ?? ""} placeholder={String(data.metrics[k] ?? "–")}
                onChange={(e) => { setTyped({ ...typed, [k]: e.target.value }); setNote(""); }} className="mt-0.5 block w-20 rounded border bg-white px-1.5 py-1" />
            </label>
          ))}
          <button className="btn-secondary" disabled={!Object.values(typed).some((v) => v !== "")}>Save numbers</button>
          <span className="w-full text-stone-500">Copy these from the platform. {note}</span>
        </form>
      )}
    </div>
  );
}
