import { createHash } from "crypto";
import { applyColumnMap } from "./import-map";

export const SPEND_TEMPLATE_VERSION = "hub-spend-1";

export type SpendImportIssue = {
  sheet: string;
  row: number;
  column: string;
  value: string;
  fix: string;
};

export type SpendImportRow = {
  row: number;
  projectId: string;
  projectLabel: string;
  code: string;
  amount: number;
  date: string;
  note: string;
  parent: string;
};

const HEADERS = ["Dự án", "Mã mẹ", "Mã NS", "Số tiền", "Ngày", "Ghi chú"] as const;
const ALIASES: Record<string, string> = { "Mã con": "Mã NS" };
const REQUIRED = ["Dự án", "Mã NS", "Số tiền", "Ngày"] as const;
const MAPPED_REQUIRED = ["Mã NS", "Số tiền", "Ngày"] as const;

type ReviewOptions = {
  sheet?: string;
  projectLabel?: string;
  columns?: unknown;
  headerRow?: unknown;
  resolveProject: (label: string) => string;
  projectLabelOf: (id: string) => string;
};

export function reviewSpendImport(raw: unknown, options: ReviewOptions) {
  const sheet = String(options.sheet || "Nhập chi tiêu");
  const errors: SpendImportIssue[] = [];
  const ready: SpendImportRow[] = [];
  let skipped = 0;
  const issue = (row: number, column: string, value: unknown, fix: string) => {
    if (errors.length < 100) errors.push({ sheet, row, column, value: show(value), fix });
  };
  if (!Array.isArray(raw)) {
    issue(0, "File", "", "Chọn file Excel đúng mẫu hub-spend-1.");
    return pack("", ready, skipped, errors);
  }
  const limited = raw.slice(0, 2001);
  if (raw.length > 2000) issue(0, "File", raw.length, "Tách file còn tối đa 2000 dòng.");
  const applied = applyColumnMap(limited, options.columns, options.headerRow, HEADERS, SPEND_TEMPLATE_VERSION);
  if (applied && "error" in applied) {
    issue(0, "Tiêu đề", "", applied.error);
    return pack("", ready, skipped, errors);
  }
  const aoa = applied ? applied.aoa : limited;
  const required = applied ? MAPPED_REQUIRED : REQUIRED;
  const version = findVersion(aoa);
  const headerIndex = aoa.findIndex((row) => Array.isArray(row) && row.some((cell) => (ALIASES[headerName(cell)] || headerName(cell)) === "Mã NS") && row.some((cell) => headerName(cell) === "Số tiền"));
  if (!version) {
    issue(0, "template_version", "", "Thêm dòng template_version và giá trị hub-spend-1. File không có phiên bản sẽ không được ghi.");
    return pack("", ready, skipped, errors);
  }
  if (version.value !== SPEND_TEMPLATE_VERSION) {
    issue(version.row, "template_version", version.value, "Chỉ nhận mẫu hub-spend-1. Tải lại mẫu chi tiêu trên Hub.");
    return pack(version.value, ready, skipped, errors);
  }
  if (headerIndex < 0) {
    issue(0, "Tiêu đề", "", "Cần một dòng tiêu đề có cột Mã NS và Số tiền.");
    return pack(version.value, ready, skipped, errors);
  }
  const header = (aoa[headerIndex] as unknown[]).map((cell) => ALIASES[headerName(cell)] || headerName(cell));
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
    if (!code || formula(code)) {
      issue(rowNumber, "Mã NS", codeCell, code ? "Bỏ ký tự =, + hoặc @ ở đầu ô." : "Điền mã ngân sách dạng chữ.");
      continue;
    }
    const note = text(row[columns.get("Ghi chú") ?? -1]);
    if (formula(note)) {
      issue(rowNumber, "Ghi chú", note, "Bỏ ký tự =, + hoặc @ ở đầu ô chữ.");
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
    const dateCell = row[columns.get("Ngày") as number];
    const date = parseDate(dateCell);
    if ("error" in date) {
      issue(rowNumber, "Ngày", dateCell, date.error);
      continue;
    }
    const key = `${projectId}|${code}|${date.value}|${money.value}|${note}`;
    if (seen.has(key)) {
      issue(rowNumber, "Số tiền", money.value, "Trong file đã có cùng tòa, mã, ngày, số tiền và ghi chú. Giữ một dòng.");
      continue;
    }
    seen.add(key);
    ready.push({
      row: rowNumber,
      projectId,
      projectLabel: options.projectLabelOf(projectId),
      code,
      amount: money.value,
      date: date.value,
      note,
      parent: text(row[columns.get("Mã mẹ") ?? -1]),
    });
  }
  if (!ready.length && !errors.length) issue(0, "Số tiền", "", "Không có dòng nào có số tiền để ghi.");
  return pack(version.value, ready, skipped, errors);
}

function pack(version: string, ready: SpendImportRow[], skipped: number, errors: SpendImportIssue[]) {
  const fileAmount = ready.reduce((sum, row) => sum + row.amount, 0);
  const fingerprint = createHash("sha256").update(JSON.stringify(ready)).digest("hex");
  return { version, ready, skipped, errors, fileAmount, fingerprint, canCommit: errors.length === 0 && ready.length > 0 };
}

function findVersion(aoa: unknown[]) {
  for (let index = 0; index < Math.min(aoa.length, 20); index += 1) {
    const row = aoa[index];
    if (!Array.isArray(row)) continue;
    for (let column = 0; column < row.length; column += 1) {
      if (text(row[column]).toLowerCase() === "template_version") return { row: index + 1, value: text(row[column + 1]) };
    }
  }
  return null;
}

function parseMoney(raw: unknown): { blank: true } | { value: number } | { error: string } {
  if (raw == null || raw === "") return { blank: true };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0 || !Number.isInteger(raw)) return { error: "Số tiền cần là số đồng, không âm. Ô trống không được ghi thành 0." };
    return { value: raw };
  }
  const original = text(raw);
  if (!original) return { blank: true };
  if (/^[=+@]/.test(original)) return { error: "Ô này là công thức. Ghi số tiền." };
  let normal = original.replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(normal)) normal = normal.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(normal)) normal = normal.replace(/,/g, "");
  else if (/^\d+,\d+$/.test(normal)) normal = normal.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normal)) return { error: "Không rõ số tiền. Ghi 400000 hoặc 400.000. Để trống nếu chưa có số." };
  const value = Number(normal);
  if (!Number.isInteger(value)) return { error: "Số tiền cần là số đồng, không có phần lẻ." };
  return { value };
}

function parseDate(raw: unknown): { value: string } | { error: string } {
  if (typeof raw === "number") return { error: "Ngày đang là số serial Excel. Ghi yyyy-mm-dd, ví dụ 2026-01-15." };
  const value = text(raw);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  // B1-25: dd/mm/yyyy is read as day/month/year (Vietnamese order) only when it has exactly three parts.
  const local = iso ? null : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!iso && !local) return { error: "Ghi ngày yyyy-mm-dd (2026-01-15) hoặc dd/mm/yyyy (15/01/2026)." };
  const year = Number(iso ? iso[1] : local![3]);
  const month = Number(iso ? iso[2] : local![2]);
  const day = Number(iso ? iso[3] : local![1]);
  if (local && day > 31) return { error: "Ngày không tồn tại." };
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 2000 || year > 2100 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return { error: "Ngày không tồn tại." };
  }
  return { value: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` };
}

function headerName(value: unknown) {
  return text(value).replace(/\s*\(\*\)\s*$/, "").replace(/\s*\*$/, "");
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
