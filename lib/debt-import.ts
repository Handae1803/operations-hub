import { createHash } from "crypto";
import { applyColumnMap } from "./import-map";

export const DEBT_TEMPLATE_VERSION = "hub-debt-1";

export type DebtImportIssue = {
  sheet: string;
  row: number;
  column: string;
  value: string;
  fix: string;
};

export type DebtImportRow = {
  row: number;
  projectId: string;
  projectLabel: string;
  unitCode: string;
  feeMonth: string;
  receivable: number | null;
  collected: number | null;
  remaining: number | null;
};

const REQUIRED = ["Tòa", "Mã căn", "Kỳ phí", "Phải thu", "Đã thu", "Còn lại"] as const;
const MAPPED_REQUIRED = ["Mã căn", "Kỳ phí"] as const;

type ReviewOptions = {
  sheet?: string;
  projectLabel?: string;
  columns?: unknown;
  headerRow?: unknown;
  resolveProject: (label: string) => string;
  projectLabelOf: (id: string) => string;
};

export function reviewDebtImport(raw: unknown, options: ReviewOptions) {
  const sheet = String(options.sheet || "Công nợ");
  const errors: DebtImportIssue[] = [];
  const ready: DebtImportRow[] = [];
  let skipped = 0;
  const issue = (row: number, column: string, value: unknown, fix: string) => {
    if (errors.length < 100) errors.push({ sheet, row, column, value: show(value), fix });
  };
  if (!Array.isArray(raw)) {
    issue(0, "File", "", "Chọn file Excel đúng mẫu hub-debt-1.");
    return pack("", ready, skipped, errors);
  }
  const limited = raw.slice(0, 2001);
  if (raw.length > 2000) issue(0, "File", raw.length, "Tách file còn tối đa 2000 dòng.");
  const applied = applyColumnMap(limited, options.columns, options.headerRow, REQUIRED, DEBT_TEMPLATE_VERSION);
  if (applied && "error" in applied) {
    issue(0, "Tiêu đề", "", applied.error);
    return pack("", ready, skipped, errors);
  }
  const aoa = applied ? applied.aoa : limited;
  const required = applied ? MAPPED_REQUIRED : REQUIRED;
  const version = findVersion(aoa);
  const headerIndex = aoa.findIndex((row) => Array.isArray(row) && row.some((cell) => headerName(cell) === "Mã căn") && row.some((cell) => headerName(cell) === "Kỳ phí"));
  if (!version) {
    issue(0, "template_version", "", "Thêm dòng template_version và giá trị hub-debt-1. File công nợ cũ không được ghi đè lên sổ.");
    return pack("", ready, skipped, errors);
  }
  if (version.value !== DEBT_TEMPLATE_VERSION) {
    issue(version.row, "template_version", version.value, "Chỉ nhận mẫu hub-debt-1. File xuất từ phần mềm cũ không ghi vào sổ này.");
    return pack(version.value, ready, skipped, errors);
  }
  if (headerIndex < 0) {
    issue(0, "Tiêu đề", "", "Cần dòng tiêu đề có Mã căn và Kỳ phí.");
    return pack(version.value, ready, skipped, errors);
  }
  const header = (aoa[headerIndex] as unknown[]).map((cell) => headerName(cell));
  const duplicates = REQUIRED.filter((name) => header.filter((cell) => cell === name).length > 1);
  if (duplicates.length) {
    duplicates.forEach((name) => issue(headerIndex + 1, name, "", "Có nhiều cột cùng tên. Giữ một cột để xác định đúng dữ liệu cần nhập."));
    return pack(version.value, ready, skipped, errors);
  }
  const columns = new Map<string, number>();
  REQUIRED.forEach((name) => {
    const index = header.indexOf(name);
    if (index >= 0) columns.set(name, index);
  });
  const missing = required.filter((name) => !columns.has(name));
  if (missing.length) {
    missing.forEach((name) => issue(headerIndex + 1, name, "", "Thêm cột này. Ô trống nghĩa là chưa có số, không phải 0."));
    return pack(version.value, ready, skipped, errors);
  }
  const forced = options.projectLabel ? options.resolveProject(options.projectLabel) : "";
  if (options.projectLabel && !forced) issue(0, "Tòa", options.projectLabel, "Bộ lọc tòa trên màn hình không khớp Hub.");
  const seen = new Set<string>();
  for (let index = headerIndex + 1; index < aoa.length; index += 1) {
    const row = aoa[index];
    if (!Array.isArray(row) || row.every((cell) => text(cell) === "")) continue;
    const rowNumber = index + 1;
    const receivable = parseMoney(row[columns.get("Phải thu") as number]);
    const collected = parseMoney(row[columns.get("Đã thu") as number]);
    const remaining = parseMoney(row[columns.get("Còn lại") as number]);
    const moneyError = [receivable, collected, remaining].find((item) => "error" in item);
    if (moneyError && "error" in moneyError) {
      issue(rowNumber, "Số tiền", "", moneyError.error);
      continue;
    }
    if ("blank" in receivable && "blank" in collected && "blank" in remaining) {
      skipped += 1;
      continue;
    }
    const unitCell = row[columns.get("Mã căn") as number];
    if (typeof unitCell === "number") {
      issue(rowNumber, "Mã căn", unitCell, "Đặt cột Mã căn dạng văn bản để giữ số 0 đầu.");
      continue;
    }
    const unitCode = text(unitCell);
    if (!unitCode || formula(unitCode)) {
      issue(rowNumber, "Mã căn", unitCell, unitCode ? "Bỏ ký tự =, + hoặc @ ở đầu ô." : "Điền mã căn dạng chữ.");
      continue;
    }
    const projectText = text(row[columns.get("Tòa") as number]);
    const projectId = projectText ? options.resolveProject(projectText) : forced;
    if (!projectId) {
      issue(rowNumber, "Tòa", projectText, "Ghi đúng tên tòa trên Hub, ví dụ Lakeview Jardin.");
      continue;
    }
    if (forced && projectId !== forced) {
      issue(rowNumber, "Tòa", projectText, "Dòng này khác tòa đang lọc.");
      continue;
    }
    const month = parseFeeMonth(row[columns.get("Kỳ phí") as number]);
    if ("error" in month) {
      issue(rowNumber, "Kỳ phí", row[columns.get("Kỳ phí") as number], month.error);
      continue;
    }
    const receivableValue = "value" in receivable ? receivable.value : null;
    const collectedValue = "value" in collected ? collected.value : null;
    let remainingValue = "value" in remaining ? remaining.value : null;
    if (remainingValue == null && receivableValue != null && collectedValue != null) remainingValue = receivableValue - collectedValue;
    if (remainingValue !== null && !Number.isSafeInteger(remainingValue)) {
      issue(rowNumber, "Còn lại", "", "Chênh lệch phải thu và đã thu vượt phạm vi tính chính xác. Kiểm tra lại số tiền.");
      continue;
    }
    const key = `${projectId}|${unitCode}|${month.value}`;
    if (seen.has(key)) {
      issue(rowNumber, "Mã căn", unitCode, "Trong file đã có cùng tòa, căn và kỳ phí. Giữ một dòng.");
      continue;
    }
    seen.add(key);
    ready.push({
      row: rowNumber,
      projectId,
      projectLabel: options.projectLabelOf(projectId),
      unitCode,
      feeMonth: month.value,
      receivable: receivableValue,
      collected: collectedValue,
      remaining: remainingValue,
    });
  }
  if (!ready.length && !errors.length) issue(0, "Phải thu", "", "Không có dòng nào có số tiền để ghi.");
  return pack(version.value, ready, skipped, errors);
}

