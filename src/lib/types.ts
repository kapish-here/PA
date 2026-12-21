export type Priority = "P1" | "P2" | "P3";
export type CommitmentStatus = "open" | "done";
export type Pane = "tasks" | "day" | "timeline" | "canvas" | "threads" | "search";
export type ViewMode = "dashboard" | "widget";
export type ThemeMode = "dark" | "light";
export type TimelineZoom = "day" | "hours" | "minutes";

export type Commitment = {
  id: string;
  title: string;
  detail: string;
  priority: Priority;
  priorityReason: string;
  dueAt: string | null;
  dueLabel: string;
  category: string;
  source: string;
  status: CommitmentStatus;
  createdAt: string;
  updatedAt: string;
  doneAt: string | null;
  doneBy: string | null;
  doneWhy: string | null;
  threadId: string | null;
  reminderAt: string | null;
  sortIndex: number;
  progressNote: string;
};

export type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  location: string;
  url: string;
  guests: string[];
  notes: string;
};

export type Thread = {
  id: string;
  name: string;
  color: string;
  category: string;
  summary: string;
};

export type Moment = {
  id: string;
  threadId: string | null;
  commitmentId: string | null;
  start: string;
  end: string;
  note: string;
  source: "timer" | "manual" | "sample" | "companion";
};

export type FocusSession = {
  threadId: string | null;
  commitmentId: string | null;
  startedAt: string;
  note: string;
};

export type SearchHit = {
  id: string;
  title: string;
  snippet: string;
  source: string;
  at: string;
  kind: string;
};

export type TrackingState = {
  totalMinutes: number | null;
  activeThread: string | null;
};

export type HealthState = {
  ok: boolean;
  label: string;
  detail: string;
};

export type CanvasLayout = Record<string, { x: number; y: number }>;

export type Workspace = {
  version: 1;
  profile: {
    name: string;
    sample: boolean;
    bannerDismissed: boolean;
  };
  theme: ThemeMode;
  view: ViewMode;
  pane: Pane;
  selectedDate: string;
  timelineZoom: TimelineZoom;
  manualOrder: boolean;
  commitments: Commitment[];
  events: CalendarEvent[];
  threads: Thread[];
  moments: Moment[];
  session: FocusSession | null;
  canvas: CanvasLayout;
  searchHits: SearchHit[];
  tracking: TrackingState;
  health: HealthState;
};

export type ParsedCommitment = {
  title: string;
  detail: string;
  priority: Priority;
  priorityReason: string;
  dueAt: string | null;
  dueLabel: string;
  category: string;
  source: string;
};

export type SyncStatus = {
  connected: boolean;
  last_synced_at: string | null;
  companion_version: string | null;
  device_name: string | null;
  lastSyncedAt: string | null;
  companionVersion: string | null;
  deviceName: string | null;
};
