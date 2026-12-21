"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { CHANNELS } from "@/lib/channels";
import { fmtDateTime } from "@/lib/time";
import type { Post } from "@/types";
import { MetricsForm } from "./MetricsForm";
import { PostPreview } from "./PostPreview";
import { StatusBadge } from "./StatusBadge";
import { useEscape } from "@/lib/useEscape";

/** Quick look from the calendar. Full editing opens from here. */
export function PostCard({ post, onClose, onEdit, onChanged }: { post: Post; onClose: () => void; onEdit: () => void; onChanged: () => void }) {
  useEscape(onClose);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const locked = post.status === "published" || post.status === "publishing";
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr("");
    try { await fn(); onChanged(); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div role="dialog" aria-label="Post details" className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl bg-white p-4 text-sm shadow-lg" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <b>{CHANNELS[post.channel].icon} {CHANNELS[post.channel].label}</b><StatusBadge status={post.status} />
          <button aria-label="Close" className="ml-auto" onClick={onClose}>✕</button>
        </div>
        <p className="text-xs text-stone-500">{post.published_at ? `Published ${fmtDateTime(post.published_at)}` : post.scheduled_at ? `Planned ${fmtDateTime(post.scheduled_at)} IST` : "No date yet"}{post.pillar && ` · ${post.pillar}`}</p>
        <PostPreview {...post} />
        {post.status === "published" && <MetricsForm postId={post.id} />}
        {post.last_error && <p className="rounded bg-red-50 p-2 text-red-800">{post.last_error}</p>}
        {post.guardrail_report?.ok === false && <p className="alert alert-error">Held by brand rules. Open Edit to fix it.</p>}
        {err && <p role="alert" className="alert alert-error">{err}</p>}
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {post.status === "draft" && <button className="btn-primary" disabled={busy || post.guardrail_report?.ok === false} onClick={() => act(() => api(`/posts/${post.id}/approve`, { method: "POST", body: {} }))}>Approve</button>}
          <button className="btn-secondary" onClick={onEdit}>{locked ? "Details" : "Edit"}</button>
          {!locked && <button className="ml-auto text-red-700 hover:underline" disabled={busy} onClick={() => { if (window.confirm("Delete this post?")) act(() => api(`/posts/${post.id}`, { method: "DELETE" })); }}>Delete</button>}
        </div>
      </div>
    </div>
  );
}
