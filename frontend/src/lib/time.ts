const TZ = "Asia/Kolkata";

export const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "-";

export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });

/** YYYY-MM-DD of an instant in IST. */
export const istDay = (iso: string | Date) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });

/** "2026-12-19T15:30" typed by the founder (IST) -> ISO with +05:30 offset. */
export const istInputToIso = (v: string) => new Date(`${v}:00+05:30`).toISOString();

/** ISO instant -> "YYYY-MM-DDTHH:mm" in IST for <input type=datetime-local>. */
export const toIstInput = (iso: Date | string) => {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
};

export const inMinutes = (m: number) => new Date(Date.now() + m * 60000);

export const tomorrowAt = (hour: number) => {
  const t = istDay(new Date(Date.now() + 24 * 3600 * 1000));
  return new Date(`${t}T${String(hour).padStart(2, "0")}:00:00+05:30`);
};
