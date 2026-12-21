const buckets = new Map<string, { count: number; resetAt: number }>();

export const MAX_PAYLOAD_BYTES = 1_500_000;

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  return forwarded || realIp || "local";
}

export function payloadTooLarge(request: Request, maxBytes = MAX_PAYLOAD_BYTES): boolean {
  const length = Number(request.headers.get("content-length") ?? "");
  return Number.isFinite(length) && length > maxBytes;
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
