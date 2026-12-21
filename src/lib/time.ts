const DAY_MS = 86_400_000;

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

export function greetingFor(d: Date): string {
  const h = d.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export function formatLongDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

export function formatShortDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export function formatClock(d: Date): string {
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function formatHm(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function relativeTime(iso: string, now = new Date()): string {
  const then = new Date(iso).getTime();
  const diff = Math.max(0, now.getTime() - then);
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "yesterday";
  return `${days}d ago`;
}

export function countdownLabel(target: Date, now = new Date()): string {
  const diff = target.getTime() - now.getTime();
  if (diff <= 0 && diff > -60_000) return "now";
  if (diff <= 0) return "started";
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `in ${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `${h}h ${m}m to go` : `${h}h to go`;
  const days = Math.round(h / 24);
  return days === 1 ? "tomorrow" : `in ${days}d`;
}

export function dueDisplay(dueAt: string | null, dueLabel: string, now = new Date()): string {
  if (dueLabel) return dueLabel;
  if (!dueAt) return "";
  const due = new Date(dueAt);
  const today = toDateKey(now);
  const key = toDateKey(due);
  const time = formatHm(due);
  if (key === today) return `Today ${time}`;
  if (key === toDateKey(addDays(now, 1))) return `Tomorrow ${time}`;
  return `${due.toLocaleDateString("en-GB", { weekday: "short" })} ${time}`;
}

export function minutesBetween(startIso: string, endIso: string): number {
  return Math.max(0, (new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000);
}

export function overlapsDay(startIso: string, endIso: string, dayKey: string): boolean {
  const dayStart = parseDateKey(dayKey).getTime();
  const dayEnd = dayStart + DAY_MS;
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  return start < dayEnd && end > dayStart;
}

export function clipToDay(startIso: string, endIso: string, dayKey: string): { start: number; end: number } | null {
  const dayStart = parseDateKey(dayKey).getTime();
  const dayEnd = dayStart + DAY_MS;
  const start = Math.max(dayStart, new Date(startIso).getTime());
  const end = Math.min(dayEnd, new Date(endIso).getTime());
  if (end <= start) return null;
  return { start, end };
}

export function sameDay(iso: string, dayKey: string): boolean {
  return toDateKey(new Date(iso)) === dayKey;
}

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function newWorkspaceId(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeHttpUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString();
    return null;
  } catch {
    return null;
  }
}

export const THREAD_COLORS = ["#F07167", "#C084FC", "#F0A05A", "#5B8DEF", "#3DDC97", "#F472B6", "#38BDF8", "#FBBF24"];
