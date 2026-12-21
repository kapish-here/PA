"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Hero } from "./Hero";
import { parseIcs } from "@/lib/ics";
import { exportKirana } from "@/lib/kirana";
import { parseNoteText } from "@/lib/parse";
import { emptyWorkspace } from "@/lib/sample";
import { priorityColor, sortCommitments } from "@/lib/sort";
import {
  clipToDay,
  countdownLabel,
  dueDisplay,
  formatClock,
  formatDuration,
  formatLongDate,
  formatShortDate,
  greetingFor,
  minutesBetween,
  overlapsDay,
  parseDateKey,
  relativeTime,
  safeHttpUrl,
  THREAD_COLORS,
  toDateKey,
  uid,
} from "@/lib/time";
import type {
  CalendarEvent,
  Commitment,
  Moment,
  Pane,
  ParsedCommitment,
  SyncStatus,
  Thread,
  TimelineZoom,
  Workspace,
} from "@/lib/types";

const STORE_KEY = "tasks.workspaceId";
const KEY_STORE = "tasks.accessKey";
const PANES: { id: Pane; label: string }[] = [
  { id: "tasks", label: "Tasks" },
  { id: "day", label: "Day" },
  { id: "timeline", label: "Timeline" },
  { id: "canvas", label: "Canvas" },
  { id: "threads", label: "Threads" },
  { id: "search", label: "Search" },
];

type Modal =
  | { kind: "note" }
  | { kind: "edit"; id: string }
  | { kind: "done"; id: string }
  | { kind: "remind"; id: string }
  | { kind: "event"; id?: string }
  | { kind: "moment"; threadId?: string | null; start?: string }
  | { kind: "detail"; momentId: string }
  | { kind: "companion" }
  | { kind: "settings" }
  | { kind: "health" }
  | null;

function sourceIcon(source: string): string {
  const s = source.toLowerCase();
  if (s.includes("whatsapp")) return "◉";
  if (s.includes("gmail") || s.includes("mail")) return "✉";
  if (s.includes("meeting")) return "◷";
  return "✎";
}

function minutesOnDay(moments: Moment[], dayKey: string, pred: (m: Moment) => boolean): number {
  return moments.filter(pred).reduce((sum, m) => {
    const clip = clipToDay(m.start, m.end, dayKey);
    return clip ? sum + (clip.end - clip.start) / 60000 : sum;
  }, 0);
}

