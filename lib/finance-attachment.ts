import { createHash } from "crypto";

export const FINANCE_ATTACHMENT_BUCKET = "finance-attachments";
export const FINANCE_ATTACHMENT_LIMIT = 8 * 1024 * 1024;
export const FINANCE_ATTACHMENT_COUNT = 8;

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
};

export type FinanceAttachment = { name: string; key: string; mime: string; size: number };

export function spendAttachmentId(value: string) {
  return /^ACT-\d{13}$/.test(value);
}

export function financeAttachmentType(name: string, mime: string) {
  const ext = name.toLowerCase().split(".").pop() || "";
  const expected = TYPES[ext];
  return expected && expected === mime ? { ext, mime: expected } : null;
}

export function financeAttachmentPrefix(projectId: string, userId: string, spendId: string) {
  const owner = createHash("sha256").update(userId).digest("hex").slice(0, 20);
  return `${projectId}/${owner}/${spendId}/`;
}

export function financeAttachmentUrl(key: string) {
  return `/api/finance-attachment?key=${encodeURIComponent(key)}`;
}

export function readFinanceAttachmentLines(raw: unknown, projectId: string, userId: string, spendId: string) {
  const source = String(raw || "").trim();
  if (!source) return [];
  const lines = source.split(/\n+/);
  if (lines.length > FINANCE_ATTACHMENT_COUNT) throw new Error("Tối đa 8 chứng từ cho một yêu cầu.");
  const prefix = financeAttachmentPrefix(projectId, userId, spendId);
  const seen = new Set<string>();
  return lines.map((line) => {
    const separator = line.lastIndexOf(" | ");
    if (separator < 1) throw new Error("Liên kết chứng từ không hợp lệ.");
    const name = line.slice(0, separator).trim().slice(0, 180);
    const url = line.slice(separator + 3).trim();
    if (!url.startsWith("/api/finance-attachment?key=")) throw new Error("Liên kết chứng từ không hợp lệ.");
    const key = new URL(url, "https://demo.property").searchParams.get("key") || "";
    if (!key.startsWith(prefix) || seen.has(key) || !name) throw new Error("Chứng từ không thuộc yêu cầu này.");
    seen.add(key);
    return { name, key };
  });
}
