export class ApiError extends Error {
  constructor(public status: number, message: string, public detail?: unknown) { super(message); }
}

export async function api<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: { "content-type": "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  let data: { detail?: any } | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { data = text ? JSON.parse(text) : null; } catch { /* plain-text reply, e.g. a 500 or a server that is waking up */ }
  if (text && data === null && res.status !== 401) {
    throw new ApiError(res.status, res.status >= 500 ? "The server hit a problem or is still waking up." : `Unexpected reply (${res.status}).`);
  }
  if (res.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/login") window.location.assign("/login");
  if (!res.ok) {
    const d = data?.detail;
    const msg = typeof d === "string" ? d : d?.message ?? `Request failed (${res.status})`;
    throw new ApiError(res.status, msg, d);
  }
  return data as T;
}
