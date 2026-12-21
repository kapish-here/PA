import { bearerToken } from "./ids";
import { applyKiranaPayload } from "./kirana";
import { clientKey, MAX_PAYLOAD_BYTES, payloadTooLarge, rateLimit, tooMany } from "./limits";
import { getWorkspaceByToken, saveSnapshot, statusFrom } from "./store";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

function pickString(root: Record<string, unknown>, keys: string[], fallback: string): string {
  for (const key of keys) {
    const value = root[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 80);
  }
  return fallback;
}

function pickSyncedAt(root: Record<string, unknown>): string | null {
  for (const key of ["synced_at", "syncedAt", "last_synced_at", "lastSyncedAt"]) {
    const value = root[key];
    if (typeof value === "string" && value.trim()) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return date.toISOString();
    }
  }
  return null;
}

export async function handleSnapshot(request: Request) {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return json({ error: "missing bearer token" }, 401);
  if (!rateLimit(`sync:${clientKey(request)}:${token}`, 30, 60 * 1000)) return tooMany(60);
  const row = await getWorkspaceByToken(token);
  if (!row) return json({ error: "invalid token" }, 401);

  if (payloadTooLarge(request)) return json({ error: "payload too large" }, 413);
  const text = await request.text();
  if (text.length > MAX_PAYLOAD_BYTES) return json({ error: "payload too large" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: "invalid json" }, 400);
  }

  const root = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const next = applyKiranaPayload(row.payload, body);
  const saved = await saveSnapshot(token, next, {
    companionVersion: pickString(root, ["companion_version", "companionVersion"], "companion"),
    deviceName: pickString(root, ["device_name", "deviceName"], "Mac"),
    syncedAt: pickSyncedAt(root),
  });
  if (!saved) return json({ error: "sync failed" }, 500);
  const sync = statusFrom(saved);
  return json({
    ok: true,
    workspace_id: saved.id,
    workspaceId: saved.id,
    last_synced_at: saved.last_synced_at,
    lastSyncedAt: saved.last_synced_at,
    sync,
  });
}
