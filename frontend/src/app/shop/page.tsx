import { headers } from "next/headers";
import { loadShop } from "@/lib/shop-data";
import { ShopClient } from "./ShopClient";

// Posts link to /shop?r=CODE. The code is reported to the backend so the click is counted; the reader just sees the shop.
async function countClick(code: string) {
  const base = (process.env.BACKEND_URL ?? "").replace(/\/+$/, "");
  if (!base || !/^[\w-]{3,32}$/.test(code)) return;
  try {
    const ua = (await headers()).get("user-agent") ?? ""; // the backend skips link-preview bots by user agent
    await fetch(`${base}/r/${encodeURIComponent(code)}`, {
      redirect: "manual", headers: { "user-agent": ua }, cache: "no-store", signal: AbortSignal.timeout(8000),
    });
  } catch { /* backend asleep: the shop still opens */ }
}

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ r?: string | string[] }> }) {
  const r = (await searchParams).r;
  const code = Array.isArray(r) ? r[0] : r;
  if (code) await countClick(code);
  return <ShopClient data={loadShop()} />;
}
