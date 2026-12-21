import { isWorkspaceId } from "@/lib/ids";
import { getWorkspace, regenerateToken } from "@/lib/store";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const id = request.headers.get("x-workspace-id")?.trim() ?? "";
  if (!isWorkspaceId(id)) return json({ error: "missing workspace" }, 401);
  const row = await getWorkspace(id);
  if (!row) return json({ error: "not found" }, 404);
  const syncToken = await regenerateToken(id);
  return json({ syncToken });
}
