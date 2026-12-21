import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function randomId(bytes = 18): string {
  return randomBytes(bytes).toString("hex");
}

export function hashAccessKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function secretsMatch(stored: string, presented: string): boolean {
  const left = Buffer.from(stored);
  const right = Buffer.from(presented);
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function isWorkspaceId(value: string): boolean {
  return /^[a-f0-9]{24,64}$/i.test(value);
}

export function isSyncToken(value: string): boolean {
  return /^[a-f0-9]{32,80}$/i.test(value);
}

export function isAccessKey(value: string): boolean {
  return /^[a-f0-9]{64}$/i.test(value);
}

export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/^Bearer\s+([a-f0-9]{32,80})$/i);
  return match ? match[1] : null;
}
