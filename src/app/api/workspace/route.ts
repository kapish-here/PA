import { createWorkspace, getWorkspace, saveWorkspace, statusFrom } from "@/lib/store";
import { isWorkspaceId } from "@/lib/ids";
import { coerceWorkspace } from "@/lib/kirana";
import { clientKey, MAX_PAYLOAD_BYTES, payloadTooLarge, rateLimit, tooMany } from "@/lib/limits";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

function workspaceId(request: Request): string | null {
  const header = request.headers.get("x-workspace-id")?.trim() ?? "";
  return isWorkspaceId(header) ? header : null;
}

export async function POST(request: Request) {
  if (!rateLimit(`create:${clientKey(request)}`, 8, 10 * 60 * 1000)) return tooMany(600);
  if (payloadTooLarge(request)) return json({ error: "payload too large" }, 413);
  const text = await request.text();
  if (text.length > MAX_PAYLOAD_BYTES) return json({ error: "payload too large" }, 413);
  let seed: unknown = undefined;
  if (text.trim()) {
    try {
      seed = JSON.parse(text);
    } catch {
      return json({ error: "invalid json" }, 400);
    }
  }
  const row = await createWorkspace(seed && typeof seed === "object" ? (seed as { workspace?: unknown }).workspace ?? seed : undefined);
  return json({
    id: row.id,
    syncToken: row.sync_token,
    workspace: row.payload,
    sync: statusFrom(row),
  });
}

export async function GET(request: Request) {
  const id = workspaceId(request);
  if (!id) return json({ error: "missing workspace" }, 401);
  if (!rateLimit(`read:${clientKey(request)}:${id}`, 60, 60 * 1000)) return tooMany(60);
  const row = await getWorkspace(id);
  if (!row) return json({ error: "not found" }, 404);
  return json({
    id: row.id,
    syncToken: row.sync_token,
    workspace: row.payload,
    sync: statusFrom(row),
    updatedAt: row.updated_at,
  });
}

export async function PUT(request: Request) {
  const id = workspaceId(request);
  if (!id) return json({ error: "missing workspace" }, 401);
  if (!rateLimit(`write:${clientKey(request)}:${id}`, 120, 60 * 1000)) return tooMany(60);
  const row = await getWorkspace(id);
  if (!row) return json({ error: "not found" }, 404);
  if (payloadTooLarge(request)) return json({ error: "payload too large" }, 413);
  const text = await request.text();
  if (text.length > MAX_PAYLOAD_BYTES) return json({ error: "payload too large" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const workspace = coerceWorkspace(
    body && typeof body === "object" && "workspace" in (body as object)
      ? (body as { workspace: unknown }).workspace
      : body,
  );
  await saveWorkspace(id, workspace);
  return json({ ok: true, updatedAt: new Date().toISOString() });
}