function pack(version: string, ready: DebtImportRow[], skipped: number, errors: DebtImportIssue[]) {
  const fileAmount = ready.reduce((sum, row) => sum + (row.receivable ?? 0), 0);
  if (!Number.isSafeInteger(fileAmount)) {
    errors.push({ sheet: "Công nợ", row: 0, column: "Phải thu", value: "", fix: "Tổng phải thu của file vượt phạm vi tính chính xác. Kiểm tra và tách file trước khi nhập." });
  }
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
    if (!Number.isSafeInteger(raw)) return { error: "Số tiền cần là số đồng nguyên trong phạm vi tính chính xác. Kiểm tra lại giá trị trong Excel." };
    return { value: raw };
  }
  const original = text(raw);
  if (!original) return { blank: true };
  if (/^[=+@]/.test(original)) return { error: "Ô này là công thức. Ghi số tiền hoặc để trống." };
  let normal = original.replace(/\s/g, "");
  const negative = normal.startsWith("-");
  if (negative) normal = normal.slice(1);
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(normal)) normal = normal.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(normal)) normal = normal.replace(/,/g, "");
  else if (/^\d+,\d+$/.test(normal)) normal = normal.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normal)) return { error: "Không rõ số tiền. Ghi 400000 hoặc 400.000, hoặc để trống." };
  const value = Number(normal);
  if (!Number.isSafeInteger(value)) return { error: "Số tiền cần là số đồng nguyên trong phạm vi tính chính xác. Kiểm tra lại giá trị trong Excel." };
  return { value: negative ? -value : value };
}

function parseFeeMonth(raw: unknown): { value: string } | { error: string } {
  if (typeof raw === "number") return { error: "Kỳ phí đang là số serial Excel. Ghi 2026-03 hoặc 03/2026." };
  const value = text(raw);
  const iso = /^(\d{4})-(\d{2})$/.exec(value);
  const local = /^(\d{1,2})\/(\d{4})$/.exec(value);
  const year = iso ? Number(iso[1]) : local ? Number(local[2]) : 0;
  const month = iso ? Number(iso[2]) : local ? Number(local[1]) : 0;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return { error: "Ghi kỳ phí 2026-03 hoặc 03/2026." };
  return { value: `${year}-${String(month).padStart(2, "0")}` };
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
