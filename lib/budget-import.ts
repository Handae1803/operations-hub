import { createHash } from "crypto";
import { applyColumnMap } from "./import-map";

export const BUDGET_TEMPLATE_VERSION = "hub-budget-1";

export type BudgetImportIssue = {
  sheet: string;
  row: number;
  column: string;
  value: string;
  fix: string;
};

export type BudgetImportYear = { year: number; months: Array<number | null> };

export type BudgetImportRow = {
  row: number;
  projectId: string;
  projectLabel: string;
  code: string;
  name: string;
  note: string;
  parent: string;
  kind: string;
  amount: number;
  years: BudgetImportYear[];
};

const HEADERS = ["Năm FY", "Dự án", "Mã mẹ", "Mã NS", "Hạng mục", "Mã FAST", "Kiểu", "Số tiền", "Từ kỳ", "Đến kỳ", "Tháng chọn", "Ghi chú"] as const;
// Template hub-budget-1 (catalog with parent codes): "Mã con" and "Tên" are read as "Mã NS" and "Hạng mục".
const ALIASES: Record<string, string> = { "Mã con": "Mã NS", "Tên": "Hạng mục" };
const canonical = (cell: unknown) => { const name = text(cell); return ALIASES[name] || name; };
const REQUIRED = ["Năm FY", "Dự án", "Mã NS", "Kiểu", "Số tiền"] as const;
const MAPPED_REQUIRED = ["Năm FY", "Mã NS", "Kiểu", "Số tiền"] as const;

type ReviewOptions = {
  sheet?: string;
  projectLabel?: string;
  columns?: unknown;
  headerRow?: unknown;
  resolveProject: (label: string) => string;
  projectLabelOf: (id: string) => string;
};

