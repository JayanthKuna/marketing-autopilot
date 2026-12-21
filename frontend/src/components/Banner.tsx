"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { StatusInfo } from "@/types";

export function Banner() {
  const [info, setInfo] = useState<StatusInfo | null>(null);
  const onLogin = usePathname() === "/login";
  useEffect(() => {
    if (onLogin) return; // not signed in yet: asking for status would bounce back to /login forever
    const load = () => api<StatusInfo>("/status").then(setInfo).catch(() => {}); // the alert banner is optional: stay quiet if the server is asleep
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [onLogin]);
  if (onLogin || !info) return null;
  const n = info.problems.length;
  return (
    <>
      {n > 0 && (
        <div className="bg-red-600 px-4 py-2 text-sm text-white">
          ⚠ {n} post{n > 1 ? "s" : ""} need{n === 1 ? "s" : ""} attention ({info.problems.map((p) => `${p.channel}: ${p.status.replace("_", " ")}`).join(", ")}).{" "}
          <Link href="/activity" className="underline">Open Activity</Link>
        </div>
      )}
    </>
  );
}
