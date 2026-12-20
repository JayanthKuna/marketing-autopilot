import { hasImage } from "@/lib/channels";
import type { Channel } from "@/types";

interface Props { channel: Channel; subject: string | null; body: string; hashtags: string[]; image_url: string | null; image_mode: string }

/** Roughly how the post will look where it lands. */
export function PostPreview(p: Props) {
  // eslint-disable-next-line @next/next/no-img-element
  const picture = hasImage(p) ? <img src={p.image_url!} alt="" className="w-full rounded-md" /> : null;
  const tags = p.hashtags?.length ? <span className="text-sky-700">{"\n\n" + p.hashtags.join(" ")}</span> : null;
  const text = <p className="whitespace-pre-wrap break-words leading-relaxed">{p.body}{tags}</p>;

  if (p.channel === "telegram")
    return (
      <div className="rounded-xl bg-sky-100 p-3 text-sm">
        <div className="max-w-sm space-y-2 rounded-2xl rounded-bl-sm bg-white p-3 shadow-sm"><b className="text-sky-700">Millet Mama</b>{picture}{text}</div>
      </div>
    );
  if (p.channel === "linkedin")
    return (
      <div className="space-y-2 rounded-xl border border-stone-300 bg-white p-3 text-sm">
        <div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-200 font-bold">P</span>
          <div><b>Founder</b><div className="text-xs text-stone-500">Millet Mama · LinkedIn</div></div></div>
        {text}{picture}
        <div className="border-t pt-1 text-xs text-stone-500">Like · Comment · Repost</div>
      </div>
    );
  return (
    <div className="overflow-hidden rounded-xl border border-stone-300 bg-white text-sm">
      <div className="border-b bg-stone-50 p-2"><b>{p.subject || "(no subject)"}</b><div className="text-xs text-stone-500">Millet Mama · to your test list</div></div>
      <div className="space-y-2 p-3 font-serif">{picture}{text}<p className="border-t pt-2 text-xs text-stone-400">Millet Mama, Pune · Unsubscribe</p></div>
    </div>
  );
}
