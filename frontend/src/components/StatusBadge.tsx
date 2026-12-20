import type { Status } from "@/types";

const STYLE: Record<Status, string> = {
  draft: "bg-stone-200 text-stone-700",
  approved: "bg-sky-100 text-sky-800",
  scheduled: "bg-indigo-100 text-indigo-800",
  publishing: "bg-amber-100 text-amber-800",
  published: "bg-emerald-100 text-emerald-800",
  failed: "bg-red-100 text-red-800",
  needs_review: "bg-orange-100 text-orange-800",
  missed: "bg-red-100 text-red-800",
};

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STYLE[status]}`}>{status.replace("_", " ")}</span>;
}
