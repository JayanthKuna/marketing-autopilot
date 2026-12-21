"use client";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { hasImage } from "@/lib/channels";
import type { Post } from "@/types";
import { ImageEditor } from "./ImageEditor";

/** Everything to do with a draft's picture. */
export function ImagePanel({ post, locked, onChange }: { post: Post; locked: boolean; onChange: (p: Post) => void }) {
  const [source, setSource] = useState<string | null>(null); // picture open in the editor
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const picture = hasImage(post) ? post.image_url! : null;

  async function run(label: string, fn: () => Promise<Post>) {
    setBusy(label); setErr("");
    try { onChange(await fn()); setSource(null); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  }
  function pick(f?: File) {
    if (!f) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return setErr("Choose a JPEG, PNG or WebP picture");
    const reader = new FileReader();
    reader.onload = () => { setErr(""); setSource(reader.result as string); };
    reader.readAsDataURL(f);
  }
  const make = (kind: "photo" | "infographic") => {
    let prompt: string | null = null;
    if (kind === "photo") {
      prompt = window.prompt("Describe the photo you want", post.image_prompt ?? "");
      if (!prompt) return;
    }
    run(kind === "photo" ? "Making a photo…" : "Drawing the infographic…", () => api<Post>(`/posts/${post.id}/image/make`, { body: { kind, prompt } }));
  };

  return (
    <div className="space-y-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {picture && <a href={picture} target="_blank" rel="noreferrer"><img src={picture} alt="Post picture" className="max-h-64 rounded-lg border" /></a>}
      {!locked && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-stone-500">Picture</span>
          <button className="chip" disabled={!!busy} onClick={() => file.current?.click()}>{picture ? "Replace" : "Upload"}</button>
          {picture && <button className="chip" disabled={!!busy} onClick={() => setSource(picture)}>Edit</button>}
          <button className="chip" disabled={!!busy} onClick={() => make("photo")}>AI photo</button>
          <button className="chip" disabled={!!busy} onClick={() => make("infographic")}>Infographic</button>
          {picture && <button className="chip" disabled={!!busy} onClick={() => run("Removing…", () => api<Post>(`/posts/${post.id}/image`, { method: "DELETE" }))}>Remove</button>}
          {busy && <span role="status" className="inline-flex items-center gap-1.5 text-xs text-stone-600"><span className="spinner" aria-hidden="true" />{busy.replace("Making a photo…", "Generating image…").replace("Drawing the infographic…", "Generating image…")}</span>}
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      )}
      {err && <p role="alert" className="alert alert-error text-xs">{err}</p>}
      {source && <ImageEditor source={source} saving={!!busy} error={err} onClose={() => setSource(null)}
        onSave={(data, caption) => run("Saving…", () => api<Post>(`/posts/${post.id}/image`, { body: { data, caption, consent: true } }))} />}
    </div>
  );
}
