import { sql } from "./db";
import { hashAccessKey, isAccessKey, randomId, secretsMatch } from "./ids";
import { coerceWorkspace } from "./kirana";
import { createSampleWorkspace } from "./sample";
import type { SyncStatus, Workspace } from "./types";

export type WorkspaceRow = {
  id: string;
  payload: Workspace;
  sync_token: string;
  last_synced_at: string | null;
  companion_version: string | null;
  device_name: string | null;
  updated_at: string;
};

const CONNECTED_MS = 15 * 60 * 1000;
const MAX_WORKSPACES = 100;

export class WorkspaceLimitError extends Error {
  constructor() {
    super("workspace limit reached");
    this.name = "WorkspaceLimitError";
  }
}

function parsePayload(value: unknown): Workspace {
  if (typeof value === "string") {
    try {
      return coerceWorkspace(JSON.parse(value));
    } catch {
      return createSampleWorkspace();
    }
  }
  return coerceWorkspace(value);
}

function rowFrom(record: Record<string, unknown>): WorkspaceRow {
  return {
    id: String(record.id),
    payload: parsePayload(record.payload),
    sync_token: String(record.sync_token || ""),
    last_synced_at: record.last_synced_at ? new Date(String(record.last_synced_at)).toISOString() : null,
    companion_version: record.companion_version ? String(record.companion_version) : null,
    device_name: record.device_name ? String(record.device_name) : null,
    updated_at: record.updated_at ? new Date(String(record.updated_at)).toISOString() : new Date().toISOString(),
  };
}

export function statusFrom(row: WorkspaceRow | null): SyncStatus {
  if (!row?.last_synced_at) {
    return {
      connected: false,
      last_synced_at: null,
      companion_version: null,
      device_name: null,
      lastSyncedAt: null,
      companionVersion: null,
      deviceName: null,
    };
  }
  const age = Date.now() - new Date(row.last_synced_at).getTime();
  return {
    connected: age <= CONNECTED_MS,
    last_synced_at: row.last_synced_at,
    companion_version: row.companion_version,
    device_name: row.device_name,
    lastSyncedAt: row.last_synced_at,
    companionVersion: row.companion_version,
    deviceName: row.device_name,
  };
}

export async function createWorkspace(seed?: unknown): Promise<{ row: WorkspaceRow; accessKey: string }> {
  const counts = await sql<{ count: number | string }>("select count(*)::int as count from workspaces");
  if (Number(counts[0]?.count ?? 0) >= MAX_WORKSPACES) throw new WorkspaceLimitError();
  const id = randomId(16);
  const token = randomId(24);
  const accessKey = randomId(32);
  const payload = seed ? coerceWorkspace(seed) : createSampleWorkspace();
  await sql(
    `insert into workspaces (id, payload, sync_token, access_key_hash, updated_at)
     values ($1, $2::jsonb, $3, $4, now())`,
    [id, JSON.stringify(payload), token, hashAccessKey(accessKey)],
  );
  const row = await getWorkspace(id);
  if (!row) throw new Error("workspace create failed");
  return { row, accessKey };
}

export async function getAuthorizedWorkspace(id: string, accessKey: string): Promise<WorkspaceRow | null> {
  if (!isAccessKey(accessKey)) return null;
  const rows = await sql<Record<string, unknown>>(
    `select id, payload, sync_token, access_key_hash, last_synced_at, companion_version, device_name, updated_at
     from workspaces where id = $1`,
    [id],
  );
  const record = rows[0];
  if (!record) return null;
  if (!secretsMatch(String(record.access_key_hash || ""), hashAccessKey(accessKey))) return null;
  return rowFrom(record);
}

export async function getWorkspace(id: string): Promise<WorkspaceRow | null> {
  const rows = await sql<Record<string, unknown>>(
    `select id, payload, sync_token, last_synced_at, companion_version, device_name, updated_at
     from workspaces where id = $1`,
    [id],
  );
  return rows[0] ? rowFrom(rows[0]) : null;
}

export async function getWorkspaceByToken(token: string): Promise<WorkspaceRow | null> {
  const rows = await sql<Record<string, unknown>>(
    `select id, payload, sync_token, last_synced_at, companion_version, device_name, updated_at
     from workspaces where sync_token = $1`,
    [token],
  );
  return rows[0] ? rowFrom(rows[0]) : null;
}

export async function saveWorkspace(id: string, payload: Workspace): Promise<void> {
  await sql(`update workspaces set payload = $2::jsonb, updated_at = now() where id = $1`, [
    id,
    JSON.stringify(payload),
  ]);
}

export async function regenerateToken(id: string, currentToken: string): Promise<string | null> {
  const row = await getWorkspace(id);
  if (!row || !secretsMatch(row.sync_token, currentToken)) return null;
  const token = randomId(24);
  const updated = await sql<{ sync_token: string }>(
    `update workspaces set sync_token = $2, updated_at = now()
     where id = $1 and sync_token = $3
     returning sync_token`,
    [id, token, currentToken],
  );
  return updated[0]?.sync_token ?? null;
}

export async function saveSnapshot(
  token: string,
  payload: Workspace,
  meta: { companionVersion: string | null; deviceName: string | null; syncedAt?: string | null },
): Promise<WorkspaceRow | null> {
  await sql(
    `update workspaces
     set payload = $2::jsonb,
         last_synced_at = coalesce($5::timestamptz, now()),
         companion_version = $3,
         device_name = $4,
         updated_at = now()
     where sync_token = $1`,
    [token, JSON.stringify(payload), meta.companionVersion, meta.deviceName, meta.syncedAt ?? null],
  );
  return getWorkspaceByToken(token);
}
