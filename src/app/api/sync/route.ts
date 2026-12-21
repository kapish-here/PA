import { handleSnapshot } from "@/lib/snapshot";
import { bearerToken, isWorkspaceId } from "@/lib/ids";
import { clientKey, rateLimit, tooMany } from "@/lib/limits";
import { getWorkspace, getWorkspaceByToken, statusFrom } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleSnapshot(request);
}

export async function GET(request: Request) {
  if (!rateLimit(`sync-status:${clientKey(request)}`, 60, 60 * 1000)) return tooMany(60);
  const token = bearerToken(request.headers.get("authorization"));
  const headerId = request.headers.get("x-workspace-id")?.trim() ?? "";
  const row = token
    ? await getWorkspaceByToken(token)
    : isWorkspaceId(headerId)
      ? await getWorkspace(headerId)
      : null;
  if (!token && !isWorkspaceId(headerId)) {
    return Response.json({ error: "missing credentials" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  if (!row) {
    return Response.json({ error: "not found" }, { status: 404, headers: { "cache-control": "private, no-store" } });
  }
  return Response.json(statusFrom(row), { headers: { "cache-control": "private, no-store" } });
}
