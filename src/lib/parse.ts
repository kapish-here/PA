import type { ParsedCommitment, Priority } from "./types";
import { addDays, formatHm, pad, toDateKey } from "./time";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEKDAY_SHORT = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function detectPriority(text: string): Priority {
  const t = text.toLowerCase();
  if (/\bp1\b|\burgent\b|\basap\b|\bcritical\b|\bblocker\b|\bimmediately\b/.test(t)) return "P1";
  if (/\bp3\b|\bsomeday\b|\blow priority\b|\bwhenever\b|\bno rush\b/.test(t)) return "P3";
  if (/\bp2\b|\bimportant\b/.test(t)) return "P2";
  return "P2";
}

function detectSource(text: string): string {
  const t = text.toLowerCase();
  if (/\bwhatsapp\b|\bwa\b/.test(t)) return "WhatsApp";
  if (/\bgmail\b|\bemail\b|\binbox\b|\bmail\b/.test(t)) return "Gmail";
  if (/\bslack\b/.test(t)) return "Slack";
  if (/\bmeeting\b|\bcalendar\b|\binvite\b/.test(t)) return "Meeting";
  return "Note";
}

function detectCategory(text: string, source: string): string {
  const t = text.toLowerCase();
  if (/\bgrowth\b|\blaunch\b|\bcampaign\b|\bmarketing\b/.test(t)) return "Growth";
  if (/\blearn|\bstudy\b|\bcourse\b|\bchapter\b|\breading\b/.test(t)) return "Learning";
  if (/\bmeeting\b|\bstandup\b|\bcritique\b|\bsync\b/.test(t) || source === "Meeting") return "Meeting";
  if (/\bproduct\b|\bdesign\b|\bmockup\b|\bui\b|\bprototype\b/.test(t)) return "Product";
  if (/\bclient\b|\binvoice\b|\bproposal\b|\bstudio\b/.test(t)) return "Clients";
  if (/\bpersonal\b|\bdentist\b|\bgrocery\b|\bhome\b/.test(t)) return "Personal";
  return source === "Note" ? "Note" : "Work";
}

function parseClock(text: string): { hours: number; minutes: number } | null {
  const ampm = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (ampm) {
    let hours = Number(ampm[1]) % 12;
    if (ampm[3].toLowerCase() === "pm") hours += 12;
    return { hours, minutes: Number(ampm[2] || 0) };
  }
  const hm = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (hm) return { hours: Number(hm[1]), minutes: Number(hm[2]) };
  return null;
}

function nextWeekday(from: Date, weekday: number): Date {
  const d = new Date(from);
  const delta = (weekday - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + delta);
  return d;
}

function parseDue(text: string, now: Date): { dueAt: string | null; dueLabel: string } {
  const t = text.toLowerCase();
  const clock = parseClock(text) ?? { hours: 17, minutes: 0 };
  const apply = (day: Date, labelPrefix: string) => {
    const due = new Date(day.getFullYear(), day.getMonth(), day.getDate(), clock.hours, clock.minutes);
    return { dueAt: due.toISOString(), dueLabel: `${labelPrefix} ${formatHm(due)}` };
  };

  if (/\btoday\b|\btonight\b/.test(t)) return apply(now, "Today");
  if (/\btomorrow\b/.test(t)) return apply(addDays(now, 1), "Tomorrow");

  for (let i = 0; i < 7; i++) {
    const re = new RegExp(`\\b(${WEEKDAYS[i]}|${WEEKDAY_SHORT[i]})\\b`, "i");
    if (re.test(t)) {
      const day = now.getDay() === i && !parseClock(text) ? addDays(now, 7) : now.getDay() === i ? now : nextWeekday(now, i);
      const label = day.toDateString() === now.toDateString() ? "Today" : day.toLocaleDateString("en-GB", { weekday: "short" });
      return apply(day.getDay() === now.getDay() && toDateKey(day) !== toDateKey(now) ? nextWeekday(now, i) : day, label === "Today" && toDateKey(day) !== toDateKey(now) ? day.toLocaleDateString("en-GB", { weekday: "short" }) : label);
    }
  }

  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const day = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return apply(day, day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }));
  }

  if (clock && parseClock(text)) return apply(now, "Today");
  return { dueAt: null, dueLabel: "" };
}

function firstSentence(text: string): string {
  const line = text.split(/\n+/).map((s) => s.trim()).find(Boolean) || text.trim();
  const cleaned = line
    .replace(/^[-*•\d.)\s]+/, "")
    .replace(/\b(today|tomorrow|tonight)\b(?:\s+(?:at\s+)?)?(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)?|\d{1,2}:\d{2})?/gi, " ")
    .replace(/\b(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\b(?:\s+\d{1,2}(?::\d{2})?)?/gi, " ")
    .replace(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi, " ")
    .replace(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g, " ")
    .replace(/\bP[123]\b:?/gi, " ")
    .replace(/\b(?:because|so that)\b.*$/i, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[:\-–\s]+|[:\-–\s]+$/g, "")
    .trim();
  return (cleaned || line.replace(/^[-*•\d.)\s]+/, "")).slice(0, 140);
}

function reasonFrom(text: string, priority: Priority): string {
  const because = text.match(/\b(?:because|so that|p1:|p2:|p3:)\s*([^\n.]+)/i);
  if (because) return because[1].trim();
  if (priority === "P1") return "needs a decision or delivery soon";
  return "";
}

export function parseNoteText(raw: string, now = new Date()): ParsedCommitment[] {
  const text = raw.trim();
  if (!text) return [];
  const chunks = text
    .split(/\n{2,}/)
    .flatMap((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      const bullets = lines.filter((l) => /^([-*•]|\d+[.)])\s+/.test(l));
      if (bullets.length >= 2) return bullets;
      return [block.trim()];
    })
    .filter(Boolean);

  return chunks.map((chunk) => {
    const source = detectSource(chunk);
    const category = detectCategory(chunk, source);
    const due = parseDue(chunk, now);
    const priority = detectPriority(chunk) === "P2" && due.dueAt && toDateKey(new Date(due.dueAt)) === toDateKey(now)
      ? (/\bp3\b/.test(chunk.toLowerCase()) ? "P3" : detectPriority(chunk))
      : detectPriority(chunk);
    const title = firstSentence(chunk);
    const detail = chunk.trim();
    return {
      title,
      detail,
      priority,
      priorityReason: reasonFrom(chunk, priority),
      dueAt: due.dueAt,
      dueLabel: due.dueLabel,
      category,
      source,
    };
  });
}

export function formatDueStamp(dueAt: string | null): string {
  if (!dueAt) return "";
  const d = new Date(dueAt);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
