// Public short link used in every post: /r/{code}. It asks the backend to count the click, then sends the reader to the shop.
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const base = (process.env.BACKEND_URL ?? "").replace(/\/+$/, "");
  const fallback = new URL("/shop", req.url);
  try {
    // redirect: "manual" so we read the backend's Location (shop URL + UTM tags) instead of following it.
    const r = await fetch(`${base}/r/${encodeURIComponent(code)}`, {
      redirect: "manual",
      headers: { "user-agent": req.headers.get("user-agent") ?? "" }, // the backend skips link-preview bots by user agent
      cache: "no-store",
    });
    const to = r.headers.get("location");
    if (to) return NextResponse.redirect(to, 302);
  } catch { /* backend asleep or unreachable: the reader still reaches the shop */ }
  return NextResponse.redirect(fallback, 302);
}
