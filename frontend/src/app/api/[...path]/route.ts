// Server-side proxy: the browser never sees APP_API_KEY or the backend secrets.
import { NextRequest } from "next/server";

async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const base = (process.env.BACKEND_URL ?? "").replace(/\/+$/, ""); // a trailing slash would give //api and a 404
  const url = `${base}/api/${path.join("/")}${req.nextUrl.search}`;
  const hasBody = !["GET", "HEAD"].includes(req.method);
  const r = await fetch(url, {
    method: req.method,
    headers: { "content-type": req.headers.get("content-type") ?? "application/json", "x-api-key": process.env.APP_API_KEY ?? "" },
    body: hasBody ? await req.arrayBuffer() : undefined, // bytes, so file uploads survive
    cache: "no-store",
  }).catch(() => null);
  if (!r) return Response.json({ detail: "Backend unreachable" }, { status: 502 });
  return new Response(await r.text(), { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "application/json" } });
}

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
