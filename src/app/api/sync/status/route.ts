import { bearerToken, isAccessKey, isWorkspaceId } from "@/lib/ids";
import { clientKey, rateLimit, tooMany } from "@/lib/limits";
import { getAuthorizedWorkspace, getWorkspaceByToken, statusFrom } from "@/lib/store";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export async function GET(request: Request) {
  if (!rateLimit(`sync-status:${clientKey(request)}`, 60, 60 * 1000)) return tooMany(60);
  const token = bearerToken(request.headers.get("authorization"));
  const headerId = request.headers.get("x-workspace-id")?.trim() ?? "";
  const headerKey = request.headers.get("x-workspace-key")?.trim() ?? "";
  const row = token
    ? await getWorkspaceByToken(token)
    : isWorkspaceId(headerId) && isAccessKey(headerKey)
      ? await getAuthorizedWorkspace(headerId, headerKey)
      : null;
  if (!token && !(isWorkspaceId(headerId) && isAccessKey(headerKey))) return json({ error: "missing credentials" }, 401);
  if (!row) return json({ error: "not found" }, 404);
  return json(statusFrom(row));
}
