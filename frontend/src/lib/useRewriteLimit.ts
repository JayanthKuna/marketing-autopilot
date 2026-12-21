import { useEffect, useState } from "react";

export const MAX_REWRITES = 2;

/** Each post gets 2 AI rewrites (protects the shared Gemini quota). Counted in this browser, so it survives a reload. */
export function useRewriteLimit(postId: string) {
  const key = `mm-rewrites-${postId}`;
  const [used, setUsed] = useState(0);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setUsed(Number(localStorage.getItem(key) ?? 0)); }, [key]);
  const recordUse = () => { localStorage.setItem(key, String(used + 1)); setUsed(used + 1); };
  return { left: Math.max(0, MAX_REWRITES - used), recordUse };
}
