import { createWorkspace, getAuthorizedWorkspace, saveWorkspace, statusFrom, WorkspaceLimitError } from "@/lib/store";
import { isAccessKey, isWorkspaceId } from "@/lib/ids";
import { coerceWorkspace } from "@/lib/kirana";
import { clientKey, rateLimit, readLimitedText, tooMany } from "@/lib/limits";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

function credentials(request: Request): { id: string; key: string } | null {
  const id = request.headers.get("x-workspace-id")?.trim() ?? "";
  const key = request.headers.get("x-workspace-key")?.trim() ?? "";
  if (!isWorkspaceId(id) || !isAccessKey(key)) return null;
  return { id, key };
}

export async function POST(request: Request) {
  if (!rateLimit(`create:${clientKey(request)}`, 8, 10 * 60 * 1000)) return tooMany(600);
  const body = await readLimitedText(request);
  if (!body.ok) return json({ error: "payload too large" }, 413);
  let seed: unknown = undefined;
  if (body.text.trim()) {
    try {
      seed = JSON.parse(body.text);
    } catch {
      return json({ error: "invalid json" }, 400);
    }
  }
  try {
    const created = await createWorkspace(
      seed && typeof seed === "object" ? (seed as { workspace?: unknown }).workspace ?? seed : undefined,
    );
    return json({
      id: created.row.id,
      accessKey: created.accessKey,
      syncToken: created.row.sync_token,
      workspace: created.row.payload,
      sync: statusFrom(created.row),
    });
  } catch (error) {
    if (error instanceof WorkspaceLimitError) return tooMany(3600);
    throw error;
  }
}

export async function GET(request: Request) {
  const creds = credentials(request);
  if (!creds) return json({ error: "missing workspace" }, 401);
  if (!rateLimit(`read:${clientKey(request)}:${creds.id}`, 60, 60 * 1000)) return tooMany(60);
  const row = await getAuthorizedWorkspace(creds.id, creds.key);
  if (!row) return json({ error: "unauthorized" }, 401);
  return json({
    id: row.id,
    syncToken: row.sync_token,
    workspace: row.payload,
    sync: statusFrom(row),
    updatedAt: row.updated_at,
  });
}

export async function PUT(request: Request) {
  const creds = credentials(request);
  if (!creds) return json({ error: "missing workspace" }, 401);
  if (!rateLimit(`write:${clientKey(request)}:${creds.id}`, 120, 60 * 1000)) return tooMany(60);
  const row = await getAuthorizedWorkspace(creds.id, creds.key);
  if (!row) return json({ error: "unauthorized" }, 401);
  const body = await readLimitedText(request);
  if (!body.ok) return json({ error: "payload too large" }, 413);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.text);
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const workspace = coerceWorkspace(
    parsed && typeof parsed === "object" && "workspace" in (parsed as object)
      ? (parsed as { workspace: unknown }).workspace
      : parsed,
  );
  await saveWorkspace(creds.id, workspace);
  return json({ ok: true, updatedAt: new Date().toISOString() });
}
