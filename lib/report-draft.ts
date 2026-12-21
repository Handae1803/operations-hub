export type ReportDraft = { note: string; done: boolean };

const prefix = "demo-property:report-draft:v1:";

export function reportDraftKey(userId: string, projectId: string, reportId: string, sectionId: string) {
  return `${prefix}${userId}:${projectId}:${reportId}:${sectionId}`;
}

export function readReportDraft(key: string): ReportDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (typeof value.note !== "string" || typeof value.done !== "boolean") return null;
    return { note: value.note.slice(0, 500), done: value.done };
  } catch { return null; }
}

export function writeReportDraft(key: string, draft: ReportDraft) {
  try { window.sessionStorage.setItem(key, JSON.stringify(draft)); return true; } catch { return false; }
}

export function removeReportDraft(key: string) {
  try { window.sessionStorage.removeItem(key); } catch {}
}

export function clearReportDrafts() {
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith(prefix)) window.sessionStorage.removeItem(key);
    }
  } catch {}
}
