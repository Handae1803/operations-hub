import { createHash } from "node:crypto";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
type Attempt = { count: number; until: number };
const state = globalThis as typeof globalThis & { apLoginAttempts?: Map<string, Attempt> };
const attempts = state.apLoginAttempts ??= new Map<string, Attempt>();

// Per-process protection. A multi-instance deployment must replace this with
// a shared limiter (gateway/Redis) to enforce the limit across all instances.
export function reserveLogin(account: string, now = Date.now()): { allowed: boolean; retryAfter: number } {
  for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
  const key = createHash("sha256").update(account.trim().toLowerCase()).digest("hex");
  const item = attempts.get(key) ?? { count: 0, until: now + WINDOW_MS };
  if (item.count >= MAX_ATTEMPTS) return { allowed: false, retryAfter: Math.ceil((item.until - now) / 1000) };
  // Bound memory under an account-spraying attack; fail closed until expiry.
  if (!attempts.has(key) && attempts.size >= 5000) return { allowed: false, retryAfter: 60 };
  item.count += 1; attempts.set(key, item);
  return { allowed: true, retryAfter: 0 };
}
export function clearLoginAttempts(account: string): void {
  attempts.delete(createHash("sha256").update(account.trim().toLowerCase()).digest("hex"));
}
