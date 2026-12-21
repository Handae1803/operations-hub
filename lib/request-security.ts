// No Node imports: shared by Edge middleware and Node route handlers.
export function sameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || request.headers.get("sec-fetch-site") === "cross-site") return false;
  const expected = process.env.HUB_PUBLIC_ORIGIN || new URL(request.url).origin;
  try { return new URL(origin).origin === new URL(expected).origin; } catch { return false; }
}
