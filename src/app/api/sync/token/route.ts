import { bearerToken, isAccessKey, isWorkspaceId } from "@/lib/ids";
import { clientKey, rateLimit, tooMany } from "@/lib/limits";
import { getAuthorizedWorkspace, regenerateToken } from "@/lib/store";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const id = request.headers.get("x-workspace-id")?.trim() ?? "";
  const key = request.headers.get("x-workspace-key")?.trim() ?? "";
  const current = bearerToken(request.headers.get("authorization"));
  if (!isWorkspaceId(id) || !isAccessKey(key) || !current) return json({ error: "missing credentials" }, 401);
  if (!rateLimit(`token:${clientKey(request)}:${id}`, 10, 60 * 60 * 1000)) return tooMany(3600);
  const row = await getAuthorizedWorkspace(id, key);
  if (!row) return json({ error: "unauthorized" }, 401);
  const syncToken = await regenerateToken(id, current);
  if (!syncToken) return json({ error: "unauthorized" }, 401);
  return json({ syncToken });
}
