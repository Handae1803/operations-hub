export type TicketDraft = { unit: string; title: string; body: string; category: string; priority: string };

const prefix = "demo-property:ticket-draft:v1:";
const categories = new Set(["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"]);

export function ticketDraftKey(userId: string, projectId: string, kind: "admin" | "resident") {
  return `${prefix}${userId}:${projectId}:${kind}`;
}

export function readTicketDraft(key: string): TicketDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Record<string, unknown>;
    if (typeof saved.unit !== "string" || typeof saved.title !== "string" || typeof saved.body !== "string") return null;
    return {
      unit: saved.unit.slice(0, 40), title: saved.title.slice(0, 120), body: saved.body.slice(0, 800),
      category: typeof saved.category === "string" && categories.has(saved.category) ? saved.category : "Kỹ thuật",
      priority: saved.priority === "cao" ? "cao" : "thuong",
    };
  } catch { return null; }
}

export function writeTicketDraft(key: string, draft: TicketDraft) {
  try { window.sessionStorage.setItem(key, JSON.stringify(draft)); return true; } catch { return false; }
}

export function removeTicketDraft(key: string) {
  try { window.sessionStorage.removeItem(key); } catch {}
}

export function clearTicketDrafts() {
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith(prefix)) window.sessionStorage.removeItem(key);
    }
  } catch {}
}
