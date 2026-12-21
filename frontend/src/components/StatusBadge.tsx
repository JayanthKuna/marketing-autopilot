import type { Status } from "@/types";

// One label and colour per state, so Draft, Scheduled, Published and Failed look different at a glance.
const STYLE: Record<Status, [string, string]> = {
  draft: ["Draft", "bg-stone-200 text-stone-700"],
  approved: ["Approved", "bg-sky-100 text-sky-800"],
  scheduled: ["Scheduled", "bg-indigo-100 text-indigo-800"],
  publishing: ["Publishing", "bg-amber-100 text-amber-900"],
  published: ["Published", "bg-emerald-100 text-emerald-800"],
  failed: ["Failed", "bg-red-100 text-red-800"],
  needs_review: ["Needs review", "bg-orange-100 text-orange-900"],
  missed: ["Missed", "bg-red-100 text-red-800"],
};

export function StatusBadge({ status }: { status: Status }) {
  const [label, cls] = STYLE[status] ?? [status, "bg-stone-200 text-stone-700"];
  return <span className={`badge ${cls}`}>{label}</span>;
}
