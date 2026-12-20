"use client";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { CHANNELS, hasImage } from "@/lib/channels";
import { fmtDateTime, inMinutes, istInputToIso, toIstInput, tomorrowAt } from "@/lib/time";
import type { Post } from "@/types";
import { GuardrailPanel } from "./GuardrailPanel";
import { StatusBadge } from "./StatusBadge";

const LOCKED = ["publishing", "published"];

export function PostEditor({ post: initial, onChange }: { post: Post; onChange?: (p: Post | null) => void }) {
  const [post, setPost] = useState<Post>(initial);
  const [subject, setSubject] = useState(initial.subject ?? "");
  const [body, setBody] = useState(initial.body);
  const [tags, setTags] = useState((initial.hashtags ?? []).join(" "));
  const [when, setWhen] = useState(initial.scheduled_at ? toIstInput(initial.scheduled_at) : toIstInput(inMinutes(10)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const locked = LOCKED.includes(post.status);
  const dirty = body !== post.body || subject !== (post.subject ?? "") || tags !== (post.hashtags ?? []).join(" ");
  const blocked = post.guardrail_report && !post.guardrail_report.ok;

  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true); setErr(null);
    try { return await fn(); }
    catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        const hard = (e.detail as { hard?: { rule: string; match: string }[] })?.hard ?? [];
        setErr("Blocked by brand rules: " + hard.map((h) => `${h.rule} “${h.match}”`).join(", "));
        const fresh = await api<Post>(`/posts/${post.id}`).catch(() => null);
        if (fresh) setPost(fresh);
      } else setErr((e as Error).message);
    } finally { setBusy(false); }
  }
  const update = (p: Post) => { setPost(p); onChange?.(p); };
  const save = () => run(async () => {
    update(await api<Post>(`/posts/${post.id}`, { method: "PATCH", body: { subject: subject || null, body, hashtags: tags.split(/\s+/).filter(Boolean) } }));
  });
  const act = (path: string, body?: unknown) => run(async () => update(await api<Post>(`/posts/${post.id}/${path}`, { method: "POST", body: body ?? {} })));
  const schedule = () => act("schedule", { scheduled_at: istInputToIso(when) });
  const del = () => run(async () => { await api(`/posts/${post.id}`, { method: "DELETE" }); onChange?.(null); });

  const limit = CHANNELS[post.channel].limit;
  const words = body.replace(/https?:\/\/\S+/g, "").split(/\s+/).filter(Boolean).length;
  const publishNow = () => {
    if (post.channel === "linkedin" && !window.confirm("This publishes to the connected LinkedIn profile now. Continue?")) return;
    act("publish-now");
  };
  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-stone-800 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-white">{post.channel}</span>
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

      {hasImage(post) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.image_url!} alt="Post picture" className="max-h-56 rounded-lg border" />
      )}
      {post.image_prompt && post.image_mode !== "none" && (
        <details className="rounded bg-stone-50 p-2 text-xs text-stone-600">
          <summary className="cursor-pointer font-medium">{post.image_mode === "prompt_only" ? "Image brief for the designer" : "Image prompt used"}</summary>
          <p className="mt-1">{post.image_prompt}</p>
          <button className="mt-1 text-indigo-700 underline" onClick={() => navigator.clipboard.writeText(post.image_prompt ?? "")}>Copy</button>
        </details>
      )}

      <GuardrailPanel report={post.guardrail_report} />
      {post.last_error && <div className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">{post.last_error}</div>}
      {err && <div className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">{err}</div>}

      {!locked && (
        <div className="space-y-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="rounded border border-stone-300 px-2 py-1 text-sm" />
            <span className="text-xs text-stone-500">IST</span>
            <button className="chip" onClick={() => setWhen(toIstInput(inMinutes(10)))}>in 10 min</button>
            <button className="chip" onClick={() => setWhen(toIstInput(tomorrowAt(9)))}>tomorrow 9am</button>
            <button className="chip" onClick={() => setWhen(toIstInput(tomorrowAt(18)))}>tomorrow 6pm</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {dirty && <button className="btn-secondary" disabled={busy} onClick={save}>Save edits</button>}
            {post.status === "draft" && <button className="btn-secondary" disabled={busy || dirty || !!blocked} onClick={() => act("approve")}>Approve</button>}
            <button className="btn-primary" disabled={busy || dirty || !!blocked} onClick={schedule}>
              {post.status === "scheduled" ? "Reschedule" : "Approve & schedule"}
            </button>
            <button className="btn-secondary" disabled={busy || dirty || !!blocked} onClick={publishNow}>Publish now</button>
            {["failed", "missed", "needs_review"].includes(post.status) && <button className="btn-secondary" disabled={busy} onClick={() => act("retry")}>Retry</button>}
            {post.status === "needs_review" && <button className="btn-secondary" disabled={busy} onClick={() => act("mark-published")}>Mark published</button>}
            <button className="ml-auto text-sm text-red-700 hover:underline" disabled={busy} onClick={del}>Delete</button>
          </div>
          {dirty && <p className="text-xs text-stone-500">Save your edits to re-run the brand check before approving.</p>}
        </div>
      )}
    </div>
  );
}
