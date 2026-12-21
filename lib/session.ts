import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
export const SESSION_COOKIE = "ap_hub_session";
export const SESSION_TTL = 60 * 60 * 12;
const state = globalThis as typeof globalThis & { apSessionSecret?: string };
function secret(): string {
  const configured = process.env.HUB_SESSION_SECRET;
  if (configured && Buffer.byteLength(configured) >= 32) return configured;
  if (process.env.NODE_ENV === "production") throw new Error("HUB_SESSION_SECRET phải có ít nhất 32 byte.");
  return state.apSessionSecret ??= randomBytes(48).toString("base64url");
}
function sign(payload: string): string { return createHmac("sha256", secret()).update(payload).digest("base64url"); }
export function createSession(userId: string, version: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ sub: userId, version, exp: Math.floor(now / 1000) + SESSION_TTL, iat: Math.floor(now / 1000) })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
export function verifySession(token: string, now = Date.now()): { sub: string; version: string } | null {
  if (!token || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = Buffer.from(sign(payload));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const seconds = Math.floor(now / 1000);
    if (typeof claims.sub !== "string" || typeof claims.version !== "string" || !Number.isInteger(claims.exp) || !Number.isInteger(claims.iat)) return null;
    if (claims.exp <= seconds || claims.iat > seconds + 30 || claims.exp - claims.iat !== SESSION_TTL) return null;
    return { sub: claims.sub, version: claims.version };
  } catch { return null; }
}
