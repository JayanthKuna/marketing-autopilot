"use client";
import { useEffect, useRef } from "react";

interface Option { value: string; label: string }
const ROW = 32;

/** One scroll column: scroll, click or use arrow keys. */
function Wheel({ label, options, value, onChange }: { label: string; options: Option[]; value: string; onChange: (v: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const index = Math.max(0, options.findIndex((o) => o.value === value));

  useEffect(() => {
    clearTimeout(timer.current); // a chip or click wins over a scroll still settling
    const el = box.current;
    if (el && Math.round(el.scrollTop / ROW) !== index) el.scrollTop = index * ROW;
  }, [index]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const pick = (i: number) => onChange(options[Math.min(options.length - 1, Math.max(0, i))].value);
  return (
    <div ref={box} role="listbox" aria-label={label} tabIndex={0}
      onScroll={(e) => {
        const top = e.currentTarget.scrollTop;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => { if (Math.round(top / ROW) !== index) pick(Math.round(top / ROW)); }, 120);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); pick(index + 1); }
        if (e.key === "ArrowUp") { e.preventDefault(); pick(index - 1); }
      }}
      className="h-24 snap-y snap-mandatory overflow-y-auto py-8 text-center [scrollbar-width:none]">
      {options.map((o, i) => (
        <div key={o.value} role="option" aria-selected={i === index} onClick={() => pick(i)}
          className={`h-8 cursor-pointer snap-center whitespace-nowrap px-3 leading-8 ${i === index ? "rounded bg-amber-100 font-semibold text-amber-900" : "text-stone-400"}`}>{o.label}</div>
      ))}
    </div>
  );
}

const two = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: two(i + 1) }));
const MINUTES = Array.from({ length: 60 }, (_, i) => ({ value: two(i), label: two(i) }));
const HALVES = [{ value: "AM", label: "AM" }, { value: "PM", label: "PM" }];
const nextDays = () => {
  const nowIst = Date.now() + 5.5 * 3600 * 1000;
  return Array.from({ length: 60 }, (_, i) => {
    const d = new Date(nowIst + i * 86400000);
    return { value: d.toISOString().slice(0, 10), label: d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) };
  });
};

/** value is "YYYY-MM-DDTHH:mm" in IST. */
export function WheelPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [day, time] = value.split("T");
  const [h24, minute] = time.split(":");
  const half = +h24 >= 12 ? "PM" : "AM";
  const hour = String(+h24 % 12 || 12);
  const upcoming = nextDays();
  const days = upcoming.some((d) => d.value === day) ? upcoming : [{ value: day, label: day }, ...upcoming];
  const set = (d: string, h: string, m: string, ap: string) => onChange(`${d}T${two((+h % 12) + (ap === "PM" ? 12 : 0))}:${m}`);

  return (
    <div className="inline-flex gap-1 rounded-lg border border-stone-300 bg-white p-1 text-sm">
      <Wheel label="Date" options={days} value={day} onChange={(d) => set(d, hour, minute, half)} />
      <Wheel label="Hour" options={HOURS} value={hour} onChange={(h) => set(day, h, minute, half)} />
      <Wheel label="Minute" options={MINUTES} value={minute} onChange={(m) => set(day, hour, m, half)} />
      <Wheel label="AM or PM" options={HALVES} value={half} onChange={(ap) => set(day, hour, minute, ap)} />
    </div>
  );
}
