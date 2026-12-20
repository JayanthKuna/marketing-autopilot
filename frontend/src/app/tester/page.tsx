"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

interface Info { telegram_url: string | null; telegram_qr: string | null; linkedin_url: string | null; simulate: string | null }
const MODES = [["transient", "Server error (retries, then succeeds)"], ["permanent", "Revoked token (fails and alerts)"]];

export default function Tester() {
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => { api<Info>("/tester").then(setInfo).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  const arm = (mode: string | null) => api("/tester/simulate", { body: { mode } }).then(load).catch((e) => setErr(e.message));

  return (
    <div className="max-w-2xl space-y-4 text-sm">
      <h1 className="text-xl font-bold">Tester guide</h1>
      {err && <p className="text-red-700">{err}</p>}

      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-stone-200 bg-white p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {info?.telegram_qr && <img src={info.telegram_qr} alt="QR code for the Telegram channel" className="h-32 w-32" />}
        <div className="space-y-2">
          <h2 className="font-semibold">1. Join the test Telegram channel</h2>
          {info?.telegram_url
            ? <a className="btn-primary inline-block" href={info.telegram_url} target="_blank" rel="noreferrer">Join channel</a>
            : <p className="text-stone-500">{info ? "No channel link available. Set TELEGRAM_CHANNEL_INVITE_URL on the server." : "Loading…"}</p>}
          <p className="text-stone-500">Joining is enough. Posts appear there from the bot; you do not need to message it.</p>
        </div>
      </section>

      <section className="space-y-1 rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="font-semibold">2. Try the flow</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Add your email in <Link className="underline" href="/audience">Audience</Link> (5 places).</li>
          <li>In the <Link className="underline" href="/studio">Studio</Link>, add your own topic and generate for two channels.</li>
          <li>Approve and schedule both for 10 minutes later, then close the browser.</li>
          <li>Check Telegram and your inbox, then <Link className="underline" href="/activity">Activity</Link>.</li>
          <li>Type a health claim such as &quot;good for your heart&quot; into a draft and try to approve it.</li>
        </ol>
        <p className="text-stone-500">LinkedIn posts go to a real personal profile{info?.linkedin_url && <> (<a className="underline" href={info.linkedin_url} target="_blank" rel="noreferrer">view it</a>)</>}, visible to its connections only.</p>
      </section>

      <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="font-semibold">3. See what happens when publishing fails</h2>
        <p className="text-stone-500">Arms a pretend failure for the next post that is sent, on any channel. It switches itself off after one use.</p>
        <div className="flex flex-wrap gap-2">
          {MODES.map(([mode, label]) => <button key={mode} className={info?.simulate === mode ? "btn-primary" : "btn-secondary"} onClick={() => arm(info?.simulate === mode ? null : mode)}>{label}</button>)}
        </div>
        <p role="status">{info?.simulate ? "Armed. Now schedule or publish a post, then watch Activity and the red banner. Press the button again to cancel." : "Off."}</p>
      </section>
    </div>
  );
}
