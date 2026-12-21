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
    <form onSubmit={submit} className="mx-auto mt-24 max-w-sm space-y-3 rounded-xl border bg-white p-6 shadow-sm">
      <Image src="/logo-small.png" alt="Millet Mama" width={450} height={344} className="mx-auto h-28 w-auto" priority />
      <h1 className="text-center text-lg font-bold text-stone-700">Marketing Autopilot</h1>
      <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" className="w-full rounded border px-3 py-2" />
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button className="btn-primary w-full">Sign in</button>
    </form>
  );
}