export function reviewBudgetImport(raw: unknown, options: ReviewOptions) {
  const sheet = String(options.sheet || "Nhập NS");
  const errors: BudgetImportIssue[] = [];
  const ready: BudgetImportRow[] = [];
  let skipped = 0;
  const issue = (row: number, column: string, value: unknown, fix: string) => {
    if (errors.length < 100) errors.push({ sheet, row, column, value: show(value), fix });
  };
  if (!Array.isArray(raw)) {
    issue(0, "File", "", "Chọn file Excel đúng mẫu hub-budget-1.");
    return pack("", ready, skipped, errors);
  }
  const limited = raw.slice(0, 2001);
  if (raw.length > 2000) issue(0, "File", raw.length, "Tách file còn tối đa 2000 dòng.");
  const applied = applyColumnMap(limited, options.columns, options.headerRow, HEADERS, BUDGET_TEMPLATE_VERSION);
  if (applied && "error" in applied) {
    issue(0, "Tiêu đề", "", applied.error);
    return pack("", ready, skipped, errors);
  }
  const aoa = applied ? applied.aoa : limited;
  const required = applied ? MAPPED_REQUIRED : REQUIRED;
  const version = findVersion(aoa);
  const headerIndex = aoa.findIndex((row) => Array.isArray(row) && row.some((cell) => canonical(cell) === "Mã NS") && row.some((cell) => canonical(cell) === "Số tiền"));
  if (!version) {
    issue(0, "template_version", "", "Thêm dòng template_version và giá trị hub-budget-1. File không có phiên bản sẽ không được ghi.");
    return pack("", ready, skipped, errors);
  }
  if (version.value !== BUDGET_TEMPLATE_VERSION) {
    issue(version.row, "template_version", version.value, "Chỉ nhận mẫu hub-budget-1. Tải lại mẫu trên Hub.");
    return pack(version.value, ready, skipped, errors);
  }
  if (headerIndex < 0) {
    issue(0, "Tiêu đề", "", "Cần một dòng tiêu đề có đủ cột Mã NS và Số tiền.");
    return pack(version.value, ready, skipped, errors);
  }
  const header = (aoa[headerIndex] as unknown[]).map((cell) => canonical(cell));
  const columns = new Map<string, number>();
  HEADERS.forEach((name) => {
    const index = header.indexOf(name);
    if (index >= 0) columns.set(name, index);
  });
  const missing = required.filter((name) => !columns.has(name));
  if (missing.length) {
    missing.forEach((name) => issue(headerIndex + 1, name, "", "Thêm đúng tên cột này vào dòng tiêu đề."));
    return pack(version.value, ready, skipped, errors);
  }
  const forced = options.projectLabel ? options.resolveProject(options.projectLabel) : "";
  if (options.projectLabel && !forced) issue(0, "Dự án", options.projectLabel, "Bộ lọc dự án trên màn hình không khớp tòa trong Hub.");
  const seen = new Set<string>();
  for (let index = headerIndex + 1; index < aoa.length; index += 1) {
    const row = aoa[index];
    if (!Array.isArray(row) || row.every((cell) => text(cell) === "")) continue;
    const rowNumber = index + 1;
    const amountCell = row[columns.get("Số tiền") as number];
    const money = parseMoney(amountCell);
    if ("blank" in money) {
      skipped += 1;
      continue;
    }
    if ("error" in money) {
      issue(rowNumber, "Số tiền", amountCell, money.error);
      continue;
    }
    const codeCell = row[columns.get("Mã NS") as number];
    if (typeof codeCell === "number") {
      issue(rowNumber, "Mã NS", codeCell, "Đặt cột Mã NS dạng văn bản trước khi nhập số, để 0012 không thành 12.");
      continue;
    }
    const code = text(codeCell);
    if (!code) {
      issue(rowNumber, "Mã NS", codeCell, "Điền mã ngân sách dạng chữ.");
      continue;
    }
    if (formula(code)) {
      issue(rowNumber, "Mã NS", code, "Bỏ ký tự =, + hoặc @ ở đầu ô.");
      continue;
    }
    const name = text(row[columns.get("Hạng mục") ?? -1]);
    const note = text(row[columns.get("Ghi chú") ?? -1]);
    if (formula(name) || formula(note)) {
      issue(rowNumber, formula(name) ? "Hạng mục" : "Ghi chú", formula(name) ? name : note, "Bỏ ký tự =, + hoặc @ ở đầu ô chữ.");
      continue;
    }
    const projectText = text(row[columns.get("Dự án") as number]);
    const projectId = projectText ? options.resolveProject(projectText) : forced;
    if (!projectId) {
      issue(rowNumber, "Dự án", projectText, "Ghi đúng tên tòa trên Hub, ví dụ Lakeview Jardin.");
      continue;
    }
    if (forced && projectId !== forced) {
      issue(rowNumber, "Dự án", projectText, "Dòng này khác tòa đang lọc. Bỏ lọc hoặc tách file.");
      continue;
    }
    const yearCell = row[columns.get("Năm FY") as number];
    const fiscal = parseYear(yearCell);
    if ("error" in fiscal) {
      issue(rowNumber, "Năm FY", yearCell, fiscal.error);
      continue;
    }
    const kind = text(row[columns.get("Kiểu") as number]).toLowerCase();
    const built = buildYears(kind, fiscal.year, money.value, row[columns.get("Từ kỳ") ?? -1], row[columns.get("Đến kỳ") ?? -1], row[columns.get("Tháng chọn") ?? -1]);
    if ("error" in built) {
      issue(rowNumber, built.column, built.value, built.error);
      continue;
    }
    const duplicate = built.years.some((item) => seen.has(`${projectId}|${code}|${item.year}`));
    built.years.forEach((item) => seen.add(`${projectId}|${code}|${item.year}`));
    if (duplicate) {
      issue(rowNumber, "Mã NS", code, "Trong file đã có cùng tòa, mã và năm. Giữ một dòng.");
      continue;
    }
    ready.push({
      row: rowNumber,
      projectId,
      projectLabel: options.projectLabelOf(projectId),
      code,
      name: name || code,
      note,
      parent: text(row[columns.get("Mã mẹ") ?? -1]),
      kind,
      amount: money.value,
      years: built.years,
    });
  }
  if (!ready.length && !errors.length) issue(0, "Số tiền", "", "Không có dòng nào có số tiền để ghi.");
  return pack(version.value, ready, skipped, errors);
}

function pack(version: string, ready: BudgetImportRow[], skipped: number, errors: BudgetImportIssue[]) {
  const fileAmount = ready.reduce((sum, row) => sum + row.amount, 0);
  const monthAmount = ready.reduce((sum, row) => sum + row.years.reduce((inner, year) => inner + year.months.reduce((monthSum: number, month) => monthSum + (month || 0), 0), 0), 0);
  const fingerprint = createHash("sha256").update(JSON.stringify(ready)).digest("hex");
  return {
    version,
    ready,
    skipped,
    errors,
    fileAmount,
    monthAmount,
    fingerprint,
    canCommit: errors.length === 0 && ready.length > 0,
  };
}

