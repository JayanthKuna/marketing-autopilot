import type { Flag } from "@/types";
import { ReviewLinkPreview } from "./ReviewLinkPreview";
import { useEscape } from "@/lib/useEscape";

/** Shown when the founder tries to release a post that breaks a brand rule. */
export function BlockedDialog({ flags, text, onClose, onFix }: { flags: Flag[]; text: string; onClose: () => void; onFix: () => void }) {
  useEscape(onClose);
  const words = flags.map((f) => f.match).filter((m) => m && text.toLowerCase().includes(m.toLowerCase()));
  const pattern = words.length ? new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi") : null;
  const aboutReview = flags.some((f) => f.rule === "customer_content" || /testimonial|review|customer/i.test(f.message));
  return (
    <div role="alertdialog" aria-modal="true" aria-label="Post held back" className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 text-sm">
        <h3 className="text-base font-semibold text-red-800">This post cannot be published yet</h3>
        <p className="mt-1 text-stone-600">It breaks a brand rule, so it has been held back.</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {flags.map((f, i) => <li key={i}>{f.match && <mark className="mr-1 bg-red-200">{f.match}</mark>}{f.message}</li>)}
        </ul>
        {pattern && <p className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap rounded bg-stone-50 p-2 text-stone-700">
          {text.trim().split(pattern).map((part, i) => (i % 2 ? <mark key={i} className="bg-red-200">{part}</mark> : part))}
        </p>}
        {aboutReview && <ReviewLinkPreview />}
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>I will edit it</button>
          <button className="btn-primary" onClick={onFix}>Fix with AI</button>
        </div>
      </div>
    </div>
  );
}
