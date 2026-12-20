import type { GuardrailReport } from "@/types";

export function GuardrailPanel({ report }: { report: GuardrailReport | null }) {
  if (!report) return null;
  const { hard, soft, judge } = report;
  return (
    <div className={`rounded-lg border p-3 text-sm ${report.ok ? "border-emerald-200 bg-emerald-50" : "border-red-300 bg-red-50"}`}>
      <div className="font-medium">
        {report.ok ? "Brand check passed" : "Blocked by brand rules"}
        {judge && !judge.ran && <span className="ml-2 text-xs font-normal text-amber-700">(AI reviewer unavailable, rules only)</span>}
      </div>
      {hard.map((f, i) => (
        <div key={i} className="mt-1 text-red-800">
          <b>{f.rule.replace("_", " ")}</b>
          {f.match && <> “<mark className="bg-red-200">{f.match}</mark>”</>}: {f.message}
        </div>
      ))}
      {soft.map((f, i) => (
        <div key={i} className="mt-1 text-amber-800">
          Tip: {f.message}{f.match && <> (“{f.match}”)</>}
        </div>
      ))}
    </div>
  );
}
