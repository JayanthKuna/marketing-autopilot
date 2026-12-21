"use client";
import { ChannelLogo } from "@/components/ChannelLogo";
import { useEffect, useState } from "react";
import { PostEditor } from "@/components/PostEditor";
import { api } from "@/lib/api";
import { CHANNEL_IDS, CHANNELS } from "@/lib/channels";
import type { Channel, ImageMode, Pillar, Post, Topic } from "@/types";

type ImageType = "none" | "photo" | "infographic";
type ImageOutput = "image" | "prompt";
const IMAGE_TYPES: { v: ImageType; label: string; hint: string }[] = [
  { v: "none", label: "No image", hint: "Text only" },
  { v: "photo", label: "AI photo", hint: "A photorealistic picture of the food" },
  { v: "infographic", label: "Infographic", hint: "A title and key points drawn from the post, with exact, rule-checked text" },
];
const OUTPUTS: Record<Exclude<ImageType, "none">, Record<ImageOutput, { label: string; hint: string }>> = {
  photo: { image: { label: "Generate image", hint: "The AI draws the photo now. If it is unavailable you get a designer brief instead." },
           prompt: { label: "Generate prompt", hint: "No picture is made. You get a written photo brief to give a designer or paste into an AI tool." } },
  infographic: { image: { label: "Generate image", hint: "The app draws the infographic now from the post's key points." },
                 prompt: { label: "Generate prompt", hint: "No picture is made. You get a written infographic brief (title, key points, layout) for a designer." } },
};
const toImageMode = (t: ImageType, o: ImageOutput): ImageMode => t === "none" ? "none" : o === "prompt" ? "prompt_only" : t === "photo" ? "generate" : "infographic";

export default function Studio() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [topicId, setTopicId] = useState("");
  const [custom, setCustom] = useState("");
  const [own, setOwn] = useState(false);
  const [notes, setNotes] = useState("");
  const [pillar, setPillar] = useState("");
  const [channels, setChannels] = useState<Channel[]>(["telegram", "email"]);
  const [imageType, setImageType] = useState<ImageType>("none");
  const [imageOutput, setImageOutput] = useState<ImageOutput>("image");
  const imageMode = toImageMode(imageType, imageOutput);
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
      const body = usingCustom ? { topic_text: custom, pillar, channels, image_mode: imageMode, image_kind: imageType === "infographic" ? "infographic" : "photo", notes } : { topic_id: topicId, channels, image_mode: imageMode, image_kind: imageType === "infographic" ? "infographic" : "photo", notes };
      setDrafts(await api<Post[]>("/generate", { body }));
      if (usingCustom) { setCustom(""); setOwn(false); api<Topic[]>("/topics").then(setTopics); }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1>Studio</h1>
        <p className="max-w-2xl text-sm text-stone-600">Add your own topic and generate for two or three channels. Channels matching your chosen topic are selected automatically, and you can adjust them if needed. Press Generate once and wait; it can take up to a minute.</p>
      </div>
      {defaultWhen && <p className="text-sm text-stone-600">Drafts will be offered for {defaultWhen.slice(0, 10)} at 10:00 IST.</p>}
      <div className="card space-y-4">
        <div className="max-w-xl space-y-3">
          <label className="block text-sm font-medium">Topic
            <select value={topicId} onChange={(e) => { setTopicId(e.target.value); setOwn(false); setCustom(""); recommend(topics.find((t) => t.id === e.target.value)?.pillar); }} className="mt-1 w-full rounded-lg border px-2.5 py-2 font-normal">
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

        <div className="grid gap-6 text-sm sm:grid-cols-2">
          <div>
            <div className="mb-1 font-medium">Channels <span className="font-normal text-stone-500">(pick at least one)</span></div>
            {CHANNEL_IDS.map((c) => (
              <label key={c} className="mr-4 inline-flex min-h-9 items-center gap-1.5"><input type="checkbox" className="h-4 w-4 accent-[var(--color-brand)]" checked={channels.includes(c)} onChange={() => toggle(c)} /><ChannelLogo channel={c} />{CHANNELS[c].label}</label>
            ))}
          </div>
          <div>
            <div className="mb-1 font-medium">Image</div>
            <div className="flex flex-wrap overflow-hidden rounded-lg border border-stone-300 sm:inline-flex">
              {IMAGE_TYPES.map((m) => (
                <button key={m.v} title={m.hint} aria-pressed={imageType === m.v} onClick={() => setImageType(m.v)}
                  className={`min-h-9 flex-1 px-3 py-1.5 text-sm sm:flex-none ${imageType === m.v ? "bg-brand text-white" : "bg-white hover:bg-stone-50"}`}>{m.label}</button>
              ))}
            </div>
            {imageType !== "none" && (
              <label className="mt-2 block text-sm"><span className="block">What should it make?</span>
                <select value={imageOutput} onChange={(e) => setImageOutput(e.target.value as ImageOutput)} className="mt-1 w-full max-w-xs rounded border px-2 py-1.5">
                  {(["image", "prompt"] as ImageOutput[]).map((o) => <option key={o} value={o}>{OUTPUTS[imageType][o].label}</option>)}
                </select>
              </label>
            )}
            <div className="mt-1 text-xs text-stone-500">{imageType === "none" ? IMAGE_TYPES[0].hint : OUTPUTS[imageType][imageOutput].hint}</div>
          </div>
        </div>
        {offChannel.length > 0 && activePillar && (
          <p role="status" className="alert alert-warn">
            Heads up: {activePillar.pillar} content is better posted on {names(activePillar.channels)}. You can still generate for {names(offChannel)}; it will be written without a sales push.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary w-full sm:w-auto" disabled={!ready || busy} onClick={generate}>{busy ? <><span className="spinner" aria-hidden="true" />Generating draft…</> : "Generate"}</button>
          {busy && <span role="status" className="text-sm text-stone-600">Writing{imageMode !== "none" ? ", then making the picture" : ""}. This can take up to a minute. Please don&apos;t press again.</span>}
          {!busy && !ready && <span className="text-sm text-stone-500">{usingCustom || own ? "Type your topic and pick a pillar to continue." : "Choose a topic, or create your own, to continue."}</span>}
        </div>
        {err && <p role="alert" className="alert alert-error">{err} Try again in a minute, or pick fewer channels.</p>}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {drafts.map((p) => (
          <div key={p.id} className="space-y-2">
            {p.image_note && <p className="alert alert-warn">{p.image_note}</p>}
            <PostEditor post={p} defaultWhen={defaultWhen} />
          </div>
        ))}
      </div>
      {busy && drafts.length === 0 && <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-hidden="true"><div className="skeleton h-72" /><div className="skeleton h-72" /></div>}
      {drafts.length > 0 && <p className="text-sm text-stone-500">Scheduled posts appear on the Calendar. You can close this tab after scheduling: publishing runs on the server.</p>}
    </div>
  );
}
