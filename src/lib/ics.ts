import type { CalendarEvent } from "./types";
import { uid } from "./time";

function unfold(ics: string): string {
  return ics.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
}

function parseIcsDate(value: string): Date | null {
  const raw = value.trim();
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/);
  if (!m) {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = Number(m[4] || 0);
  const minute = Number(m[5] || 0);
  const second = Number(m[6] || 0);
  if (m[7] === "Z") return new Date(Date.UTC(year, month, day, hour, minute, second));
  return new Date(year, month, day, hour, minute, second);
}

function field(block: string, name: string): string {
  const re = new RegExp(`^${name}[^:]*:(.*)$`, "im");
  const match = block.match(re);
  return match ? match[1].trim().replace(/\\n/g, "\n").replace(/\\,/g, ",") : "";
}

export function parseIcs(ics: string): CalendarEvent[] {
  const text = unfold(ics);
  const blocks = text.split("BEGIN:VEVENT").slice(1);
  const events: CalendarEvent[] = [];
  for (const part of blocks) {
    const block = part.split("END:VEVENT")[0] || "";
    const start = parseIcsDate(field(block, "DTSTART"));
    if (!start) continue;
    const end = parseIcsDate(field(block, "DTEND")) ?? new Date(start.getTime() + 30 * 60000);
    const attendees = [...block.matchAll(/^ATTENDEE[^:]*:(?:mailto:)?(.+)$/gim)].map((m) => {
      const value = m[1].trim();
      const name = value.split("@")[0] || value;
      return name.slice(0, 2).toUpperCase();
    });
    events.push({
      id: uid("evt"),
      title: field(block, "SUMMARY") || "Imported event",
      start: start.toISOString(),
      end: end.toISOString(),
      location: field(block, "LOCATION"),
      url: field(block, "URL"),
      guests: attendees.slice(0, 6),
      notes: field(block, "DESCRIPTION"),
    });
  }
  return events;
}
