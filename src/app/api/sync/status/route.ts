import { bearerToken, isWorkspaceId } from "@/lib/ids";
import { getWorkspace, getWorkspaceByToken, statusFrom } from "@/lib/store";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export async function GET(request: Request) {
  const token = bearerToken(request.headers.get("authorization"));
  const headerId = request.headers.get("x-workspace-id")?.trim() ?? "";
  const row = token
    ? await getWorkspaceByToken(token)
    : isWorkspaceId(headerId)
      ? await getWorkspace(headerId)
      : null;
  if (!token && !isWorkspaceId(headerId)) return json({ error: "missing credentials" }, 401);
  if (!row) return json({ error: "not found" }, 404);
  return json(statusFrom(row));
}
