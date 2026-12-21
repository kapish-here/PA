import { sql } from "./db";
import { randomId } from "./ids";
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

export async function createWorkspace(seed?: unknown): Promise<WorkspaceRow> {
  const id = randomId(16);
  const token = randomId(24);
  const payload = seed ? coerceWorkspace(seed) : createSampleWorkspace();
  await sql(
    `insert into workspaces (id, payload, sync_token, updated_at)
     values ($1, $2::jsonb, $3, now())`,
    [id, JSON.stringify(payload), token],
  );
  const row = await getWorkspace(id);
  if (!row) throw new Error("workspace create failed");
  return row;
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

export async function regenerateToken(id: string): Promise<string> {
  const token = randomId(24);
  await sql(`update workspaces set sync_token = $2, updated_at = now() where id = $1`, [id, token]);
  return token;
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
