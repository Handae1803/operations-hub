import { supabaseAdmin } from "./db";

export function normalizeFeeMonth(value: unknown): string {
  const raw = String(value ?? "").trim();
  const iso = /^(\d{4})-(\d{2})$/.exec(raw);
  if (iso) {
    const month = Number(iso[2]);
    if (month >= 1 && month <= 12) return `${iso[1]}-${iso[2]}`;
  }
  const local = /^(\d{1,2})\/(\d{4})$/.exec(raw);
  if (local) {
    const month = Number(local[1]);
    if (month >= 1 && month <= 12) return `${local[2]}-${String(month).padStart(2, "0")}`;
  }
  return "";
}

export async function lockedDebtKeys(pairs: { projectId: string; feeMonth: string }[]): Promise<Set<string>> {
  const client = supabaseAdmin();
  if (!client || !pairs.length) return new Set();
  const projects = [...new Set(pairs.map((pair) => pair.projectId))];
  const months = [...new Set(pairs.map((pair) => pair.feeMonth).filter(Boolean))];
  if (!months.length) return new Set();
  const { data, error } = await client.from("hub_debt_locks").select("project_id, fee_month").in("project_id", projects).in("fee_month", months);
  if (error) throw new Error("Chưa đọc được kỳ công nợ đã khóa.");
  return new Set(((data || []) as { project_id: string; fee_month: string }[]).map((row) => `${row.project_id}|${row.fee_month}`));
}

export async function feeMonthLocked(projectId: string, feeMonth: string): Promise<boolean> {
  const month = normalizeFeeMonth(feeMonth);
  if (!month) return false;
  const keys = await lockedDebtKeys([{ projectId, feeMonth: month }]);
  return keys.has(`${projectId}|${month}`);
}