export function TasksApp() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaceId, setWorkspaceId] = useState("");
  const [accessKey, setAccessKey] = useState("");
  const [syncToken, setSyncToken] = useState("");
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [modal, setModal] = useState<Modal>(null);
  const [filter, setFilter] = useState("All");
  const [showDone, setShowDone] = useState(false);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const updatedAt = useRef("");
  const saveTimer = useRef<number | null>(null);
  const dirty = useRef(false);
  const dragId = useRef<string | null>(null);

  const dayKey = workspace?.selectedDate || toDateKey(now);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15000);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    void boot();
  }, []);

  useEffect(() => {
    if (!workspaceId || !accessKey) return;
    const t = window.setInterval(() => void pull(false), 5000);
    return () => window.clearInterval(t);
  }, [workspaceId, accessKey]);

  useEffect(() => {
    if (!workspace) return;
    document.documentElement.dataset.theme = workspace.theme;
  }, [workspace?.theme]);

  useEffect(() => {
    if (!workspace) return;
    const due = workspace.commitments.filter((c) => c.status === "open" && c.reminderAt && new Date(c.reminderAt) <= now);
    if (due[0]) setToast(`Reminder: ${due[0].title}`);
  }, [now, workspace]);

  function authHeaders(id = workspaceId, key = accessKey): HeadersInit {
    return { "x-workspace-id": id, "x-workspace-key": key };
  }

  async function boot() {
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const fromUrl = params.get("w");
    const stored = fromUrl || localStorage.getItem(STORE_KEY) || "";
    const key = hash.get("k") || localStorage.getItem(KEY_STORE) || "";
    if (stored && key) {
      const res = await fetch("/api/workspace", { headers: authHeaders(stored, key) });
      if (res.ok) {
        const data = await res.json();
        applyServer(data, key);
        return;
      }
    }
    const created = await fetch("/api/workspace", { method: "POST" });
    if (!created.ok) {
      setToast("Could not open a workspace. Try again in a few minutes.");
      return;
    }
    const data = await created.json();
    applyServer(data, data.accessKey || "");
  }

  function applyServer(
    data: { id: string; accessKey?: string; syncToken?: string; workspace: Workspace; sync: SyncStatus; updatedAt?: string },
    key: string,
  ) {
    const nextKey = data.accessKey || key;
    setWorkspaceId(data.id);
    setAccessKey(nextKey);
    if (data.syncToken) setSyncToken(data.syncToken);
    setWorkspace(data.workspace);
    setSync(data.sync);
    setNameDraft(data.workspace.profile.name);
    updatedAt.current = data.updatedAt || "";
    localStorage.setItem(STORE_KEY, data.id);
    localStorage.setItem(KEY_STORE, nextKey);
    const url = new URL(window.location.href);
    url.searchParams.set("w", data.id);
    url.hash = `k=${nextKey}`;
    window.history.replaceState({}, "", url);
  }

  async function pull(force: boolean) {
    if (!workspaceId || !accessKey) return;
    const res = await fetch("/api/workspace", { headers: authHeaders() });
    if (!res.ok) return;
    const data = await res.json();
    setSync(data.sync);
    if (data.syncToken) setSyncToken(data.syncToken);
    if (dirty.current && !force) return;
    if (force || (data.updatedAt && data.updatedAt !== updatedAt.current)) {
      setWorkspace(data.workspace);
      updatedAt.current = data.updatedAt || "";
    }
  }

  function update(mutator: (current: Workspace) => Workspace) {
    setWorkspace((current) => {
      if (!current) return current;
      const next = mutator(current);
      dirty.current = true;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void fetch("/api/workspace", {
          method: "PUT",
          headers: { "content-type": "application/json", ...authHeaders() },
          body: JSON.stringify({ workspace: next }),
        }).then(async (res) => {
          if (res.ok) {
            const data = await res.json();
            updatedAt.current = data.updatedAt || updatedAt.current;
            dirty.current = false;
          }
        });
      }, 250);
      return next;
    });
  }

  const openCommitments = useMemo(() => {
    if (!workspace) return [];
    const items = workspace.commitments.filter((c) => (showDone ? c.status === "done" : c.status === "open"));
    const filtered =
      filter === "All"
        ? items
        : items.filter((c) => c.category === filter || c.source === filter);
    return sortCommitments(filtered, workspace.manualOrder);
  }, [workspace, filter, showDone]);

  if (!workspace) {
    return (
      <div className="app" data-theme="dark">
        <p className="muted" style={{ padding: 32 }}>{toast || "Opening your workspace…"}</p>
      </div>
    );
  }

  const ws = workspace;
  const chips = ["All", ...Array.from(new Set(ws.commitments.flatMap((c) => [c.source, c.category])))];
  const workedToday = ws.commitments.filter((c) =>
    ws.moments.some((m) => m.commitmentId === c.id && overlapsDay(m.start, m.end, toDateKey(now))),
  ).length;
  const liveThread =
    ws.session?.threadId
      ? ws.threads.find((t) => t.id === ws.session?.threadId)
      : ws.threads.find((t) => t.id === ws.tracking.activeThread || t.name === ws.tracking.activeThread);
  const todayMoments = liveMoments(ws, now);
  const totalToday =
    ws.tracking.totalMinutes ??
    todayMoments.reduce((sum, m) => {
      const clip = clipToDay(m.start, m.sessionLive ? now.toISOString() : m.end, toDateKey(now));
      return clip ? sum + (clip.end - clip.start) / 60000 : sum;
    }, 0);
  const nextEvent = [...ws.events]
    .filter((e) => new Date(e.end) >= now)
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())[0];

  function startFocus(commitment?: Commitment, threadId?: string | null) {
    const thread = threadId || commitment?.threadId || ws.threads[0]?.id || null;
    update((current) => ({
      ...current,
      session: {
        threadId: thread,
        commitmentId: commitment?.id ?? null,
        startedAt: new Date().toISOString(),
        note: commitment ? `Focus on ${commitment.title}` : "Focus session",
      },
      tracking: { ...current.tracking, activeThread: thread },
    }));
    setToast("Focus timer started");
  }

  function stopFocus() {
    if (!ws.session) return;
    const end = new Date().toISOString();
    const moment: Moment = {
      id: uid("m"),
      threadId: ws.session.threadId,
      commitmentId: ws.session.commitmentId,
      start: ws.session.startedAt,
      end,
      note: ws.session.note,
      source: "timer",
    };
    update((current) => ({
      ...current,
      session: null,
      moments: [...current.moments, moment],
      commitments: current.commitments.map((c) =>
        c.id === moment.commitmentId
          ? { ...c, progressNote: moment.note, updatedAt: end }
          : c,
      ),
      tracking: { ...current.tracking, activeThread: null },
    }));
    setToast("Focus block saved");
  }

  const heroProps = {
    theme: ws.theme,
    greeting: greetingFor(now),
    name: ws.profile.name,
    dateLabel: formatLongDate(now),
    onRefresh: () => void pull(true),
  };

  return (
    <div className="app" data-theme={ws.theme}>
      {ws.view === "widget" ? (
        <WidgetView
          ws={ws}
          now={now}
          openCommitments={sortCommitments(ws.commitments.filter((c) => c.status === "open"), ws.manualOrder)}
          nextEvent={nextEvent}
          liveThread={liveThread}
          totalToday={totalToday}
          todayMoments={todayMoments}
          heroProps={heroProps}
          onAdd={() => setModal({ kind: "note" })}
          onHealth={() => setModal({ kind: "health" })}
          onDashboard={() => update((c) => ({ ...c, view: "dashboard", pane: "tasks" }))}
          onToggle={(id) => toggleDone(id)}
          onOpenAll={() => update((c) => ({ ...c, view: "dashboard", pane: "tasks" }))}
          onHistory={() => update((c) => ({ ...c, view: "dashboard", pane: "day" }))}
          onJoin={(event) => joinEvent(event)}
        />
      ) : (
        <>
          <div className="topbar">
            <div className="pillnav">
              {PANES.map((pane) => (
                <button
                  key={pane.id}
                  className={ws.pane === pane.id ? "active" : ""}
                  onClick={() => update((c) => ({ ...c, pane: pane.id }))}
                >
                  {pane.label}
                </button>
              ))}
            </div>
            <div className="top-actions">
              <button className="iconbtn" onClick={() => setModal({ kind: "companion" })}>
                {sync?.connected ? "Mac connected" : "Connect Mac"}
              </button>
              <button className="iconbtn" onClick={() => update((c) => ({ ...c, view: "widget" }))}>
                Widget
              </button>
              <button className="iconbtn" onClick={() => setModal({ kind: "settings" })}>
                Settings
              </button>
            </div>
          </div>
          <Hero {...heroProps} />
          {!ws.profile.bannerDismissed ? (
            <div className="banner">
              <div>
                <strong>Sample workspace.</strong> Change the name, or start fresh with an empty list.
              </div>
              <div className="row">
                <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} aria-label="Your name" />
                <button
                  className="primary"
                  onClick={() =>
                    update((c) => ({
                      ...c,
                      profile: { ...c.profile, name: nameDraft.trim() || c.profile.name, bannerDismissed: true },
                    }))
                  }
                >
                  Save name
                </button>
                <button
                  className="ghost"
                  onClick={() => {
                    const fresh = emptyWorkspace(nameDraft.trim() || "Friend");
                    update(() => ({ ...fresh, theme: ws.theme }));
                  }}
                >
                  Start fresh
                </button>
              </div>
            </div>
          ) : null}
          <div className="page">
            {ws.pane !== "tasks" && ws.pane !== "search" ? (
              <DayStepper
                dayKey={dayKey}
                onChange={(key) => update((c) => ({ ...c, selectedDate: key }))}
              />
            ) : null}
            {ws.pane === "tasks" ? (
              <TasksPane
                ws={ws}
                now={now}
                chips={chips}
                filter={filter}
                setFilter={setFilter}
                showDone={showDone}
                setShowDone={setShowDone}
                items={openCommitments}
                workedToday={workedToday}
                nextEvent={nextEvent}
                liveThread={liveThread}
                totalToday={totalToday}
                todayMoments={todayMoments}
                onDragStart={(id) => {
                  dragId.current = id;
                }}
                onDrop={(id) => reorder(id)}
                onAction={(kind, id) => handleCommitmentAction(kind, id)}
                onAddEvent={() => setModal({ kind: "event" })}
                onImportIcs={() => document.getElementById("ics-file")?.click()}
                onJoin={joinEvent}
                onLog={() => setModal({ kind: "moment" })}
              />
            ) : null}
            {ws.pane === "day" ? (
              <DayPane ws={ws} dayKey={dayKey} now={now} onOpen={(id) => setModal({ kind: "detail", momentId: id })} />
            ) : null}
            {ws.pane === "timeline" ? (
              <TimelinePane
                ws={ws}
                dayKey={dayKey}
                now={now}
                onZoom={(zoom) => update((c) => ({ ...c, timelineZoom: zoom }))}
                onOpen={(id) => setModal({ kind: "detail", momentId: id })}
                onEmpty={(start) => setModal({ kind: "moment", start })}
              />
            ) : null}
            {ws.pane === "canvas" ? (
              <CanvasPane
                ws={ws}
                dayKey={dayKey}
                onMove={(id, x, y) => update((c) => ({ ...c, canvas: { ...c.canvas, [id]: { x, y } } }))}
                onOpen={(id) => setModal({ kind: "detail", momentId: id })}
              />
            ) : null}
            {ws.pane === "threads" ? (
              <ThreadsPane
                ws={ws}
                now={now}
                onCreate={() => {
                  const thread: Thread = {
                    id: uid("th"),
                    name: "New thread",
                    color: THREAD_COLORS[ws.threads.length % THREAD_COLORS.length],
                    category: "Work",
                    summary: "",
                  };
                  update((c) => ({ ...c, threads: [...c.threads, thread] }));
                }}
                onChange={(thread) =>
                  update((c) => ({ ...c, threads: c.threads.map((t) => (t.id === thread.id ? thread : t)) }))
                }
                onFocus={(id) => startFocus(undefined, id)}
              />
            ) : null}
            {ws.pane === "search" ? <SearchPane ws={ws} query={query} setQuery={setQuery} /> : null}
          </div>
          <button className="fab" onClick={() => setModal({ kind: "note" })} aria-label="Add note">
            ✎
          </button>
        </>
      )}

      {ws.session ? (
        <div className="banner" style={{ position: "fixed", left: 16, bottom: 16, zIndex: 40, maxWidth: 360 }}>
          <div>
            <div className="ok">● Now {liveThread?.name || "Focus"}</div>
            <div className="muted">{formatDuration(minutesBetween(ws.session.startedAt, now.toISOString()))}</div>
          </div>
          <button className="primary" onClick={stopFocus}>Stop</button>
        </div>
      ) : null}

      {modal ? (
        <ModalHost
          modal={modal}
          ws={ws}
          now={now}
          workspaceId={workspaceId}
          accessKey={accessKey}
          syncToken={syncToken}
          sync={sync}
          onClose={() => setModal(null)}
          onAddParsed={(items) => addParsed(items)}
          onSaveCommitment={(item) =>
            update((c) => ({ ...c, commitments: c.commitments.map((x) => (x.id === item.id ? item : x)) }))
          }
          onDone={(id, why) => markDone(id, why)}
          onRemind={(id, at) =>
            update((c) => ({
              ...c,
              commitments: c.commitments.map((x) => (x.id === id ? { ...x, reminderAt: at } : x)),
            }))
          }
          onSaveEvent={(event) =>
            update((c) => ({
              ...c,
              events: c.events.some((e) => e.id === event.id)
                ? c.events.map((e) => (e.id === event.id ? event : e))
                : [...c.events, event],
            }))
          }
          onSaveMoment={(moment) => update((c) => ({ ...c, moments: [...c.moments, moment] }))}
          onRegenerate={async () => {
            const res = await fetch("/api/sync/token", {
              method: "POST",
              headers: { ...authHeaders(), authorization: `Bearer ${syncToken}` },
            });
            const data = await res.json();
            if (data.syncToken) setSyncToken(data.syncToken);
          }}
          onTheme={(theme) => update((c) => ({ ...c, theme }))}
          onExport={() => downloadJson(ws)}
          onImportJson={(file) => void importJson(file)}
          onImportIcs={(file) => void importIcs(file)}
        />
      ) : null}

      <input
        id="ics-file"
        className="hidden-file"
        type="file"
        accept=".ics,text/calendar"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importIcs(file);
        }}
      />
      {toast ? (
        <button className="banner" style={{ position: "fixed", right: 16, top: 72, zIndex: 45 }} onClick={() => setToast("")}>
          {toast}
        </button>
      ) : null}
    </div>
  );

  function toggleDone(id: string) {
    const item = ws.commitments.find((c) => c.id === id);
    if (!item) return;
    if (item.status === "open") setModal({ kind: "done", id });
    else {
      update((c) => ({
        ...c,
        commitments: c.commitments.map((x) =>
          x.id === id ? { ...x, status: "open", doneAt: null, doneBy: null, doneWhy: null, updatedAt: new Date().toISOString() } : x,
        ),
      }));
    }
  }

  function markDone(id: string, why: string) {
    update((c) => ({
      ...c,
      commitments: c.commitments.map((x) =>
        x.id === id
          ? {
              ...x,
              status: "done",
              doneAt: new Date().toISOString(),
              doneBy: c.profile.name,
              doneWhy: why || "Marked done",
              updatedAt: new Date().toISOString(),
            }
          : x,
      ),
    }));
  }

  function handleCommitmentAction(kind: string, id: string) {
    if (kind === "autosort") {
      update((c) => ({ ...c, manualOrder: false }));
      return;
    }
    if (kind === "focus") {
      const item = ws.commitments.find((c) => c.id === id);
      if (ws.session?.commitmentId === id) stopFocus();
      else startFocus(item);
    }
    if (kind === "remind") setModal({ kind: "remind", id });
    if (kind === "edit") setModal({ kind: "edit", id });
    if (kind === "done") toggleDone(id);
    if (kind === "delete") update((c) => ({ ...c, commitments: c.commitments.filter((x) => x.id !== id) }));
  }

  function reorder(targetId: string) {
    const from = dragId.current;
    if (!from || from === targetId) return;
    update((current) => {
      const ordered = sortCommitments(current.commitments.filter((c) => c.status === "open"), true);
      const ids = ordered.map((c) => c.id);
      const fromIdx = ids.indexOf(from);
      const toIdx = ids.indexOf(targetId);
      if (fromIdx < 0 || toIdx < 0) return current;
      ids.splice(toIdx, 0, ids.splice(fromIdx, 1)[0]);
      return {
        ...current,
        manualOrder: true,
        commitments: current.commitments.map((c) => {
          const idx = ids.indexOf(c.id);
          return idx >= 0 ? { ...c, sortIndex: idx } : c;
        }),
      };
    });
  }

  function addParsed(items: ParsedCommitment[]) {
    const stamp = new Date().toISOString();
    update((c) => ({
      ...c,
      profile: { ...c.profile, sample: false },
      commitments: [
        ...items.map((item, i) => ({
          id: uid("c"),
          title: item.title,
          detail: item.detail,
          priority: item.priority,
          priorityReason: item.priorityReason,
          dueAt: item.dueAt,
          dueLabel: item.dueLabel,
          category: item.category,
          source: item.source,
          status: "open" as const,
          createdAt: stamp,
          updatedAt: stamp,
          doneAt: null,
          doneBy: null,
          doneWhy: null,
          threadId: c.threads[0]?.id ?? null,
          reminderAt: null,
          sortIndex: c.commitments.length + i,
          progressNote: "",
        })),
        ...c.commitments,
      ],
    }));
  }

  function joinEvent(event: CalendarEvent) {
    const url = safeHttpUrl(event.url);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
    else setToast("No meeting link on this event");
  }

  async function importIcs(file: File) {
    const text = await file.text();
    const events = parseIcs(text);
    update((c) => ({ ...c, events: [...c.events, ...events], profile: { ...c.profile, sample: false } }));
    setToast(`Imported ${events.length} calendar events`);
  }

  async function importJson(file: File) {
    const text = await file.text();
    const res = await fetch("/api/workspace", {
      method: "PUT",
      headers: { "content-type": "application/json", ...authHeaders() },
      body: text,
    });
    if (res.ok) {
      await pull(true);
      setToast("Imported JSON workspace");
    }
  }
}

