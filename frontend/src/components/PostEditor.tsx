"use client";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { CHANNELS } from "@/lib/channels";
import { fmtDateTime, inMinutes, istInputToIso, toIstInput, tomorrowAt } from "@/lib/time";
import type { Flag, Post } from "@/types";
import { BlockedDialog } from "./BlockedDialog";
import { ImagePanel } from "./ImagePanel";
import { PostPreview } from "./PostPreview";
import { WheelPicker } from "./WheelPicker";
import { GuardrailPanel } from "./GuardrailPanel";
import { StatusBadge } from "./StatusBadge";

const MAX_REWRITES = 2;
const LOCKED = ["publishing", "published"];

export function PostEditor({ post: initial, onChange, defaultWhen }: { post: Post; onChange?: (p: Post | null) => void; defaultWhen?: string }) {
  const [post, setPost] = useState<Post>(initial);
  const [subject, setSubject] = useState(initial.subject ?? "");
  const [body, setBody] = useState(initial.body);
  const [tags, setTags] = useState((initial.hashtags ?? []).join(" "));
  const [when, setWhen] = useState(initial.scheduled_at ? toIstInput(initial.scheduled_at) : defaultWhen ?? toIstInput(inMinutes(10)));
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [doing, setDoing] = useState(""); // what the current action is, shown beside the buttons
  const [err, setErr] = useState<string | null>(null);

  const locked = LOCKED.includes(post.status);
  const dirty = body !== post.body || subject !== (post.subject ?? "") || tags !== (post.hashtags ?? []).join(" ");
  const [live, setLive] = useState<Flag[] | null>(null);
  const [popup, setPopup] = useState<Flag[] | null>(null);

  // Instant "never say" check while typing (rules only, nothing is saved).
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => {
      api<{ hard: Flag[] }>("/check-text", { body: { channel: post.channel, subject: subject || null, body, hashtags: tags.split(/\s+/).filter(Boolean) } })
        .then((r) => setLive(r.hard)).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [dirty, subject, body, tags, post.channel]);

  const flags = dirty ? live ?? [] : post.guardrail_report?.hard ?? [];

  async function run<T>(fn: () => Promise<T>, label = "Working…"): Promise<T | undefined> {
    setBusy(true); setErr(null); setDoing(label);
    try { return await fn(); }
    catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        setPopup((e.detail as { hard?: Flag[] })?.hard ?? []);
        const fresh = await api<Post>(`/posts/${post.id}`).catch(() => null);
        if (fresh) setPost(fresh);
      } else setErr((e as Error).message);
    } finally { setBusy(false); setDoing(""); }
  }
  const update = (p: Post) => { setPost(p); onChange?.(p); };
  const persist = async () => {
    const saved = await api<Post>(`/posts/${post.id}`, { method: "PATCH", body: { subject: subject || null, body, hashtags: tags.split(/\s+/).filter(Boolean) } });
    update(saved);
    return saved;
  };
  const save = () => run(persist, "Saving edits…");
  // Approve / schedule / publish: hold back anything that breaks the rules, saving unsaved edits first.
  const release = (path: string, payload?: unknown) => {
    if (flags.length) return setPopup(flags);
    return run(async () => {
      if (dirty) {
        const saved = await persist();
        if (!saved.guardrail_report?.ok) return setPopup(saved.guardrail_report?.hard ?? []);
      }
      update(await api<Post>(`/posts/${post.id}/${path}`, { method: "POST", body: payload ?? {} }));
    }, path === "schedule" ? "Checking guardrails, then scheduling…" : path === "publish-now" ? "Checking guardrails, then publishing…" : "Checking guardrails, then approving…");
  };
  // Each post gets 2 AI rewrites (protects the shared Gemini quota). Counted in this browser, so it survives a reload.
  const [used, setUsed] = useState(0);
  const key = `mm-rewrites-${post.id}`;
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setUsed(Number(localStorage.getItem(key) ?? 0)); }, [key]);
  const left = Math.max(0, MAX_REWRITES - used);
  const rewrite = (action: "fix" | "shorter" | "cheekier") => left === 0 ? setErr("You've used both AI rewrites for this post. Edit the text by hand.") : run(async () => {
    if (dirty) await persist();
    const next = await api<Post>(`/posts/${post.id}/rewrite`, { body: { action } });
    localStorage.setItem(key, String(used + 1)); setUsed(used + 1);
    update(next);
    setBody(next.body); setSubject(next.subject ?? ""); setTags((next.hashtags ?? []).join(" "));
  }, "Rewriting the draft…");
  const act = (path: string, body?: unknown) => run(async () => update(await api<Post>(`/posts/${post.id}/${path}`, { method: "POST", body: body ?? {} })), path === "retry" ? "Retrying…" : "Updating…");
  const schedule = () => release("schedule", { scheduled_at: istInputToIso(when) });
  const del = () => run(async () => { await api(`/posts/${post.id}`, { method: "DELETE" }); onChange?.(null); }, "Deleting…");

  const limit = CHANNELS[post.channel].limit;
  const words = body.replace(/https?:\/\/\S+/g, "").split(/\s+/).filter(Boolean).length;
  const publishNow = () => {
    if (post.channel === "linkedin" && !window.confirm("This publishes to the connected LinkedIn profile now. Continue?")) return;
    release("publish-now");
  };
  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-stone-800 px-2 py-0.5 text-xs font-semibold text-white">{CHANNELS[post.channel].label}</span>
        <StatusBadge status={post.status} />
        {post.auto_approved && <span className="rounded bg-violet-100 px-2 py-0.5 text-xs text-violet-800">auto-approved</span>}
        {post.pillar && <span className="text-xs text-stone-500">{post.pillar}</span>}
        {post.scheduled_at && <span className="ml-auto text-xs text-stone-600">⏱ {fmtDateTime(post.scheduled_at)} IST</span>}
      </div>

      {post.channel === "email" && (
        <div>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={locked} placeholder="Subject"
            className="w-full rounded border border-stone-300 px-3 py-2 text-sm font-medium" />
          <div className={`mt-0.5 text-right text-xs ${subject.length > 49 ? "text-red-600" : "text-stone-500"}`}>subject {subject.length}/49</div>
        </div>
      )}
      <div>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={locked} rows={post.channel === "telegram" ? 6 : 12}
          className="w-full rounded border border-stone-300 px-3 py-2 text-sm leading-relaxed" />
        <div className={`text-right text-xs ${body.length > limit ? "text-amber-600" : "text-stone-500"}`}>{post.channel === "linkedin" && `${words} words (aim 120–250) · `}{body.length}/{limit} characters</div>
      </div>
      {post.channel !== "email" && (
        <input value={tags} onChange={(e) => setTags(e.target.value)} disabled={locked} placeholder="#hashtags (max 3)"
          className="w-full rounded border border-stone-300 px-3 py-1.5 text-sm" />
      )}

      <ImagePanel post={post} locked={locked} onChange={update} />
      <button className="text-xs text-indigo-700 underline" onClick={() => setPreview(!preview)}>{preview ? "Hide preview" : "Show channel preview"}</button>
      {preview && <PostPreview {...post} body={body} subject={subject} hashtags={tags.split(/\s+/).filter(Boolean)} />}
      {post.image_prompt && post.image_mode !== "none" && (
        <details className="rounded bg-stone-50 p-2 text-xs text-stone-600">
          <summary className="cursor-pointer font-medium">{post.image_mode === "prompt_only" ? "Image brief for the designer" : "Image prompt used"}</summary>
          <p className="mt-1">{post.image_prompt}</p>
          <button className="mt-1 text-indigo-700 underline" onClick={() => navigator.clipboard.writeText(post.image_prompt ?? "")}>Copy</button>
        </details>
      )}

      {dirty && flags.length > 0 && (
        <div className="alert alert-error">
          Never say: {flags.map((f, i) => <mark key={i} className="mr-1 bg-red-200">{f.match || f.rule}</mark>)}
        </div>
      )}
      {!locked && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-stone-500">Ask AI to</span>
          <button className="chip" disabled={busy || left === 0} onClick={() => rewrite("fix")}>Fix issues</button>
          <button className="chip" disabled={busy || left === 0} onClick={() => rewrite("shorter")}>Shorten</button>
          <button className="chip" disabled={busy || left === 0} onClick={() => rewrite("cheekier")}>Make cheekier</button>
          {busy ? <span role="status" className="inline-flex items-center gap-1.5 text-xs text-stone-600"><span className="spinner" aria-hidden="true" />{doing}</span> : <span className="text-xs text-stone-500">{left === 0 ? "No AI rewrites left for this post" : `${left} AI rewrite${left === 1 ? "" : "s"} left`}</span>}
        </div>
      )}
      {!dirty && <GuardrailPanel report={post.guardrail_report} />}
      {popup && <BlockedDialog flags={popup} text={`${subject}\n${body}`} onClose={() => setPopup(null)} onFix={() => { setPopup(null); rewrite("fix"); }} />}
      {post.last_error && <div className="alert alert-error"><b>Last attempt failed.</b> {post.last_error} Use Retry below once it is fixed.</div>}
      {err && <div role="alert" className="alert alert-error">{err}</div>}

      {!locked && (
        <div className="space-y-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-secondary" aria-expanded={picking} onClick={() => setPicking(!picking)}>🕒 {fmtDateTime(istInputToIso(when))} IST</button>
            <button className="chip" onClick={() => setWhen(toIstInput(inMinutes(10)))}>in 10 min</button>
            <button className="chip" onClick={() => setWhen(toIstInput(tomorrowAt(9)))}>tomorrow 9am</button>
            <button className="chip" onClick={() => setWhen(toIstInput(tomorrowAt(18)))}>tomorrow 6pm</button>
          </div>
          {picking && <WheelPicker value={when} onChange={setWhen} />}
          <div className="flex flex-wrap gap-2 [&>button]:max-sm:flex-1">
            {dirty && <button className="btn-secondary" disabled={busy} onClick={save}>Save edits</button>}
            {post.status === "draft" && <button className="btn-secondary" disabled={busy} onClick={() => release("approve")}>Approve</button>}
            <button className="btn-primary" disabled={busy} onClick={schedule}>
              {busy && doing.includes("scheduling") ? "Scheduling…" : post.status === "scheduled" ? "Reschedule" : "Approve & schedule"}
            </button>
            <button className="btn-secondary" disabled={busy} onClick={publishNow}>Publish now</button>
            {["failed", "missed", "needs_review"].includes(post.status) && <button className="btn-secondary" disabled={busy} onClick={() => act("retry")}>Retry</button>}
            {post.status === "needs_review" && <button className="btn-secondary" disabled={busy} onClick={() => act("mark-published")}>Mark published</button>}
            <button className="ml-auto text-sm text-red-700 hover:underline" disabled={busy} onClick={del}>Delete</button>
          </div>
          {busy && <p role="status" className="text-xs text-stone-600">{doing} Buttons are paused until this finishes.</p>}
          {dirty && <p className="text-xs text-stone-500">Unsaved edits are saved and checked again when you approve or publish.</p>}
        </div>
      )}
    </div>
  );
}
