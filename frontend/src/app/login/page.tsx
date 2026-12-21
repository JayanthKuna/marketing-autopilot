"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function Login() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const router = useRouter();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) { router.push("/reviewer"); router.refresh(); } else setErr("Wrong password");
  }
  return (
    <form onSubmit={submit} className="card mx-auto mt-12 max-w-sm space-y-3 p-6 sm:mt-24">
      <Image src="/logo-small.png" alt="Millet Mama" width={450} height={344} className="mx-auto h-28 w-auto" priority />
      <h1 className="text-center text-lg font-bold text-stone-700">Marketing Autopilot</h1>
      <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" className="w-full rounded border px-3 py-2" />
      {err && <p role="alert" className="alert alert-error">{err}. Try again.</p>}
      <button className="btn-primary w-full">Sign in</button>
    </form>
  );
}
