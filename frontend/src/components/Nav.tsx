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
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-stone-200 bg-white px-6 py-3">
      <Link href="/reviewer" aria-label="Millet Mama home"><Image src="/logo-small.png" alt="Millet Mama" width={450} height={344} className="h-11 w-auto" priority /></Link>
      <nav className="flex flex-wrap gap-4 text-sm">
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className={path === href ? "font-semibold text-amber-800 underline underline-offset-4" : "text-stone-600 hover:text-stone-900"}>{label}</Link>
        ))}
      </nav>
      <div className="ml-auto flex gap-3 text-sm">
        <button onClick={() => setOpen(true)} className="text-stone-600 hover:text-stone-900">Settings</button>
        <button onClick={async () => { await fetch("/api/login", { method: "DELETE" }); router.push("/login"); }} className="text-stone-500">Log out</button>
      </div>
      {open && <SettingsModal onClose={() => setOpen(false)} />}
    </header>
  );
}
