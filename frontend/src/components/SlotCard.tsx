"use client";
import { ChannelLogo } from "./ChannelLogo";
import { useState } from "react";
import { api } from "@/lib/api";
import { CHANNELS } from "@/lib/channels";
import { fmtDateTime } from "@/lib/time";
import type { Post, Slot } from "@/types";
import { useEscape } from "@/lib/useEscape";

export function SlotCard({ slot, onClose, onChanged, onWritten }: { slot: Slot; onClose: () => void; onChanged: () => void; onWritten: (p: Post) => void }) {
  useEscape(onClose);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name); setErr("");
    try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  const write = () => run("write", async () => onWritten(await api<Post>(`/slots/${slot.id}/write`, { method: "POST", body: {} })));
  const change = (path: "swap" | "skip") => run(path, async () => { await api(`/slots/${slot.id}/${path}`, { method: "POST", body: {} }); onChanged(); onClose(); });

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div role="dialog" aria-label="Suggested post" className="w-full max-w-md rounded-xl bg-white p-5 text-sm shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between text-xs text-stone-500">
          <span className="inline-flex items-center gap-1.5"><ChannelLogo channel={slot.channel} />{CHANNELS[slot.channel].label} · {fmtDateTime(slot.when)} IST</span>
          <button aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <h3 className="mt-2 text-base font-semibold">{slot.topic}</h3>
        <p className="text-stone-500">{slot.pillar}</p>
        {slot.outside_best_channel && (
          <p className="mt-2 rounded border border-violet-200 bg-violet-50 p-2 text-violet-800">
            Outside best channel: {slot.pillar} is not listed for {CHANNELS[slot.channel].label}. Offered to cover its share; it is only written if you choose to.
          </p>
        )}
        {err && <p role="alert" className="alert alert-error mt-2">{err}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!!busy} onClick={write}>{busy === "write" ? "Writing…" : "Write this post"}</button>
          <button className="btn-secondary" disabled={!!busy} onClick={() => change("swap")}>{slot.outside_best_channel ? "Use a listed pillar" : "Another topic"}</button>
          <button className="ml-auto text-red-700 hover:underline" disabled={!!busy} onClick={() => change("skip")}>Skip</button>
        </div>
      </div>
    </div>
  );
}
