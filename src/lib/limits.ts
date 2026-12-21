const buckets = new Map<string, { count: number; resetAt: number }>();

export const MAX_PAYLOAD_BYTES = 1_500_000;

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "local";
}

export function payloadTooLarge(request: Request, maxBytes = MAX_PAYLOAD_BYTES): boolean {
  const header = request.headers.get("content-length");
  if (header === null) return false;
  const length = Number(header);
  return !Number.isFinite(length) || length < 0 || length > maxBytes;
}

export async function readLimitedText(
  request: Request,
  maxBytes = MAX_PAYLOAD_BYTES,
): Promise<{ ok: true; text: string } | { ok: false }> {
  if (payloadTooLarge(request, maxBytes)) {
    await request.body?.cancel().catch(() => undefined);
    return { ok: false };
  }
  if (!request.body) return { ok: true, text: "" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return { ok: false };
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [entry, bucket] of buckets) {
      if (now >= bucket.resetAt) buckets.delete(entry);
    }
  }
  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

export function tooMany(retryAfterSeconds = 60): Response {
  return Response.json(
    { error: "too many requests" },
    {
      status: 429,
      headers: {
        "cache-control": "private, no-store",
        "retry-after": String(retryAfterSeconds),
      },
    },
  );
}
