import type {
  CalendarEvent,
  Commitment,
  Moment,
  Priority,
  HealthState,
  SearchHit,
  Thread,
  Workspace,
} from "./types";
import { createSampleWorkspace } from "./sample";
import { THREAD_COLORS, toDateKey, uid } from "./time";

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function priorityOf(value: unknown): Priority {
  const raw = str(value).toUpperCase();
  if (raw === "P1" || raw === "1" || raw === "HIGH") return "P1";
  if (raw === "P3" || raw === "3" || raw === "LOW") return "P3";
  return "P2";
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function normalizeCommitment(raw: unknown, index: number): Commitment | null {
  const item = asRecord(raw);
  if (!item) return null;
  const title = str(item.title || item.text || item.name).trim();
  if (!title) return null;
  const now = new Date().toISOString();
  const statusRaw = str(item.status).toLowerCase();
  const done = statusRaw === "done" || statusRaw === "completed" || item.done === true;
  return {
    id: str(item.id, uid("c")),
    title,
    detail: str(item.detail || item.description || item.notes || item.body),
    priority: priorityOf(item.priority || item.p),
    priorityReason: str(item.priorityReason || item.priority_reason || item.reason || item.p_reason),
    dueAt: isoOrNull(item.dueAt || item.due_at || item.due || item.deadline),
    dueLabel: str(item.dueLabel || item.due_label),
    category: str(item.category || item.tag, "Note"),
    source: str(item.source || item.app, "Note"),
    status: done ? "done" : "open",
    createdAt: isoOrNull(item.createdAt || item.created_at) || now,
    updatedAt: isoOrNull(item.updatedAt || item.updated_at) || now,
    doneAt: isoOrNull(item.doneAt || item.done_at || item.completed_at),
    doneBy: str(item.doneBy || item.done_by) || null,
    doneWhy: str(item.doneWhy || item.done_why) || null,
    threadId: str(item.threadId || item.thread_id) || null,
    reminderAt: isoOrNull(item.reminderAt || item.reminder_at),
    sortIndex: num(item.sortIndex ?? item.sort_index) ?? index,
    progressNote: str(item.progressNote || item.progress_note || item.evidence),
  };
}

export function normalizeEvent(raw: unknown): CalendarEvent | null {
  const item = asRecord(raw);
  if (!item) return null;
  const title = str(item.title || item.summary || item.name).trim();
  const start = isoOrNull(item.start || item.start_at || item.dtstart);
  if (!title || !start) return null;
  const end = isoOrNull(item.end || item.end_at || item.dtend) || new Date(new Date(start).getTime() + 30 * 60000).toISOString();
  const guests = asArray(item.guests || item.attendees).map((g) => String(g).slice(0, 24));
  return {
    id: str(item.id, uid("evt")),
    title,
    start,
    end,
    location: str(item.location),
    url: str(item.url || item.join_url || item.meeting_url),
    guests,
    notes: str(item.notes || item.description),
  };
}

export function normalizeThread(raw: unknown, index: number): Thread | null {
  const item = asRecord(raw);
  if (!item) return null;
  const name = str(item.name || item.title || item.thread).trim();
  if (!name) return null;
  return {
    id: str(item.id, uid("th")),
    name,
    color: str(item.color, THREAD_COLORS[index % THREAD_COLORS.length]),
    category: str(item.category, "Work"),
    summary: str(item.summary || item.detail || item.description),
  };
}

export function normalizeMoment(raw: unknown): Moment | null {
  const item = asRecord(raw);
  if (!item) return null;
  const start = isoOrNull(item.start || item.start_at || item.from);
  const end = isoOrNull(item.end || item.end_at || item.to);
  if (!start || !end) return null;
  return {
    id: str(item.id, uid("m")),
    threadId: str(item.threadId || item.thread_id || item.thread) || null,
    commitmentId: str(item.commitmentId || item.commitment_id || item.task_id) || null,
    start,
    end,
    note: str(item.note || item.title || item.activity || item.app),
    source: "companion",
  };
}

export function normalizeSearchHit(raw: unknown): SearchHit | null {
  const item = asRecord(raw);
  if (!item) return null;
  const title = str(item.title || item.text || item.snippet).trim();
  if (!title) return null;
  return {
    id: str(item.id, uid("hit")),
    title,
    snippet: str(item.snippet || item.text || item.body, title),
    source: str(item.source || item.app, "Mac"),
    at: isoOrNull(item.at || item.timestamp || item.seen_at) || new Date().toISOString(),
    kind: str(item.kind || item.type, "capture"),
  };
}

function threadIdByName(threads: Thread[], name: string | null): string | null {
  if (!name) return null;
  const found = threads.find((t) => t.id === name || t.name.toLowerCase() === name.toLowerCase());
  return found?.id ?? null;
}

function firstArray(...values: unknown[]): unknown[] {
  for (const value of values) {
    const list = asArray(value);
    if (list.length) return list;
  }
  return [];
}

function healthFrom(value: unknown, fallback: HealthState): HealthState {
  if (typeof value === "string" && value.trim()) {
    const label = value.trim();
    const ok = !/warn|error|fail|issue|overdue/i.test(label);
    return { ok, label: ok ? label : label, detail: label };
  }
  const item = asRecord(value);
  if (!item) return fallback;
  const label = str(item.label || item.status || item.message || item.summary, fallback.label);
  const detail = str(item.detail || item.message || item.summary, label);
  const ok = typeof item.ok === "boolean" ? item.ok : !/warn|error|fail|issue/i.test(label);
  return { ok, label: label || fallback.label, detail: detail || fallback.detail };
}

export function applyKiranaPayload(current: Workspace, payload: unknown): Workspace {
  const root = asRecord(payload) ?? {};
  const tracking = asRecord(root.tracking) ?? {};
  const day = asRecord(root.day);
  const commitmentsRaw = firstArray(root.commitments, root.tasks, Array.isArray(payload) ? payload : []);
  const commitments = commitmentsRaw
    .map((item, i) => normalizeCommitment(item, i))
    .filter((item): item is Commitment => Boolean(item));

  const threads = firstArray(root.threads, tracking.threads);
  let nextThreads = threads
    .map((item, i) => normalizeThread(item, i))
    .filter((item): item is Thread => Boolean(item));
  if (!nextThreads.length) nextThreads = current.threads;

  const events = firstArray(
    root.events,
    root.calendar,
    day?.events,
    day?.meetings,
    day?.calendar,
    Array.isArray(root.day) ? root.day : [],
  )
    .map(normalizeEvent)
    .filter((item): item is CalendarEvent => Boolean(item));

  const momentSource = firstArray(root.moments, tracking.moments, tracking.segments, day?.moments, day?.segments);
  const moments = momentSource
    .map(normalizeMoment)
    .filter((item): item is Moment => Boolean(item))
    .map((moment) => ({
      ...moment,
      threadId: threadIdByName(nextThreads, moment.threadId) || moment.threadId,
    }));

  const searchHits = firstArray(root.search_hits, root.searchHits)
    .map(normalizeSearchHit)
    .filter((item): item is SearchHit => Boolean(item));

  const profile = asRecord(root.profile);
  const name = str(root.name || profile?.name, current.profile.name);
  const activeThreadName =
    str(tracking.active_thread || tracking.activeThread || root.active_thread || root.activeThread) || null;
  const activeThreadId = threadIdByName(nextThreads, activeThreadName);
  const dayKey = str(day?.date || day?.day || root.date);
  const totalMinutes = num(tracking.total_minutes ?? tracking.totalMinutes ?? day?.total_minutes ?? day?.totalMinutes);

  return {
    ...current,
    profile: {
      ...current.profile,
      name: name || current.profile.name,
      sample: false,
    },
    commitments: commitments.length ? commitments : current.commitments,
    events: events.length ? events : current.events,
    threads: nextThreads,
    moments: moments.length ? moments : current.moments,
    searchHits: searchHits.length ? searchHits : current.searchHits,
    tracking: {
      totalMinutes: totalMinutes ?? current.tracking.totalMinutes,
      activeThread: activeThreadId || activeThreadName || current.tracking.activeThread,
    },
    health: healthFrom(root.health, current.health),
    selectedDate: /^\d{4}-\d{2}-\d{2}$/.test(dayKey) ? dayKey : current.selectedDate || toDateKey(new Date()),
  };
}

export function exportKirana(workspace: Workspace) {
  return {
    version: 1,
    name: workspace.profile.name,
    exported_at: new Date().toISOString(),
    commitments: workspace.commitments.map((c) => ({
      id: c.id,
      title: c.title,
      detail: c.detail,
      priority: c.priority,
      priority_reason: c.priorityReason,
      due_at: c.dueAt,
      due_label: c.dueLabel,
      category: c.category,
      source: c.source,
      status: c.status,
      created_at: c.createdAt,
      updated_at: c.updatedAt,
      done_at: c.doneAt,
      done_by: c.doneBy,
      done_why: c.doneWhy,
      thread_id: c.threadId,
      reminder_at: c.reminderAt,
      sort_index: c.sortIndex,
      progress_note: c.progressNote,
    })),
    events: workspace.events,
    threads: workspace.threads,
    moments: workspace.moments,
    search_hits: workspace.searchHits,
    tracking: {
      segments: workspace.moments,
      threads: workspace.threads,
      total_minutes: workspace.tracking.totalMinutes,
      active_thread: workspace.tracking.activeThread,
    },
  };
}

export function coerceWorkspace(raw: unknown): Workspace {
  const base = createSampleWorkspace();
  const root = asRecord(raw);
  if (!root) return base;
  if (root.version === 1 && Array.isArray(root.commitments) && root.profile) {
    return {
      ...base,
      ...(root as unknown as Workspace),
      profile: { ...base.profile, ...(asRecord(root.profile) as Workspace["profile"]) },
      searchHits: Array.isArray(root.searchHits) ? (root.searchHits as Workspace["searchHits"]) : [],
      tracking: {
        totalMinutes: num(asRecord(root.tracking)?.totalMinutes ?? asRecord(root.tracking)?.total_minutes) ?? null,
        activeThread: str(asRecord(root.tracking)?.activeThread || asRecord(root.tracking)?.active_thread) || null,
      },
      health: healthFrom(root.health, base.health),
      canvas: asRecord(root.canvas) ? (root.canvas as Workspace["canvas"]) : {},
    };
  }
  return applyKiranaPayload(base, raw);
}