function findVersion(aoa: unknown[]) {
  for (let index = 0; index < Math.min(aoa.length, 20); index += 1) {
    const row = aoa[index];
    if (!Array.isArray(row)) continue;
    for (let column = 0; column < row.length; column += 1) {
      if (text(row[column]).toLowerCase() === "template_version") {
        return { row: index + 1, value: text(row[column + 1]) };
      }
    }
  }
  return null;
}

function buildYears(kind: string, fiscal: number, amount: number, startRaw: unknown, endRaw: unknown, pickedRaw: unknown): { years: BudgetImportYear[] } | { error: string; column: string; value: unknown } {
  if (!["monthly", "annually", "quarterly", "specific"].includes(kind)) {
    return { error: "Chỉ dùng monthly, annually, quarterly hoặc specific.", column: "Kiểu", value: kind };
  }
  if (kind === "specific") {
    if (text(startRaw) || text(endRaw)) return { error: "Với specific chỉ điền Tháng chọn. Để trống Từ kỳ và Đến kỳ.", column: "Tháng chọn", value: pickedRaw };
    const picked = parseMonthList(pickedRaw);
    if ("error" in picked) return { error: picked.error, column: "Tháng chọn", value: pickedRaw };
    return { years: [{ year: fiscal, months: fill(fiscal, picked.values.map((month) => ({ year: fiscal, month, amount }))) }] };
  }
  if (text(pickedRaw)) return { error: "Tháng chọn chỉ dùng cho kiểu specific.", column: "Tháng chọn", value: pickedRaw };
  if (kind === "quarterly") {
    const start = parseQuarter(startRaw);
    const end = parseQuarter(endRaw);
    if ("error" in start) return { error: start.error, column: "Từ kỳ", value: startRaw };
    if ("error" in end) return { error: end.error, column: "Đến kỳ", value: endRaw };
    if (start.year !== fiscal) return { error: "Năm FY phải trùng năm của Từ kỳ.", column: "Năm FY", value: fiscal };
    const slots = quarterSlots(start, end, amount);
    if ("error" in slots) return { error: slots.error, column: "Đến kỳ", value: endRaw };
    return { years: groupSlots(slots, slots.map((slot) => slot.amount)) };
  }
  const start = parseMonth(startRaw);
  const end = parseMonth(endRaw);
  if ("error" in start) return { error: start.error, column: "Từ kỳ", value: startRaw };
  if ("error" in end) return { error: end.error, column: "Đến kỳ", value: endRaw };
  if (start.year !== fiscal) return { error: "Năm FY phải trùng năm của Từ kỳ.", column: "Năm FY", value: fiscal };
  const slots = monthSlots(start, end);
  if ("error" in slots) return { error: slots.error, column: "Đến kỳ", value: endRaw };
  const amounts = kind === "annually" ? splitEven(amount, slots.length) : slots.map(() => amount);
  return { years: groupSlots(slots, amounts) };
}

function groupSlots(slots: { year: number; month: number }[], amounts: number[]) {
  const grouped = new Map<number, Array<number | null>>();
  slots.forEach((slot, index) => {
    const months = grouped.get(slot.year) || Array.from({ length: 12 }, () => null);
    months[slot.month - 1] = amounts[index];
    grouped.set(slot.year, months);
  });
  return [...grouped.entries()].map(([year, months]) => ({ year, months }));
}

function fill(year: number, slots: { year: number; month: number; amount: number }[]): Array<number | null> {
  const months = Array.from({ length: 12 }, () => null as number | null);
  slots.filter((slot) => slot.year === year).forEach((slot) => {
    months[slot.month - 1] = slot.amount;
  });
  return months;
}

function monthSlots(start: { year: number; month: number }, end: { year: number; month: number }) {
  if (start.year * 12 + start.month > end.year * 12 + end.month) return { error: "Đến kỳ phải sau hoặc trùng Từ kỳ." };
  const slots: { year: number; month: number; amount: number }[] = [];
  let year = start.year;
  let month = start.month;
  while (year * 12 + month <= end.year * 12 + end.month) {
    slots.push({ year, month, amount: 0 });
    if (slots.length > 36) return { error: "Kỳ tối đa 36 tháng." };
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return slots;
}

function quarterSlots(start: { year: number; quarter: number }, end: { year: number; quarter: number }, amount: number) {
  if (start.year * 4 + start.quarter > end.year * 4 + end.quarter) return { error: "Đến kỳ phải sau hoặc trùng Từ kỳ." };
  const slots: { year: number; month: number; amount: number }[] = [];
  let year = start.year;
  let quarter = start.quarter;
  while (year * 4 + quarter <= end.year * 4 + end.quarter) {
    const parts = splitEven(amount, 3);
    for (let step = 0; step < 3; step += 1) slots.push({ year, month: (quarter - 1) * 3 + 1 + step, amount: parts[step] });
    if (slots.length > 36) return { error: "Kỳ tối đa 36 tháng." };
    quarter += 1;
    if (quarter > 4) {
      quarter = 1;
      year += 1;
    }
  }
  return slots;
}

function splitEven(total: number, parts: number) {
  const base = Math.floor(total / parts);
  const rest = total - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index === parts - 1 ? rest : 0));
}

