const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function patrolQrPath(projectId: string, pointId: string, token: string) {
  return `/qr/${encodeURIComponent(projectId)}/${encodeURIComponent(pointId)}/${encodeURIComponent(token)}`;
}

export function parsePatrolQr(value: string, origin: string) {
  try {
    const url = new URL(value);
    if (url.origin !== origin) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length !== 4 || parts[0] !== "qr" || !TOKEN.test(parts[3])) return null;
    const [, projectId, pointId, token] = parts.map(decodeURIComponent);
    if (!projectId || !pointId) return null;
    return { projectId, pointId, token };
  } catch { return null; }
}