function liveMoments(ws: Workspace, now: Date): Array<Moment & { sessionLive?: boolean }> {
  const list: Array<Moment & { sessionLive?: boolean }> = [...ws.moments];
  if (ws.session) {
    list.push({
      id: "live",
      threadId: ws.session.threadId,
      commitmentId: ws.session.commitmentId,
      start: ws.session.startedAt,
      end: now.toISOString(),
      note: ws.session.note,
      source: "timer",
      sessionLive: true,
    });
  }
  return list;
}

function downloadJson(ws: Workspace) {
  const blob = new Blob([JSON.stringify(exportKirana(ws), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "kirana-tasks.json";
  a.click();
  URL.revokeObjectURL(url);
}

function DayStepper({ dayKey, onChange }: { dayKey: string; onChange: (key: string) => void }) {
  const date = parseDateKey(dayKey);
  return (
    <div className="daystep">
      <button className="ghost" onClick={() => onChange(toDateKey(new Date(date.getTime() - 86400000)))}>‹</button>
      <strong>{formatShortDate(date)}</strong>
      <button className="ghost" onClick={() => onChange(toDateKey(new Date(date.getTime() + 86400000)))}>›</button>
      <button className="ghost" onClick={() => onChange(toDateKey(new Date()))}>Today</button>
    </div>
  );
}

function DayBar({
  moments,
  threads,
  dayKey,
  now,
  onHover,
}: {
  moments: Array<Moment & { sessionLive?: boolean }>;
  threads: Thread[];
  dayKey: string;
  now: Date;
  onHover?: (label: string) => void;
}) {
  const startHour = 6;
  const endHour = 24;
  const span = (endHour - startHour) * 60;
  return (
    <div>
      <div
        className="daybar"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          const mins = startHour * 60 + ratio * span;
          const t = parseDateKey(dayKey);
          t.setHours(Math.floor(mins / 60), Math.round(mins % 60), 0, 0);
          const hit = moments.find((m) => {
            const clip = clipToDay(m.start, m.sessionLive ? now.toISOString() : m.end, dayKey);
            return clip && t.getTime() >= clip.start && t.getTime() <= clip.end;
          });
          const thread = threads.find((th) => th.id === hit?.threadId);
          onHover?.(hit ? `${formatClock(t)} · ${thread?.name || "Work"} · ${hit.note}` : formatClock(t));
        }}
      >
        {moments.map((m) => {
          const clip = clipToDay(m.start, m.sessionLive ? now.toISOString() : m.end, dayKey);
          if (!clip) return null;
          const dayStart = parseDateKey(dayKey).getTime() + startHour * 3600000;
          const left = ((clip.start - dayStart) / (span * 60000)) * 100;
          const width = ((clip.end - clip.start) / (span * 60000)) * 100;
          const color = threads.find((t) => t.id === m.threadId)?.color || "#5B8DEF";
          return <div key={m.id} className="block" style={{ left: `${left}%`, width: `${Math.max(width, 0.6)}%`, background: color }} />;
        })}
      </div>
      <div className="ticks">
        {["09:00", "11:00", "13:00", "15:00", "17:00"].map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
    </div>
  );
}

function TasksPane(props: {
  ws: Workspace;
  now: Date;
  chips: string[];
  filter: string;
  setFilter: (v: string) => void;
  showDone: boolean;
  setShowDone: (v: boolean) => void;
  items: Commitment[];
  workedToday: number;
  nextEvent?: CalendarEvent;
  liveThread?: Thread;
  totalToday: number;
  todayMoments: Array<Moment & { sessionLive?: boolean }>;
  onDragStart: (id: string) => void;
  onDrop: (id: string) => void;
  onAction: (kind: string, id: string) => void;
  onAddEvent: () => void;
  onImportIcs: () => void;
  onJoin: (event: CalendarEvent) => void;
  onLog: () => void;
}) {
  const { ws, now } = props;
  const [scrub, setScrub] = useState("");
  const openCount = ws.commitments.filter((c) => c.status === "open").length;
  const todayEvents = ws.events
    .filter((e) => toDateKey(new Date(e.start)) === toDateKey(now))
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  const threadTotals = ws.threads
    .map((thread) => ({
      thread,
      minutes: minutesOnDay(props.todayMoments, toDateKey(now), (m) => m.threadId === thread.id),
    }))
    .filter((row) => row.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes);

  return (
    <>
      <section className="section">
        <div>
          <h2>Your Commitments</h2>
          <div className="sub">{openCount} open · {props.workedToday} worked on today</div>
        </div>
        <div>
          <div className="chips">
            {props.chips.map((chip) => (
              <button key={chip} className={`chip${props.filter === chip ? " active" : ""}`} onClick={() => props.setFilter(chip)}>
                {chip}
              </button>
            ))}
            <button className={`chip${props.showDone ? " active" : ""}`} onClick={() => props.setShowDone(!props.showDone)}>
              {props.showDone ? "Open" : "Completed"}
            </button>
            {ws.manualOrder ? (
              <button className="chip" onClick={() => props.onAction("autosort", "")}>
                Auto-sort
              </button>
            ) : null}
          </div>
          {props.items.map((item) => {
            const mins = minutesOnDay(ws.moments, toDateKey(now), (m) => m.commitmentId === item.id);
            return (
              <article
                key={item.id}
                className="commitment"
                draggable
                onDragStart={() => props.onDragStart(item.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => props.onDrop(item.id)}
              >
                <div className="meta">
                  <span className="handle">≡</span>
                  <span className="dot" style={{ background: priorityColor(item.priority) }} />
                  <span>{sourceIcon(item.source)}</span>
                  <span>{item.category} · {item.source}</span>
                  <span className="grow" />
                  <span>{relativeTime(item.updatedAt, now)}</span>
                  <span className="hover-actions">
                    <button className="mini" onClick={() => props.onAction("focus", item.id)}>Focus</button>
                    <button className="mini" onClick={() => props.onAction("remind", item.id)}>Remind</button>
                    <button className="mini" onClick={() => props.onAction("edit", item.id)}>Edit</button>
                    <button className="mini" onClick={() => props.onAction("done", item.id)}>{item.status === "done" ? "Reopen" : "Done"}</button>
                    <button className="mini" onClick={() => props.onAction("delete", item.id)}>Delete</button>
                  </span>
                </div>
                <h3 className="title">{item.title}</h3>
                {item.dueAt || item.dueLabel || item.priorityReason ? (
                  <p className="due">
                    {dueDisplay(item.dueAt, item.dueLabel, now)}
                    {item.priorityReason ? `  ${item.priority}: ${item.priorityReason}` : `  ${item.priority}`}
                  </p>
                ) : null}
                {mins > 0 || item.progressNote ? (
                  <p className="progress">👁 {formatDuration(mins)} on it today{item.progressNote ? ` · ${item.progressNote}` : ""}</p>
                ) : null}
                <p className="detail">{linkify(item.detail)}</p>
                {item.status === "done" ? (
                  <p className="muted">Closed by {item.doneBy || "you"}{item.doneWhy ? ` · ${item.doneWhy}` : ""}</p>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>

      <section className="section">
        <div>
          <h2>Your Day</h2>
          <div className="sub">Calendar and schedule</div>
        </div>
        <div className="card">
          <div className="row" style={{ padding: 12 }}>
            <button className="ghost" onClick={props.onAddEvent}>Add event</button>
            <button className="ghost" onClick={props.onImportIcs}>Import .ics</button>
          </div>
          {todayEvents.map((event) => (
            <div className="event" key={event.id}>
              <div className="bar" />
              <div>
                <strong>{event.title}</strong>
                <div className="muted">
                  {formatClock(new Date(event.start))} – {formatClock(new Date(event.end))} · {countdownLabel(new Date(event.start), now)}
                  {event.location ? ` · ${event.location}` : ""}
                </div>
                <div className="guests">{event.guests.map((g) => <span className="guest" key={g}>{g}</span>)}</div>
              </div>
              <button className="join" onClick={() => props.onJoin(event)}>Join</button>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div>
          <h2>Today So Far</h2>
          <div className="sub">{formatDuration(props.totalToday)} on screen</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <p className="muted">
            {threadTotals[0]
              ? `Most of today went to ${threadTotals[0].thread.name}, with ${formatDuration(props.totalToday)} logged across ${threadTotals.length} threads.`
              : "No work blocks yet. Start a focus timer or log a block."}
          </p>
          {props.liveThread ? <div className="nowline">● Now {props.liveThread.name}</div> : null}
          <DayBar moments={props.todayMoments} threads={ws.threads} dayKey={toDateKey(now)} now={now} onHover={setScrub} />
          {scrub ? <div className="muted">{scrub}</div> : null}
          {threadTotals.map(({ thread, minutes }) => (
            <div className="threadline" key={thread.id}>
              <span className="dot" style={{ background: thread.color }} />
              <span>{thread.name}</span>
              <div className="lane"><div className="block" style={{ width: `${Math.min(100, (minutes / Math.max(props.totalToday, 1)) * 100)}%`, background: thread.color, position: "absolute", inset: 0, right: "auto" }} /></div>
              <span className="muted">{formatDuration(minutes)}</span>
            </div>
          ))}
          <button className="ghost" style={{ marginTop: 12 }} onClick={props.onLog}>Log a work block</button>
        </div>
      </section>
    </>
  );
}

function DayPane({ ws, dayKey, now, onOpen }: { ws: Workspace; dayKey: string; now: Date; onOpen: (id: string) => void }) {
  const moments = liveMoments(ws, now).filter((m) => overlapsDay(m.start, m.end, dayKey));
  const groups = [
    ...ws.threads.map((thread) => ({ thread, items: moments.filter((m) => m.threadId === thread.id) })),
    { thread: { id: "none", name: "Not sorted yet", color: "#8B95A8", category: "", summary: "" }, items: moments.filter((m) => !m.threadId) },
  ].filter((g) => g.items.length);
  return (
    <div>
      <h2>{formatLongDate(parseDateKey(dayKey))}</h2>
      <DayBar moments={moments} threads={ws.threads} dayKey={dayKey} now={now} />
      {groups.map((group) => (
        <section className="card" key={group.thread.id} style={{ marginTop: 16, padding: 16 }}>
          <h3 style={{ marginTop: 0 }}>{group.thread.name}</h3>
          <div className="lane" style={{ marginBottom: 10 }}>
            {group.items.map((m) => {
              const clip = clipToDay(m.start, m.end, dayKey);
              if (!clip) return null;
              const dayStart = parseDateKey(dayKey).getTime();
              return (
                <div
                  key={m.id}
                  className="block"
                  style={{
                    position: "absolute",
                    left: `${((clip.start - dayStart) / 86400000) * 100}%`,
                    width: `${((clip.end - clip.start) / 86400000) * 100}%`,
                    background: group.thread.color,
                    top: 0,
                    bottom: 0,
                  }}
                />
              );
            })}
          </div>
          {group.items.map((m) => (
            <button key={m.id} className="moment" style={{ width: "100%", textAlign: "left", background: "transparent", border: 0 }} onClick={() => m.id !== "live" && onOpen(m.id)}>
              <strong>{formatClock(new Date(m.start))} – {formatClock(new Date(m.end))}</strong>
              <div className="muted">{m.note || "Work block"}</div>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

function TimelinePane({
  ws, dayKey, now, onZoom, onOpen, onEmpty,
}: {
  ws: Workspace; dayKey: string; now: Date; onZoom: (z: TimelineZoom) => void; onOpen: (id: string) => void; onEmpty: (start: string) => void;
}) {
  const moments = liveMoments(ws, now).filter((m) => overlapsDay(m.start, m.end, dayKey));
  const zoom = ws.timelineZoom;
  const latest = moments.reduce((max, m) => Math.max(max, new Date(m.end).getTime()), 0);
  const focusHour = latest ? new Date(latest).getHours() : now.getHours();
  const startHour = zoom === "minutes" ? Math.max(0, focusHour - 1) : zoom === "hours" ? 8 : 6;
  const endHour = zoom === "minutes" ? Math.min(24, startHour + 2) : zoom === "hours" ? 20 : 24;
  const span = (endHour - startHour) * 60;
  return (
    <div>
      <div className="row">
        <h2 style={{ margin: 0 }}>Timeline</h2>
        <div className="zoom">
          {(["day", "hours", "minutes"] as TimelineZoom[]).map((z) => (
            <button key={z} className={`chip${zoom === z ? " active" : ""}`} onClick={() => onZoom(z)}>{z}</button>
          ))}
        </div>
      </div>
      {ws.threads.map((thread) => {
        const items = moments.filter((m) => m.threadId === thread.id);
        const total = minutesOnDay(items, dayKey, () => true);
        return (
          <div className="timeline-lane" key={thread.id}>
            <div className="muted">{thread.name} · {formatDuration(total)}</div>
            <div
              className="timeline-track"
              onClick={(e) => {
                if ((e.target as HTMLElement).dataset.block) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = (e.clientX - rect.left) / rect.width;
                const mins = startHour * 60 + ratio * span;
                const start = parseDateKey(dayKey);
                start.setHours(Math.floor(mins / 60), Math.round(mins % 60), 0, 0);
                onEmpty(start.toISOString());
              }}
            >
              {items.map((m) => {
                const clip = clipToDay(m.start, m.end, dayKey);
                if (!clip) return null;
                const origin = parseDateKey(dayKey).getTime() + startHour * 3600000;
                const left = ((clip.start - origin) / (span * 60000)) * 100;
                const width = ((clip.end - clip.start) / (span * 60000)) * 100;
                if (left > 100 || left + width < 0) return null;
                return (
                  <button
                    key={m.id}
                    data-block="1"
                    className="timeline-block"
                    style={{ left: `${left}%`, width: `${Math.max(width, 1.5)}%`, background: thread.color }}
                    onClick={() => m.id !== "live" && onOpen(m.id)}
                  >
                    {m.note || thread.name}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CanvasPane({
  ws, dayKey, onMove, onOpen,
}: {
  ws: Workspace; dayKey: string; onMove: (id: string, x: number, y: number) => void; onOpen: (id: string) => void;
}) {
  const moments = ws.moments.filter((m) => overlapsDay(m.start, m.end, dayKey));
  return (
    <div>
      <h2>Canvas</h2>
      <p className="muted">Drag cards to rearrange how the day’s work connects.</p>
      <div className="canvas-board">
        {ws.threads.map((thread, i) => {
          const pos = ws.canvas[thread.id] || { x: 30 + (i % 3) * 240, y: 30 + Math.floor(i / 3) * 180 };
          const linked = ws.commitments.filter((c) => c.threadId === thread.id && c.status === "open").length;
          return (
            <div
              key={thread.id}
              className="canvas-card"
              style={{ left: pos.x, top: pos.y, borderColor: thread.color }}
              draggable
              onDragEnd={(e) => {
                const board = e.currentTarget.parentElement?.getBoundingClientRect();
                if (!board) return;
                onMove(thread.id, e.clientX - board.left - 40, e.clientY - board.top - 20);
              }}
            >
              <h3 style={{ color: thread.color }}>{thread.name}</h3>
              <div className="muted">{linked} open commitments</div>
              {moments.filter((m) => m.threadId === thread.id).slice(0, 3).map((m) => (
                <button key={m.id} className="mini" style={{ display: "block", marginTop: 6 }} onClick={() => onOpen(m.id)}>
                  {formatClock(new Date(m.start))} · {m.note || "Work"}
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ThreadsPane({
  ws, now, onCreate, onChange, onFocus,
}: {
  ws: Workspace; now: Date; onCreate: () => void; onChange: (thread: Thread) => void; onFocus: (id: string) => void;
}) {
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - 6);
  const ranked = ws.threads
    .map((thread) => {
      const minutes = ws.moments
        .filter((m) => m.threadId === thread.id && new Date(m.end) >= weekStart)
        .reduce((sum, m) => sum + minutesBetween(m.start, m.end), 0);
      return { thread, minutes };
    })
    .sort((a, b) => b.minutes - a.minutes);
  return (
    <div>
      <div className="row">
        <div>
          <h2 style={{ margin: 0 }}>Threads</h2>
          <div className="sub">{ranked.length} threads active in the week to {formatShortDate(now)} · ranked by time</div>
        </div>
        <button className="primary" onClick={onCreate}>New thread</button>
      </div>
      {ranked.map(({ thread, minutes }) => {
        const open = ws.commitments.filter((c) => c.threadId === thread.id && c.status === "open").length;
        const dayMoments = ws.moments.filter((m) => m.threadId === thread.id && overlapsDay(m.start, m.end, toDateKey(now)));
        return (
          <article className="card thread-row" key={thread.id} style={{ marginTop: 12 }}>
            <div className="row">
              <input value={thread.name} onChange={(e) => onChange({ ...thread, name: e.target.value })} />
              <input type="color" value={thread.color} onChange={(e) => onChange({ ...thread, color: e.target.value })} />
              <span className="chip">{thread.category}</span>
              <strong>{formatDuration(minutes)}</strong>
              <button className="mini" onClick={() => onFocus(thread.id)}>Focus</button>
            </div>
            <p className="muted">{thread.summary || "No summary yet."} · {open} open commitments</p>
            <div className="lane">
              {dayMoments.map((m) => {
                const clip = clipToDay(m.start, m.end, toDateKey(now));
                if (!clip) return null;
                const origin = parseDateKey(toDateKey(now)).getTime() + 6 * 3600000;
                return (
                  <div
                    key={m.id}
                    className="block"
                    style={{
                      position: "absolute",
                      left: `${((clip.start - origin) / (18 * 3600000)) * 100}%`,
                      width: `${((clip.end - clip.start) / (18 * 3600000)) * 100}%`,
                      background: thread.color,
                      top: 0,
                      bottom: 0,
                    }}
                  />
                );
              })}
            </div>
            <div className="ticks"><span>06:00</span><span>24:00</span></div>
          </article>
        );
      })}
    </div>
  );
}

function SearchPane({ ws, query, setQuery }: { ws: Workspace; query: string; setQuery: (v: string) => void }) {
  const q = query.trim().toLowerCase();
  const results = !q
    ? []
    : [
        ...ws.commitments.map((c) => ({ id: c.id, title: c.title, snippet: c.detail, source: c.source, at: c.updatedAt })),
        ...ws.events.map((e) => ({ id: e.id, title: e.title, snippet: e.notes || e.location, source: "Calendar", at: e.start })),
        ...ws.threads.map((t) => ({ id: t.id, title: t.name, snippet: t.summary, source: "Thread", at: new Date().toISOString() })),
        ...ws.moments.map((m) => ({ id: m.id, title: m.note || "Work block", snippet: m.note, source: "Activity", at: m.start })),
        ...ws.searchHits.map((h) => ({ id: h.id, title: h.title, snippet: h.snippet, source: h.source, at: h.at })),
      ].filter((item) => `${item.title} ${item.snippet}`.toLowerCase().includes(q));
  return (
    <div>
      <input className="searchbox" placeholder="Search everything you have seen" value={query} onChange={(e) => setQuery(e.target.value)} />
      {results.map((item) => (
        <article className="result" key={item.id}>
          <div className="meta"><span>{relativeTime(item.at)}</span><span className="chip">{item.source}</span></div>
          <h3 className="title" style={{ fontSize: 18 }}>{highlight(item.title, query)}</h3>
          <p className="detail">{highlight(item.snippet, query)}</p>
        </article>
      ))}
    </div>
  );
}

function WidgetView(props: {
  ws: Workspace;
  now: Date;
  openCommitments: Commitment[];
  nextEvent?: CalendarEvent;
  liveThread?: Thread;
  totalToday: number;
  todayMoments: Array<Moment & { sessionLive?: boolean }>;
  heroProps: { theme: "dark" | "light"; greeting: string; name: string; dateLabel: string; onRefresh: () => void };
  onAdd: () => void;
  onHealth: () => void;
  onDashboard: () => void;
  onToggle: (id: string) => void;
  onOpenAll: () => void;
  onHistory: () => void;
  onJoin: (event: CalendarEvent) => void;
}) {
  const top = props.openCommitments.slice(0, 5);
  const extra = Math.max(0, props.openCommitments.length - 5);
  const ranked = props.ws.threads
    .map((thread) => ({ thread, minutes: minutesOnDay(props.todayMoments, toDateKey(props.now), (m) => m.threadId === thread.id) }))
    .filter((r) => r.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 3);
  return (
    <div className="widget-shell">
      <div className="widget">
        <Hero compact {...props.heroProps} />
        <div className="widget-actions">
          <button onClick={props.onAdd}>✎ Add note</button>
          <button className="statuspill" onClick={props.onHealth}>
            <span className="dot" style={{ background: props.ws.health.ok ? "#3ddc97" : "#f0a05a" }} />
            {props.ws.health.label || "All fine"}
          </button>
          <button onClick={props.onDashboard}>Open dashboard</button>
        </div>
        <div className="card">
          <div className="whead">
            <h3>Commitments <span className="amberpill">{props.openCommitments.length}</span></h3>
            <button className="mini" onClick={props.onOpenAll}>See all ›</button>
          </div>
          {top.map((item) => {
            const mins = minutesOnDay(props.ws.moments, toDateKey(props.now), (m) => m.commitmentId === item.id);
            return (
              <div className="witem" key={item.id}>
                <span className="handle">≡</span>
                <span className="badge">{sourceIcon(item.source)}</span>
                <div>
                  <div className="name">{item.title}</div>
                  <div className="sub">
                    {dueDisplay(item.dueAt, item.dueLabel, props.now) || "No due time"} · {item.category}
                    {mins ? ` · ${formatDuration(mins)} today` : ""}
                  </div>
                </div>
                <button className="check" onClick={() => props.onToggle(item.id)} aria-label="Mark done" />
              </div>
            );
          })}
          {extra ? <div className="more">+ {extra} more</div> : null}
        </div>
        {props.nextEvent ? (
          <div className="card event">
            <div className="bar" />
            <div>
              <strong>{props.nextEvent.title}</strong>
              <div className="muted">
                {formatClock(new Date(props.nextEvent.start))} – {formatClock(new Date(props.nextEvent.end))} · {countdownLabel(new Date(props.nextEvent.start), props.now)}
              </div>
            </div>
            <button className="join" onClick={() => props.onJoin(props.nextEvent!)}>Join</button>
          </div>
        ) : null}
        <div className="card" style={{ padding: 14 }}>
          <div className="whead" style={{ padding: 0 }}>
            <h3>On screen today</h3>
            <button className="mini" onClick={props.onHistory}>Full history › {formatDuration(props.totalToday)}</button>
          </div>
          <div className="nowline">● Now {props.liveThread?.name || "Idle"}</div>
          <DayBar moments={props.todayMoments} threads={props.ws.threads} dayKey={toDateKey(props.now)} now={props.now} />
          {ranked.map(({ thread, minutes }) => (
            <div className="threadline" key={thread.id}>
              <span className="dot" style={{ background: thread.color }} />
              <span className="sub">{thread.name}</span>
              <div className="lane"><div style={{ width: `${Math.min(100, (minutes / Math.max(props.totalToday, 1)) * 100)}%`, background: thread.color, height: "100%" }} /></div>
              <span className="muted">{formatDuration(minutes)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ModalHost(props: {
  modal: NonNullable<Modal>;
  ws: Workspace;
  now: Date;
  workspaceId: string;
  accessKey: string;
  syncToken: string;
  sync: SyncStatus | null;
  onClose: () => void;
  onAddParsed: (items: ParsedCommitment[]) => void;
  onSaveCommitment: (item: Commitment) => void;
  onDone: (id: string, why: string) => void;
  onRemind: (id: string, at: string) => void;
  onSaveEvent: (event: CalendarEvent) => void;
  onSaveMoment: (moment: Moment) => void;
  onRegenerate: () => Promise<void>;
  onTheme: (theme: "dark" | "light") => void;
  onExport: () => void;
  onImportJson: (file: File) => void;
  onImportIcs: (file: File) => void;
}) {
  const { modal, ws } = props;
  const [text, setText] = useState("");
  const [why, setWhy] = useState("");
  const parsed = modal.kind === "note" ? parseNoteText(text, props.now) : [];
  const editing = modal.kind === "edit" ? ws.commitments.find((c) => c.id === modal.id) : null;
  const [draft, setDraft] = useState<Commitment | null>(editing || null);
  const eventDraft = modal.kind === "event" ? ws.events.find((e) => e.id === modal.id) : undefined;
  const moment = modal.kind === "detail" ? ws.moments.find((m) => m.id === modal.momentId) : undefined;
  const workspaceUrl =
    typeof window !== "undefined" ? `${window.location.origin}/?w=${props.workspaceId}#k=${props.accessKey}` : "";
  const setup = `curl -X POST "$TASKS_URL/api/sync" -H "Authorization: Bearer $TASKS_SYNC_TOKEN" -H "Content-Type: application/json" --data-binary @kirana-tasks.json`;

  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {modal.kind === "note" ? (
          <>
            <h2>Add note / Paste chat</h2>
            <p className="muted">Type a task or paste a chat, email, or meeting snippet. Review the extracted commitment, then add it.</p>
            <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Today 17:00 P1: send the revised proposal because they need it before Friday" />
            {parsed.map((item, i) => (
              <div className="card" key={i} style={{ padding: 12, marginBottom: 8 }}>
                <strong>{item.title}</strong>
                <div className="due">{item.dueLabel || "No due time"} · {item.priority} · {item.category} · {item.source}</div>
                <div className="muted">{item.detail}</div>
              </div>
            ))}
            <div className="row">
              <button className="primary" disabled={!parsed.length} onClick={() => { props.onAddParsed(parsed); props.onClose(); }}>Add {parsed.length || ""}</button>
              <button className="ghost" onClick={props.onClose}>Cancel</button>
            </div>
          </>
        ) : null}

        {modal.kind === "edit" && draft ? (
          <>
            <h2>Edit commitment</h2>
            <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <textarea rows={4} value={draft.detail} onChange={(e) => setDraft({ ...draft, detail: e.target.value })} />
            <div className="row">
              <select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value as Commitment["priority"] })}>
                <option>P1</option><option>P2</option><option>P3</option>
              </select>
              <input value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
              <input value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })} />
            </div>
            <input value={draft.priorityReason} onChange={(e) => setDraft({ ...draft, priorityReason: e.target.value })} placeholder="Priority reason" />
            <button className="primary" onClick={() => { props.onSaveCommitment({ ...draft, updatedAt: new Date().toISOString() }); props.onClose(); }}>Save</button>
          </>
        ) : null}

        {modal.kind === "done" ? (
          <>
            <h2>Mark done</h2>
            <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="How was this closed?" />
            <button className="primary" onClick={() => { props.onDone(modal.id, why); props.onClose(); }}>Complete</button>
          </>
        ) : null}

        {modal.kind === "remind" ? (
          <>
            <h2>Set reminder</h2>
            <input type="datetime-local" onChange={(e) => setText(e.target.value)} />
            <button className="primary" onClick={() => { if (text) props.onRemind(modal.id, new Date(text).toISOString()); props.onClose(); }}>Save reminder</button>
          </>
        ) : null}

        {modal.kind === "event" ? (
          <EventForm initial={eventDraft} onSave={(event) => { props.onSaveEvent(event); props.onClose(); }} />
        ) : null}

        {modal.kind === "moment" ? (
          <MomentForm ws={ws} start={modal.start} threadId={modal.threadId} onSave={(m) => { props.onSaveMoment(m); props.onClose(); }} />
        ) : null}

        {modal.kind === "detail" && moment ? (
          <>
            <h2>Work moment</h2>
            <p>{moment.note || "No note"}</p>
            <p className="muted">{formatClock(new Date(moment.start))} – {formatClock(new Date(moment.end))} · {formatDuration(minutesBetween(moment.start, moment.end))}</p>
            <button className="ghost" onClick={props.onClose}>Close</button>
          </>
        ) : null}

        {modal.kind === "health" ? (
          <>
            <h2>{ws.health.label}</h2>
            <p>{ws.health.detail}</p>
            <p className={props.sync?.connected ? "ok" : "warn"}>
              {props.sync?.connected
                ? `Mac Companion connected · synced ${props.sync.last_synced_at ? relativeTime(props.sync.last_synced_at, props.now) : "just now"}`
                : "Web-only mode"}
            </p>
            <div className="row">
              <button className="primary" onClick={() => { props.onClose(); }}>Close</button>
            </div>
          </>
        ) : null}

        {modal.kind === "companion" ? (
          <>
            <h2>Connect Mac Companion</h2>
            <p className={props.sync?.connected ? "ok" : "warn"}>
              {props.sync?.connected
                ? `Mac Companion connected · synced ${props.sync.last_synced_at ? relativeTime(props.sync.last_synced_at, props.now) : "just now"}`
                : "Web-only mode"}
            </p>
            {props.sync?.device_name ? <p className="muted">{props.sync.device_name} · {props.sync.companion_version}</p> : null}
            <p className="muted">Workspace URL</p>
            <div className="token">{workspaceUrl}</div>
            <p className="muted">Sync token</p>
            <div className="token">{props.syncToken}</div>
            <div className="row">
              <button className="ghost" onClick={() => navigator.clipboard.writeText(props.syncToken)}>Copy token</button>
              <button className="ghost" onClick={() => navigator.clipboard.writeText(workspaceUrl)}>Copy URL</button>
              <button className="ghost" onClick={() => void props.onRegenerate()}>Regenerate token</button>
            </div>
            <p className="muted">One-line setup</p>
            <div className="token">{setup}</div>
            <ol className="steps">
              <li>Open <code>TasksCompanion.dmg</code> and drag it to Applications.</li>
              <li>Grant Screen Recording and Full Disk Access in macOS System Settings.</li>
              <li>Paste your Sync Token to start automatic WhatsApp, Gmail, and On-Screen sync.</li>
            </ol>
            <p className="muted">Until the companion is installed, Add note, Focus Timer, .ics import, and JSON import/export keep working.</p>
            <button className="primary" onClick={props.onClose}>Done</button>
          </>
        ) : null}

        {modal.kind === "settings" ? (
          <>
            <h2>Settings</h2>
            <div className="row">
              <button className="ghost" onClick={() => props.onTheme(ws.theme === "dark" ? "light" : "dark")}>
                Switch to {ws.theme === "dark" ? "light" : "dark"} mode
              </button>
              <button className="ghost" onClick={props.onExport}>Export JSON</button>
              <label className="ghost">
                Import JSON
                <input className="hidden-file" type="file" accept="application/json" onChange={(e) => e.target.files?.[0] && props.onImportJson(e.target.files[0])} />
              </label>
              <label className="ghost">
                Import .ics
                <input className="hidden-file" type="file" accept=".ics,text/calendar" onChange={(e) => e.target.files?.[0] && props.onImportIcs(e.target.files[0])} />
              </label>
            </div>
            <p className="muted">Workspace ID: {props.workspaceId}</p>
            <button className="primary" onClick={props.onClose}>Close</button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function EventForm({ initial, onSave }: { initial?: CalendarEvent; onSave: (event: CalendarEvent) => void }) {
  const [title, setTitle] = useState(initial?.title || "");
  const [start, setStart] = useState(initial ? initial.start.slice(0, 16) : "");
  const [end, setEnd] = useState(initial ? initial.end.slice(0, 16) : "");
  const [url, setUrl] = useState(initial?.url || "");
  return (
    <>
      <h2>{initial ? "Edit event" : "Add event"}</h2>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
      <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
      <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Meeting link" />
      <button
        className="primary"
        onClick={() =>
          onSave({
            id: initial?.id || uid("evt"),
            title: title || "Untitled event",
            start: new Date(start || Date.now()).toISOString(),
            end: new Date(end || Date.now() + 30 * 60000).toISOString(),
            location: initial?.location || "",
            url,
            guests: initial?.guests || [],
            notes: initial?.notes || "",
          })
        }
      >
        Save event
      </button>
    </>
  );
}

function MomentForm({
  ws, start, threadId, onSave,
}: {
  ws: Workspace; start?: string; threadId?: string | null; onSave: (moment: Moment) => void;
}) {
  const initialStart = start ? start.slice(0, 16) : "";
  const [note, setNote] = useState("");
  const [from, setFrom] = useState(initialStart);
  const [to, setTo] = useState("");
  const [thread, setThread] = useState(threadId || ws.threads[0]?.id || "");
  return (
    <>
      <h2>Log a work block</h2>
      <select value={thread} onChange={(e) => setThread(e.target.value)}>
        {ws.threads.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
      <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened" />
      <button
        className="primary"
        onClick={() =>
          onSave({
            id: uid("m"),
            threadId: thread || null,
            commitmentId: null,
            start: new Date(from || Date.now() - 30 * 60000).toISOString(),
            end: new Date(to || Date.now()).toISOString(),
            note,
            source: "manual",
          })
        }
      >
        Save block
      </button>
    </>
  );
}

function linkify(text: string) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, i) => {
    const url = safeHttpUrl(part);
    return url ? <a key={i} href={url} target="_blank" rel="noopener noreferrer">{part}</a> : <span key={i}>{part}</span>;
  });
}

function highlight(text: string, query: string) {
  if (!query.trim()) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark>{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
}
