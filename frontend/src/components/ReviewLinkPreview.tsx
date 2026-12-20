"use client";
import { useState } from "react";

/** Interface preview only: nothing is sent, saved or verified, and the post stays held. See BUILD_LOG.md. */
export function ReviewLinkPreview() {
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    let ok = false;
    try { ok = new URL(link.trim()).protocol === "https:"; } catch {}
    setNote(ok
      ? "Verification is not connected in this test build, so this post stays held. Reword it in the brand's own voice to publish."
      : "Paste a full link that starts with https://");
  }

  return (
    <form onSubmit={submit} className="mt-3 rounded-lg border border-dashed border-stone-300 p-3">
      <label className="block font-medium">Is this a real review? <span className="rounded bg-stone-200 px-1.5 py-0.5 text-xs font-normal">Preview, not active</span>
        <input value={link} onChange={(e) => { setLink(e.target.value); setNote(""); }} placeholder="Link to the review (Google Reviews, marketplace…)" className="mt-2 w-full rounded border px-2 py-1.5 font-normal" />
      </label>
      <button className="btn-secondary mt-2" disabled={!link.trim()}>Verify link</button>
      {note && <p role="status" className="mt-2 text-xs text-amber-800">{note}</p>}
    </form>
  );
}
