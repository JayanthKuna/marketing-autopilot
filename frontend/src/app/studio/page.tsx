"use client";
import { useEffect, useState } from "react";
import { PostEditor } from "@/components/PostEditor";
import { api } from "@/lib/api";
import type { Channel, ImageMode, Pillar, Post, Topic } from "@/types";

const IMAGE_MODES: { v: ImageMode; label: string; hint: string }[] = [
  { v: "none", label: "No image", hint: "Text only" },
  { v: "generate", label: "Generate AI image", hint: "A free AI picture; it falls back to a designer brief if unavailable" },
  { v: "prompt_only", label: "Prompt for designer", hint: "Writes an image brief, no picture" },
];

export default function Studio() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [topicId, setTopicId] = useState("");
  const [custom, setCustom] = useState("");
  const [pillar, setPillar] = useState("");
  const [channels, setChannels] = useState<Channel[]>(["telegram", "email"]);
  const [imageMode, setImageMode] = useState<ImageMode>("none");
  const [drafts, setDrafts] = useState<Post[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { api<Topic[]>("/topics").then(setTopics); api<Pillar[]>("/pillars").then((p) => { setPillars(p); setPillar(p[0]?.pillar ?? ""); }); }, []);
  const toggle = (c: Channel) => setChannels((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
  const usingCustom = custom.trim().length > 0;
  const ready = channels.length > 0 && (usingCustom ? !!pillar : !!topicId);

  async function generate() {
    setBusy(true); setErr(""); setDrafts([]);
    try {
      const body = usingCustom ? { topic_text: custom, pillar, channels, image_mode: imageMode } : { topic_id: topicId, channels, image_mode: imageMode };
      setDrafts(await api<Post[]>("/generate", { body }));
      if (usingCustom) { setCustom(""); api<Topic[]>("/topics").then(setTopics); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Studio</h1>
      <div className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">Pick a topic
            <select value={topicId} onChange={(e) => { setTopicId(e.target.value); setCustom(""); }} className="mt-1 w-full rounded border px-2 py-2">
              <option value="">Choose a topic...</option>
              {pillars.map((p) => (
                <optgroup key={p.pillar} label={p.pillar}>
                  {topics.filter((t) => t.pillar === p.pillar).map((t) => <option key={t.id} value={t.id}>{t.topic}{t.times_used ? ` (used ${t.times_used}x)` : ""}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="text-sm">…or add your own topic
            <div className="mt-1 flex gap-2">
              <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. Why our chips are baked" className="min-w-0 flex-1 rounded border px-2 py-2" />
              <select value={pillar} onChange={(e) => setPillar(e.target.value)} className="rounded border px-2">{pillars.map((p) => <option key={p.pillar}>{p.pillar}</option>)}</select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-8 text-sm">
          <div>
            <div className="mb-1 font-medium">Channels</div>
            {(["telegram", "email"] as Channel[]).map((c) => (
              <label key={c} className="mr-4 inline-flex items-center gap-1.5"><input type="checkbox" checked={channels.includes(c)} onChange={() => toggle(c)} />{c === "telegram" ? "Telegram" : "Email newsletter"}</label>
            ))}
          </div>
          <div>
            <div className="mb-1 font-medium">Image</div>
            <div className="inline-flex overflow-hidden rounded-lg border border-stone-300">
              {IMAGE_MODES.map((m) => (
                <button key={m.v} title={m.hint} onClick={() => setImageMode(m.v)}
                  className={`px-3 py-1.5 text-sm ${imageMode === m.v ? "bg-amber-700 text-white" : "bg-white hover:bg-stone-50"}`}>{m.label}</button>
              ))}
            </div>
            <div className="mt-1 text-xs text-stone-500">{IMAGE_MODES.find((m) => m.v === imageMode)?.hint}</div>
          </div>
        </div>
        <button className="btn-primary" disabled={!ready || busy} onClick={generate}>{busy ? "Writing... (up to a minute)" : "Generate"}</button>
        {err && <p className="text-sm text-red-700">{err}</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {drafts.map((p) => (
          <div key={p.id} className="space-y-2">
            {p.image_note && <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-800">{p.image_note}</p>}
            <PostEditor post={p} />
          </div>
        ))}
      </div>
      {drafts.length > 0 && <p className="text-sm text-stone-500">Scheduled posts appear on the Calendar. You can close this tab after scheduling: publishing runs on the server.</p>}
    </div>
  );
}
