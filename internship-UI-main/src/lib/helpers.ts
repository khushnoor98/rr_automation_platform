export const nowTime = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export const todayLabel = () =>
  new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export const makeId = (prefix: string) => `${prefix}-${Date.now()}`;

export const humanize = (key: string) =>
  key.replace(/[-_]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\b\w/g, (c) => c.toUpperCase());

/** "2026-06-12 10:59:53" in local time; "" for a missing or unparseable timestamp (ISO string or epoch seconds). */
export function formatStamp(ts: string | number | null | undefined): string {
  if (ts == null || ts === "") return "";
  const n = typeof ts === "number" ? ts : /^\d+(\.\d+)?$/.test(ts) ? Number(ts) : NaN;
  const d = new Date(Number.isNaN(n) ? ts : n < 1e12 ? n * 1000 : n);
  if (Number.isNaN(d.getTime())) return "";
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
