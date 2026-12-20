// Cookie = HMAC(SESSION_SECRET, "founder"). Web Crypto only, so it works in proxy and route handlers.
export const COOKIE = "mm_session";

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function makeToken(): Promise<string> {
  return hmac(process.env.SESSION_SECRET ?? "", "founder");
}

export async function isValid(token?: string): Promise<boolean> {
  if (!token || !process.env.SESSION_SECRET) return false;
  const expected = await makeToken();
  if (expected.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}