function parseMoney(raw: unknown): { blank: true } | { value: number } | { error: string } {
  if (raw == null || raw === "") return { blank: true };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) return { error: "Số tiền cần là số đồng, không âm." };
    return { value: raw };
  }
  const original = text(raw);
  if (!original) return { blank: true };
  if (/^[=+@]/.test(original)) return { error: "Ô này là công thức. Ghi số tiền." };
  let normal = original.replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(normal)) normal = normal.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(normal)) normal = normal.replace(/,/g, "");
  else if (/^\d+,\d+$/.test(normal)) normal = normal.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normal)) return { error: "Không rõ số tiền. Ghi 400000 hoặc 400.000." };
  const value = Number(normal);
  if (!Number.isInteger(value)) return { error: "Số tiền cần là số đồng, không có phần lẻ." };
  return { value };
}

function parseYear(raw: unknown): { year: number } | { error: string } {
  if (typeof raw === "number" && raw > 3000) return { error: "Năm đang là số serial Excel. Ghi năm 4 chữ số, ví dụ 2026." };
  const value = text(raw);
  if (!/^\d{4}$/.test(value)) return { error: "Ghi năm 4 chữ số, ví dụ 2026." };
  const year = Number(value);
  if (year < 2000 || year > 2100) return { error: "Năm nằm ngoài 2000–2100." };
  return { year };
}

function parseMonth(raw: unknown): { year: number; month: number } | { error: string } {
  if (typeof raw === "number") return { error: "Kỳ đang là số serial Excel. Ghi MM/YYYY, ví dụ 03/2026." };
  const value = text(raw);
  const slash = /^(\d{1,2})\/(\d{4})$/.exec(value);
  const dash = /^(\d{4})-(\d{2})$/.exec(value);
  const month = slash ? Number(slash[1]) : dash ? Number(dash[2]) : 0;
  const year = slash ? Number(slash[2]) : dash ? Number(dash[1]) : 0;
  if (!year || month < 1 || month > 12) return { error: "Ghi kỳ dạng MM/YYYY, ví dụ 03/2026." };
  return { year, month };
}

function parseQuarter(raw: unknown): { year: number; quarter: number } | { error: string } {
  if (typeof raw === "number") return { error: "Kỳ quý đang là số. Ghi Q1/2026." };
  const value = text(raw);
  const first = /^Q([1-4])\/(\d{4})$/i.exec(value);
  const second = /^(\d{4})-Q([1-4])$/i.exec(value);
  const quarter = first ? Number(first[1]) : second ? Number(second[2]) : 0;
  const year = first ? Number(first[2]) : second ? Number(second[1]) : 0;
  if (!year || !quarter) return { error: "Ghi quý dạng Q1/2026." };
  return { year, quarter };
}

function parseMonthList(raw: unknown): { values: number[] } | { error: string } {
  if (typeof raw === "number") {
    if (!Number.isInteger(raw) || raw < 1 || raw > 12) return { error: "Tháng chọn là các tháng 1–12, cách nhau bằng dấu phẩy." };
    return { values: [raw] };
  }
  const parts = text(raw).split(/[,;|]/).map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return { error: "Điền Tháng chọn, ví dụ 3,5,6." };
  const values: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,2}$/.test(part)) return { error: "Mỗi tháng là số 1–12. Không tự đổi số serial Excel." };
    const month = Number(part);
    if (month < 1 || month > 12) return { error: "Tháng phải từ 1 đến 12." };
    values.push(month);
  }
  return { values: [...new Set(values)] };
}

function text(value: unknown) {
  if (value == null) return "";
  return String(value).trim();
}

function show(value: unknown) {
  const printed = text(value);
  return printed.length > 80 ? printed.slice(0, 80) : printed;
}

function formula(value: string) {
  return /^[=+@]/.test(value);
}
