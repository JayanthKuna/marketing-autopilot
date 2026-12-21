"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsModal } from "./SettingsModal";

const LINKS = [["/reviewer", "Reviewer guide"], ["/calendar", "Calendar"], ["/studio", "Studio"], ["/activity", "Activity & Insights"], ["/audience", "Email seed list"]];

export function Nav() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (path === "/login") return null;
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2 sm:px-6">
        <Link href="/reviewer" aria-label="Millet Mama home" className="shrink-0"><Image src="/logo-small.png" alt="Millet Mama" width={450} height={344} className="h-10 w-auto" priority /></Link>
        <div className="ml-auto flex shrink-0 gap-1 text-sm">
          <button onClick={() => setOpen(true)} className="rounded-lg px-3 py-1.5 text-stone-700 hover:bg-stone-100">Settings</button>
          <button onClick={async () => { await fetch("/api/login", { method: "DELETE" }); router.push("/login"); }} className="rounded-lg px-3 py-1.5 text-stone-500 hover:bg-stone-100">Log out</button>
        </div>
      </div>
      {/* The tab bar scrolls sideways on a phone instead of wrapping into a mess. */}
      <nav aria-label="Main" className="mx-auto max-w-6xl overflow-x-auto px-4 sm:px-6">
        <ul className="flex min-w-max gap-1">
          {LINKS.map(([href, label]) => {
            const on = path === href;
            return (
              <li key={href}>
                <Link href={href} aria-current={on ? "page" : undefined}
                  className={`block border-b-2 px-3 py-2 text-sm ${on ? "border-brand font-semibold text-brand" : "border-transparent text-stone-600 hover:text-stone-900"}`}>{label}</Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {open && <SettingsModal onClose={() => setOpen(false)} />}
    </header>
  );
}
