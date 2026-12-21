// Đọc số dự kiến từ mẫu Excel đã điền (sheet Chi tiết dự thu-chi) và xếp theo mã / tháng.
import * as XLSX from "xlsx";
import { cashflowSlots } from "@/lib/cashflow-report";

export type ForecastAmount = { code: string; year: number; month: number; amount: number };
export type ParsedCashflowForecast = {
  projectName: string;
  labels: string[];
  amounts: ForecastAmount[];
};

function cellText(sheet: XLSX.WorkSheet, address: string): string {
  const cell = sheet[address];
  if (!cell) return "";
  if (cell.w != null && String(cell.w).trim()) return String(cell.w).trim();
  if (cell.v == null) return "";
  return String(cell.v).trim();
}

function cellNumber(sheet: XLSX.WorkSheet, address: string): number | null {
  const cell = sheet[address];
  if (!cell || cell.v == null || cell.v === "") return null;
  const value = typeof cell.v === "number" ? cell.v : Number(String(cell.v).replace(/\s/g, "").replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  return value;
}

function colLetter(index: number): string {
  let n = index;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Month header of the detail sheet as "Tmm/yyyy": the Hub template writes that text; the division's own
 * template (AP_PMD_Mau_Du_thu_Du_chi…) holds a date shown as "THÁNG mm/yyyy". */
function monthLabel(sheet: XLSX.WorkSheet, address: string): string {
  const shown = cellText(sheet, address).toUpperCase();
  const match = /^(?:T|THÁNG\s*)(\d{1,2})\/(\d{4})$/.exec(shown);
  if (match && Number(match[1]) >= 1 && Number(match[1]) <= 12) return `T${match[1].padStart(2, "0")}/${match[2]}`;
  const cell = sheet[address];
  if (cell && typeof cell.v === "number" && cell.v > 20000 && cell.v < 80000) {
    const date = XLSX.SSF.parse_date_code(cell.v);
    if (date?.y && date.m) return `T${String(date.m).padStart(2, "0")}/${date.y}`;
  }
  return "";
}

/** Parse filled cash-flow workbook bytes into per-code, per-month forecast amounts. */
export function parseCashflowForecastWorkbook(bytes: ArrayBuffer | Uint8Array): ParsedCashflowForecast {
  const workbook = XLSX.read(bytes, { type: "array", cellDates: false });
  const detailName = workbook.SheetNames.find((name) => /chi\s*ti[eế]t\s*d[uự]\s*thu/i.test(name)) || workbook.SheetNames.find((name) => /chi tiết dự thu-chi/i.test(name));
  if (!detailName) throw new Error("Không thấy sheet Chi tiết dự thu-chi.");
  const sheet = workbook.Sheets[detailName];
  if (!sheet) throw new Error("Không đọc được sheet Chi tiết dự thu-chi.");

  const title = cellText(sheet, "A1");
  const projectMatch = /–\s*(.+)$/.exec(title) || /-\s*(.+)$/.exec(title);
  const projectName = (projectMatch?.[1] || "").trim();

  const labels: string[] = [];
  for (let col = 11; col <= 40; col += 2) {
    const label = monthLabel(sheet, `${colLetter(col)}4`);
    if (!label) break;
    labels.push(label);
  }
  if (!labels.length) throw new Error("Không đọc được tháng trên hàng 4 của sheet chi tiết.");

  const slots = labels.map((label) => {
    const match = /^T(\d{2})\/(\d{4})$/.exec(label)!;
    return { label, year: Number(match[2]), month: Number(match[1]) };
  });

  const totals = new Map<string, number[]>();
  const range = XLSX.utils.decode_range(sheet["!ref"] || "A1:A1");
  for (let row = 6; row <= range.e.r + 1; row++) {
    const code = cellText(sheet, `B${row}`).toUpperCase();
    if (!code || code.startsWith("#")) continue;
    let values = totals.get(code);
    if (!values) {
      values = slots.map(() => 0);
      totals.set(code, values);
    }
    let any = false;
    slots.forEach((_, index) => {
      const amount = cellNumber(sheet, `${colLetter(12 + index * 2)}${row}`);
      if (amount == null) return;
      values![index] += amount;
      any = true;
    });
    if (!any && values.every((value) => value === 0) && !totals.has(code)) totals.delete(code);
  }

  const amounts: ForecastAmount[] = [];
  for (const [code, values] of totals) {
    values.forEach((amount, index) => {
      if (!Number.isFinite(amount) || amount === 0) return;
      amounts.push({ code, year: slots[index].year, month: slots[index].month, amount });
    });
  }
  if (!amounts.length) throw new Error("File không có số dự kiến nào để nạp.");
  return { projectName, labels, amounts };
}

/** Align stored forecast rows to the report month window. */
export function forecastAmounts(
  rows: Array<{ code?: string; year?: number; month?: number; amount?: number | string | null }>,
  from: string,
  count: number,
): Map<string, Array<number | null>> {
  const slots = cashflowSlots(from, count);
  const index = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const code = String(row.code || "").trim().toUpperCase();
    const year = Number(row.year);
    const month = Number(row.month);
    const amount = typeof row.amount === "number" ? row.amount : Number(row.amount);
    if (!code || !Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isFinite(amount)) continue;
    const bySlot = index.get(code) || new Map<string, number>();
    const key = `${year}-${month}`;
    bySlot.set(key, (bySlot.get(key) || 0) + amount);
    index.set(code, bySlot);
  }
  const out = new Map<string, Array<number | null>>();
  for (const [code, bySlot] of index) {
    const values = slots.map((slot) => {
      const key = `${Number(slot.year)}-${slot.month}`;
      return bySlot.has(key) ? bySlot.get(key)! : null;
    });
    if (values.some((value) => value != null)) out.set(code, values);
  }
  return out;
}
