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
      <div className="mt-1 flex flex-wrap gap-2 text-xs">
        <Score ok={hard.length === 0} label="Brand rules" />
        <Score ok={soft.length === 0} label="Channel fit" />
        {judge?.voice_score && <Score ok={judge.voice_score >= 4} label={`Voice ${judge.voice_score}/5`} title={judge.voice_note} />}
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

function Score({ ok, label, title }: { ok: boolean; label: string; title?: string }) {
  return <span title={title} className={`rounded-full px-2 py-0.5 ${ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{ok ? "✓" : "!"} {label}</span>;
}
