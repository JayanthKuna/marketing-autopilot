"use client";
import { useEffect, useState } from "react";
import { PostEditor } from "@/components/PostEditor";
import { api } from "@/lib/api";
import { CHANNEL_IDS, CHANNELS } from "@/lib/channels";
import type { Channel, ImageMode, Pillar, Post, Topic } from "@/types";

const IMAGE_MODES: { v: ImageMode; label: string; hint: string }[] = [
  { v: "none", label: "No image", hint: "Text only" },
  { v: "generate", label: "AI photo", hint: "A photorealistic AI picture; it falls back to a designer brief if unavailable" },
  { v: "infographic", label: "Infographic", hint: "A title and key points drawn from the post, with exact, rule-checked text" },
  { v: "prompt_only", label: "Prompt for designer", hint: "Writes an image brief, no picture" },
];

export default function Studio() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [topicId, setTopicId] = useState("");
  const [custom, setCustom] = useState("");
  const [own, setOwn] = useState(false);
  const [notes, setNotes] = useState("");
  const [pillar, setPillar] = useState("");
  const [channels, setChannels] = useState<Channel[]>(["telegram", "email"]);
  const [imageMode, setImageMode] = useState<ImageMode>("none");
  const [drafts, setDrafts] = useState<Post[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const [defaultWhen, setDefaultWhen] = useState<string>();
  useEffect(() => {
    const on = new URLSearchParams(window.location.search).get("on"); // "+" on a calendar day
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (on && /^\d{4}-\d{2}-\d{2}$/.test(on)) setDefaultWhen(`${on}T10:00`);
  }, []);
  useEffect(() => { api<Topic[]>("/topics").then(setTopics); api<Pillar[]>("/pillars").then((p) => { setPillars(p); setPillar(p[0]?.pillar ?? ""); }); }, []);
  const toggle = (c: Channel) => setChannels((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]));
  const usingCustom = custom.trim().length > 0;
  const names = (ids: Channel[]) => ids.map((c) => CHANNELS[c].label).join(", ");
  const activePillar = pillars.find((p) => p.pillar === (own ? pillar : topics.find((t) => t.id === topicId)?.pillar));
  const offChannel = activePillar ? channels.filter((c) => !activePillar.channels.includes(c)) : [];
  // Choosing a topic ticks the channels recommended for its pillar; the founder can still change them.
  const recommend = (name?: string) => { const found = pillars.find((p) => p.pillar === name); if (found) setChannels(found.channels); };
  const ready = channels.length > 0 && (usingCustom ? !!pillar : !!topicId);

  async function generate() {
    setBusy(true); setErr(""); setDrafts([]);
    try {
      const body = usingCustom ? { topic_text: custom, pillar, channels, image_mode: imageMode, notes } : { topic_id: topicId, channels, image_mode: imageMode, notes };
      setDrafts(await api<Post[]>("/generate", { body }));
      if (usingCustom) { setCustom(""); setOwn(false); api<Topic[]>("/topics").then(setTopics); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Studio</h1>
      {defaultWhen && <p className="text-sm text-stone-600">Drafts will be offered for {defaultWhen.slice(0, 10)} at 10:00 IST.</p>}
      <div className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
        <div className="max-w-xl space-y-3">
          <label className="block text-sm font-medium">Topic
            <select value={topicId} onChange={(e) => { setTopicId(e.target.value); setOwn(false); setCustom(""); recommend(topics.find((t) => t.id === e.target.value)?.pillar); }} className="mt-1 w-full rounded border px-2 py-2 font-normal">
              <option value="">Choose a topic...</option>
              {pillars.map((p) => (
                <optgroup key={p.pillar} label={`${p.pillar} (${names(p.channels)})`}>
                  {topics.filter((t) => t.pillar === p.pillar).map((t) => <option key={t.id} value={t.id}>{t.topic}{t.times_used ? ` (used ${t.times_used}x)` : ""}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <button type="button" aria-expanded={own} className="btn-secondary w-full" onClick={() => { setOwn(!own); setTopicId(""); setCustom(""); if (!own) recommend(pillar); }}>
            {own ? "× Use a listed topic instead" : "+ Create your own topic"}
          </button>
          {own && (
            <div className="space-y-2">
              <input autoFocus value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Your topic, e.g. Why our chips are baked" className="w-full rounded border px-2 py-2 text-sm" />
              <label className="block text-sm">Content pillar
                <select value={pillar} onChange={(e) => { setPillar(e.target.value); recommend(e.target.value); }} className="mt-1 w-full rounded border px-2 py-2">{pillars.map((p) => <option key={p.pillar} value={p.pillar}>{p.pillar} ({names(p.channels)})</option>)}</select>
              </label>
            </div>
          )}
          <label className="block text-sm font-medium">Anything only you know? <span className="font-normal text-stone-500">(optional)</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Real facts the AI may use: numbers, names, what happened" className="mt-1 w-full rounded border px-2 py-2 text-sm font-normal" />
          </label>
        </div>

        <div className="flex flex-wrap items-start gap-8 text-sm">
          <div>
            <div className="mb-1 font-medium">Channels</div>
            {CHANNEL_IDS.map((c) => (
              <label key={c} className="mr-4 inline-flex items-center gap-1.5"><input type="checkbox" checked={channels.includes(c)} onChange={() => toggle(c)} />{CHANNELS[c].label}</label>
            ))}
          </div>
          <div>
            <div className="mb-1 font-medium">Image</div>
            <div className="inline-flex flex-wrap overflow-hidden rounded-lg border border-stone-300">
              {IMAGE_MODES.map((m) => (
                <button key={m.v} title={m.hint} onClick={() => setImageMode(m.v)}
                  className={`px-3 py-1.5 text-sm ${imageMode === m.v ? "bg-amber-700 text-white" : "bg-white hover:bg-stone-50"}`}>{m.label}</button>
              ))}
            </div>
            <div className="mt-1 text-xs text-stone-500">{IMAGE_MODES.find((m) => m.v === imageMode)?.hint}</div>
          </div>
        </div>
        {offChannel.length > 0 && activePillar && (
          <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-800">
            Just a caution: {activePillar.pillar} content is better posted on {names(activePillar.channels)}. You can still generate for {names(offChannel)}; it will be written without a sales push.
          </p>
        )}
        <button className="btn-primary" disabled={!ready || busy} onClick={generate}>{busy ? "Writing... (up to a minute)" : "Generate"}</button>
        {err && <p className="text-sm text-red-700">{err}</p>}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {drafts.map((p) => (
          <div key={p.id} className="space-y-2">
            {p.image_note && <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-800">{p.image_note}</p>}
            <PostEditor post={p} defaultWhen={defaultWhen} />
          </div>
        ))}
      </div>
      {drafts.length > 0 && <p className="text-sm text-stone-500">Scheduled posts appear on the Calendar. You can close this tab after scheduling: publishing runs on the server.</p>}
    </div>
  );
}
