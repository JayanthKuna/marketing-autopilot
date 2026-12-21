"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

interface Info { telegram_url: string | null; telegram_qr: string | null; linkedin_url: string | null; linkedin_visibility?: string; simulate: string | null }
const MODES = [["transient", "Server error (retries, then succeeds)"], ["permanent", "Revoked token (fails and alerts)"]];

export default function Reviewer() {
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => { api<Info>("/reviewer").then(setInfo).catch((e) => setErr(e.message === "Not Found" ? "The server did not answer with the guide details. It may still be starting, or it needs the latest update." : e.message)); }, []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  const arm = (mode: string | null) => api("/reviewer/simulate", { body: { mode } }).then(load).catch((e) => setErr(e.message));

  const isPublic = info?.linkedin_visibility === "PUBLIC";
  const card = "card space-y-2";
  const status: [string, string, string][] = [
    ["Email", "Ready: sends to your seed list", "bg-emerald-100 text-emerald-800"],
    ["Telegram", !info ? "Checking…" : info.telegram_url ? "Ready: channel link set" : "Not set up: no channel link", !info ? "bg-stone-200 text-stone-700" : info.telegram_url ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"],
    ["LinkedIn", !info ? "Checking…" : isPublic ? "Ready: posts are public" : "Connections only: posts are hidden from you", !info ? "bg-stone-200 text-stone-700" : isPublic ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"],
  ];
  return (
    <div className="max-w-2xl space-y-4 text-sm">
      <div>
        <h1>Reviewer guide</h1>
        <p className="text-stone-600">Millet Mama Autopilot plans, writes and publishes posts to Telegram, LinkedIn and email. Follow these four steps to try it end to end.</p>
      </div>
      {err && <p role="alert" className="alert alert-error">{err}</p>}
      <ul className="grid gap-2 sm:grid-cols-3" aria-label="Channel status">
        {status.map(([name, text, cls]) => (
          <li key={name} className="card !p-3"><div className="font-semibold">{name}</div><span className={`badge mt-1 ${cls}`}>{text}</span></li>
        ))}
      </ul>

      <section className={card}>
        <h2 className="font-semibold">1. Open the channels so you can see the posts</h2>
        <div className="flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {info?.telegram_qr && <img src={info.telegram_qr} alt="QR code for the Telegram channel" className="h-32 w-32" />}
          <div className="space-y-1">
            <h3 className="font-medium">Telegram</h3>
            {info?.telegram_url
              ? <a className="btn-primary inline-block" href={info.telegram_url} target="_blank" rel="noreferrer">Join channel</a>
              : <p className="text-stone-500">{info ? "No channel link is set on the server yet." : "Loading…"}</p>}
            <p className="text-stone-500">Joining is enough. Posts arrive from the bot, so you do not need to message it.</p>
          </div>
        </div>
        <div className="space-y-1 border-t border-stone-200 pt-3">
          <h3 className="font-medium">LinkedIn</h3>
          {info?.linkedin_url
            ? <a className="btn-secondary inline-block" href={info.linkedin_url} target="_blank" rel="noreferrer">Open the LinkedIn profile</a>
            : <p className="text-stone-500">{info ? "No profile link is set on the server yet." : "Loading…"}</p>}
          <p className={isPublic ? "text-emerald-800" : "text-amber-900"}>
            {info ? (isPublic ? "New LinkedIn posts are public, so anyone with the link can open them." : "New LinkedIn posts are visible to connections only, so you will not see them yet.") : ""}
          </p>
          {!isPublic && <p className="text-stone-600">To make them public: open <b>Settings</b> (top right), find <b>LinkedIn profile</b>, and set <b>Who can see new LinkedIn posts</b> to <b>Anyone with the link</b>. Leave the connection as it is. This applies to posts published from then on.</p>}
        </div>
      </section>

      <section className={card}>
        <h2 className="font-semibold">2. Create, approve and publish a post</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Add your email in the <Link className="underline" href="/audience">Email seed list</Link> (10 emails).</li>
          <li>In the <Link className="underline" href="/studio">Studio</Link>, add your own topic and generate for two or three channels. Press Generate once and wait; it can take up to a minute.</li>
          <li>Edit the text if you like. Each post allows 2 AI rewrites; after that, edit by hand.</li>
          <li>Approve and schedule for about 10 minutes later. You can close the browser; the server publishes on time.</li>
          <li>Check Telegram, your inbox and LinkedIn, then open <Link className="underline" href="/activity">Activity</Link> to see each post&apos;s status.</li>
          <li>Try the safety check: type a health claim such as &quot;good for your heart&quot; into a draft and try to approve it. It should be blocked.</li>
        </ol>
        <p className="text-stone-500">The <Link className="underline" href="/calendar">Calendar</Link> shows everything planned by day, including campaign posts.</p>
      </section>

      <section className={card}>
        <h2 className="font-semibold">3. Check how the posts performed</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Open <Link className="underline" href="/activity">Activity &amp; Insights</Link>, then <b>Publish log</b>.</li>
          <li>On a published post, press <b>Numbers</b>. Link clicks, reactions and email delivered, opened, clicked and bounced fill in by themselves.</li>
          <li>Telegram and LinkedIn do not share their counts, so type them in: <b>views</b> for Telegram, and <b>views, likes, comments and shares</b> for LinkedIn. Copy them from the post on the platform, then press <b>Save numbers</b>.</li>
          <li>Open <b>What performed well</b> to see top posts and the published mix against the goal. It updates from the numbers you saved.</li>
        </ol>
      </section>

      <section className="space-y-2 rounded-xl border border-dashed border-amber-400 bg-amber-50/40 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">4. Failure simulator</h2>
          <span className="badge bg-amber-100 text-amber-900">Simulation mode</span>
        </div>
        <p className="text-stone-600">See retries and alerts safely. The next post that is sent, on any channel, pretends to fail instead of reaching the platform, so that post is not delivered. No tokens or accounts are touched, and it switches off after one use.</p>
        <div className="flex flex-wrap gap-2">
          {MODES.map(([mode, label]) => <button key={mode} className={info?.simulate === mode ? "btn-primary" : "btn-secondary"} onClick={() => arm(info?.simulate === mode ? null : mode)}>{label}</button>)}
        </div>
        <p role="status" className={info?.simulate ? "font-medium text-amber-900" : "text-stone-500"}>{info?.simulate ? "Simulation armed. Now schedule or publish a post, then watch Activity and the red banner. Press the button again to cancel." : "Simulation off. Posts are sent for real."}</p>
      </section>
    </div>
  );
}
