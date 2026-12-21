import type { Commitment, Priority } from "./types";

const PRIORITY_RANK: Record<Priority, number> = { P1: 0, P2: 1, P3: 2 };

export function compareCommitments(a: Commitment, b: Commitment): number {
  const aDue = a.dueAt ? new Date(a.dueAt).getTime() : Number.POSITIVE_INFINITY;
  const bDue = b.dueAt ? new Date(b.dueAt).getTime() : Number.POSITIVE_INFINITY;
  if (aDue !== bDue) return aDue - bDue;
  const pr = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  if (pr !== 0) return pr;
  return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
}

export function sortCommitments(items: Commitment[], manualOrder: boolean): Commitment[] {
  const copy = [...items];
  if (manualOrder) {
    copy.sort((a, b) => a.sortIndex - b.sortIndex || compareCommitments(a, b));
    return copy;
  }
  copy.sort(compareCommitments);
  return copy;
}

export function priorityColor(priority: Priority): string {
  if (priority === "P1") return "#F0A05A";
  if (priority === "P2") return "#5B8DEF";
  return "#8B95A8";
}
