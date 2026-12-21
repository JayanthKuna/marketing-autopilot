import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { COOKIE, isValid } from "@/lib/session";

export async function proxy(req: NextRequest) {
  const ok = await isValid(req.cookies.get(COOKIE)?.value);
  if (!ok) {
    if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ detail: "Not logged in" }, { status: 401 });
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|shop|r/|api/login|_next/static|_next/image|favicon.ico|logo-small.png|logo.png|icon-256.png).*)"],
};
