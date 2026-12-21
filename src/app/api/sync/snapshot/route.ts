import { handleSnapshot } from "@/lib/snapshot";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleSnapshot(request);
}
