// Official 3-month dự thu / dự chi workbook (AP PMD v2).
// Sheet Chi tiết is what sites fill. Sheet Tổng hợp dòng tiền answers the two purposes:
// operating-account cash (line G) and the monthly budget comparison. NS is prefilled from approved budgets.
import { FAST_CODES } from "./fast-code-map";
import { CASHFLOW_LAYOUT, cashflowFileName, cashflowMonths, fundLabel, type CashflowCatalogRow, type CashflowLayoutNode } from "./cashflow-report";
import { colName, Sheet, writeWorkbook, type Cell, type CellStyle, type WorkbookName } from "./xlsx-writer";

export type { CashflowCatalogRow } from "./cashflow-report";
export { cashflowFileName, cashflowMonths };

export type CashflowOptions = {
  projectName: string; projectCode?: string; from: string; months: number; note?: string;
  budget?: Map<string, Array<number | null>>;
  forecast?: Map<string, Array<number | null>>;
};

const MONEY = '#,##0;[Red]-#,##0;"-"';
const DATE = "dd/mm/yyyy";
const PCT = "0.0%";
const NAVY = "1F3864", BLUE = "D6E3F0", YELLOW = "FFF2CC", GREEN = "E2EFDA", SECTION = "1F4E79", MEMO = "F4F1EA";
const DETAIL = "Chi tiết dự thu-chi";
const INFO = "Thông tin";
const CATALOG = "Danh mục mã";
const LISTS = "Lists";
const EXTRA_ROWS = 24;
const FUNDS = ["Quỹ vận hành", "Quỹ bảo trì", "Kết dư – Khác", "Công ty", "Cam kết hoàn trả"];
const YN = ["Có", "Không"];
const MODELS = ["Khoán trọn gói (Lump-sum)", "Thu hộ – chi hộ (Cost-plus / Open-book)", "Thù lao (Remuneration)"];
const NATURES = ["Phát sinh trong kỳ", "Công nợ kỳ trước"];
const QBT_MODES = ["BQT trực tiếp quản lý & chi Quỹ bảo trì", "Đại diện CĐT – Demo Property chi thay (chưa thành lập BQT)"];

type Prepared = { groups: CashflowCatalogRow[]; children: Map<string, CashflowCatalogRow[]> };
type DetailMeta = { first: number; last: number; parentCol: string; codeCol: string; typeCol: string; fundCol: string; nsCols: string[]; dkCols: string[]; totalNs: string; totalDk: string };
type Placed = { node: CashflowLayoutNode; row: number; children: Placed[] };

function prepare(rows: CashflowCatalogRow[]): Prepared {
  const sorted = rows.map((row, index) => ({ row, index }))
    .sort((a, b) => (Number(a.row.sort_order) || 0) - (Number(b.row.sort_order) || 0) || a.index - b.index)
    .map((item) => item.row);
  const children = new Map<string, CashflowCatalogRow[]>();
  for (const row of sorted) {
    const parent = String(row.parent_code || "").trim();
    if (parent && parent.toUpperCase() !== row.code.toUpperCase()) children.set(parent, [...(children.get(parent) || []), row]);
  }
  return { groups: sorted.filter((row) => row.is_group && !String(row.parent_code || "").trim()), children };
}

function excelSerial(year: number, month: number, day = 1) {
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86400000);
}
function paint(cell: Cell, style: CellStyle) { cell.style = style; }
function quoteSheet(name: string) { return `'${name.replace(/'/g, "''")}'`; }
function absRange(sheet: string, col: string, from: number, to: number) { return `${quoteSheet(sheet)}!$${col}$${from}:$${col}$${to}`; }
function absCell(sheet: string, col: string, row: number) { return `${quoteSheet(sheet)}!$${col}$${row}`; }

function buildGuide(options: CashflowOptions, labels: string[]): Sheet {
  const sheet = new Sheet("Hướng dẫn");
  const note = String(options.note || "").trim();
  const lines: Array<[string, boolean]> = [
    ["HƯỚNG DẪN LẬP DỰ THU – DỰ CHI", true],
    [`Kỳ ${labels[0]} – ${labels[labels.length - 1]} · ${options.projectName} · Đơn vị: đồng, chưa gồm VAT.`, false],
    ...(note ? [[`Hạn gửi: ${note}`, false] as [string, boolean]] : []),
    ["", false],
    ["1. Mục đích", true],
    ["1.1 Kiểm soát tiền mặt tài khoản vận hành. Dòng G trên sheet Tổng hợp dòng tiền là tiền thu trừ tiền chi của từng tháng. Tháng âm, nhất là cuối năm và Tết, phải xử lý trước: lương, thưởng, trả nhà cung cấp, thu phí chậm.", false],
    ["1.2 Đối chiếu với ngân sách tháng. Cột NS là ngân sách đã duyệt của đúng tháng. Cột DỰ KIẾN là tiền thực tế dự kiến thu hoặc chi trong tháng, không phải số ghi nhận kế toán. Cùng bộ mã với file ngân sách. Mã FAST để kế toán hạch toán thống nhất.", false],
    ["", false],
    ["2. Cách điền sheet Chi tiết dự thu-chi", true],
    ["Chỉ nhập các ô vàng. Mã mẹ, mã FAST, tên, loại, quỹ áp dụng và mọi cột tổng là công thức, tự điền khi chọn mã con.", false],
    ["NS ở dòng đầu của mỗi mã lấy từ ngân sách đã duyệt. Tháng chưa có ngân sách (ví dụ T01/2027, T02/2027) để trống cho đến khi ngân sách năm đó được duyệt.", false],
    ["Tách nhà cung cấp hoặc công nợ kỳ trước thì dùng dòng thêm ở cuối sheet, chọn cùng mã, và để trống cột NS. Ghi NS thêm một lần nữa sẽ làm tổng bị nhân đôi.", false],
    ["Phí quản lý ghi bằng phải thu trong tháng nhân tỷ lệ thu dự kiến. Chi phí trả nhiều lần ghi vào tháng thực sự chi.", false],
    ["Tính chất: Phát sinh trong kỳ, hoặc Công nợ kỳ trước. Công nợ cư dân và nhà cung cấp cũ là dòng riêng, cùng mã, ghi số hóa đơn trong cột nội dung.", false],
    ["Nội dung ghi việc gì, kỳ nào, căn cứ (hợp đồng, báo giá, hóa đơn) và cách tính ngắn. Một nhà cung cấp một dòng. Cư dân ghi chung, ví dụ: Cư dân – căn hộ.", false],
    ["Nguồn quỹ để trống thì lấy quỹ mặc định của mã. Chi phí công ty tự chịu không đi qua tài khoản vận hành; báo cáo chỉ đưa vào mục tham khảo M3.", false],
    ["Quỹ bảo trì chỉ ghi khi Demo Property chi thay chủ đầu tư, trước khi có ban quản trị. Chọn đúng chế độ ở sheet Thông tin. Ban quản trị tự chi quỹ này thì không nhập những dòng đó; báo cáo sẽ tô đỏ.", false],
    ["Cam kết hoàn trả: EMO8 là khoản hoàn cho ban quản trị hoặc chủ đầu tư, EMO9 là tái đầu tư theo hợp đồng. Chi bảo trì phần sở hữu chung từ quỹ này chỉ khi hợp đồng cho phép (sheet Thông tin chọn Có), dùng mã bảo trì và nguồn quỹ Cam kết hoàn trả.", false],
    ["Giải trình là bắt buộc khi chênh lệch vượt ±10% hoặc ô hiện Ngoài NS. Ô đó được tô đỏ.", false],
    ["Không chèn, không xóa dòng hoặc cột trên sheet Tổng hợp dòng tiền. Không đổi tên các sheet. Muốn đổi kỳ thì tải lại mẫu.", false],
    ["", false],
    ["3. Cách đọc báo cáo Tổng hợp dòng tiền", true],
    ["C = thu vận hành (A) − chi vận hành (B).", false],
    ["G = C + D1 − D2 − D3 − F. Đây là số trả lời mục 1.1. Tháng G âm cần xử lý trước khi tới tháng đó.", false],
    ["M1, M2, M3 chỉ để tham khảo, không cộng vào G.", false],
    ["Dòng kiểm tra cân đối với sheet chi tiết phải bằng 0. Hai dòng quy tắc quỹ phải là OK.", false],
    ["", false],
    ["Trình duyệt: Trưởng ban quản lý → Trưởng phòng → Trưởng khối quản lý bất động sản.", false],
    [`Tên file: AP_PMD_DuThuChi_${String(options.projectCode || "MaDA").replace(/[^A-Za-z0-9]+/g, "")}_${labels[0].replace("/", ".")}-${labels[labels.length - 1].replace("/", ".")}.xlsx`, false],
  ];
  lines.forEach(([text, bold], index) => {
    const cell = sheet.cell(index + 1, 1, text);
    paint(cell, { font: bold ? { bold: true, size: index === 0 ? 16 : 12, color: NAVY } : { size: 11 }, align: { wrap: true, vertical: "center" } });
    if (text.length > 140) sheet.heights.set(index + 1, 32);
  });
  sheet.widths.set(1, 128);
  return sheet;
}

function buildInfo(options: CashflowOptions, labels: string[]): Sheet {
  const sheet = new Sheet(INFO);
  const match = /^(\d{4})-(\d{2})$/.exec(options.from)!;
  const title = sheet.cell(1, 1, "THÔNG TIN KỲ DỰ THU – DỰ CHI");
  paint(title, { font: { bold: true, size: 16, color: NAVY } });
  const intro = sheet.cell(2, 1, "Ô vàng là thông tin nhập. Ngày số dư và các sheet khác đọc các ô này qua tên vùng (PRJ_NAME, QBT_MODE, CKHT, FC_START).");
  paint(intro, { font: { italic: true, color: "52616B" }, align: { wrap: true } });
  sheet.merges.push("A1:D1", "A2:D2");
  sheet.heights.set(2, 28);
  const fields: Array<[string, string, string | number | { formula: string }, CellStyle, string]> = [
    ["Tên dự án", "C6", options.projectName, { fill: YELLOW, border: true, font: { bold: true } }, ""],
    ["Mã dự án", "C7", options.projectCode || "", { fill: YELLOW, border: true }, ""],
    ["Mô hình hợp đồng", "C8", MODELS[0], { fill: YELLOW, border: true }, "Chọn trong danh sách"],
    ["Quỹ bảo trì do ai chi", "C9", QBT_MODES[0], { fill: YELLOW, border: true, align: { wrap: true } }, "Đổi thành chi thay CĐT nếu chưa có ban quản trị"],
    ["Hợp đồng cho phép chi bảo trì từ quỹ cam kết hoàn trả", "C10", "Không", { fill: YELLOW, border: true }, "Chỉ chọn Có khi hợp đồng quy định"],
    ["Tháng bắt đầu dự báo", "C11", excelSerial(Number(match[1]), Number(match[2])), { fill: YELLOW, border: true, numFmt: DATE }, `Cột tháng của file này là ${labels[0]} – ${labels[labels.length - 1]}`],
    ["Phiên bản", "C12", "V01", { fill: YELLOW, border: true }, ""],
    ["Ngày số dư đầu kỳ", "C13", { formula: "FC_START-1" }, { fill: BLUE, border: true, numFmt: DATE }, "Tự tính = ngày trước tháng bắt đầu"],
    ["Phải thu cư dân đầu kỳ", "C14", "", { fill: YELLOW, border: true, numFmt: MONEY }, "Đồng"],
    ["Phải trả nhà cung cấp đầu kỳ", "C15", "", { fill: YELLOW, border: true, numFmt: MONEY }, "Đồng"],
    ["Người lập", "C16", "", { fill: YELLOW, border: true }, "Trưởng ban quản lý"],
  ];
  fields.forEach(([label, , value, style, hint], index) => {
    const row = 6 + index;
    paint(sheet.cell(row, 1, label), { font: { bold: true }, align: { wrap: true, vertical: "center" } });
    const input = sheet.cell(row, 3, value === "" ? null : value);
    paint(input, style);
    if (hint) paint(sheet.cell(row, 4, hint), { font: { italic: true, color: "52616B" } });
    sheet.heights.set(row, 22);
  });
  sheet.validations.push(
    { sqref: "C8", type: "list", formula1: "L_MODEL", allowBlank: false, promptTitle: "Mô hình", prompt: "Chọn mô hình hợp đồng.", errorTitle: "Chưa đúng danh sách", error: "Chọn một mô hình trong danh sách." },
    { sqref: "C9", type: "list", formula1: "L_QBTMODE", allowBlank: false, promptTitle: "Quỹ bảo trì", prompt: "Chọn bên chi Quỹ bảo trì.", errorTitle: "Chưa đúng danh sách", error: "Chọn một chế độ trong danh sách." },
    { sqref: "C10", type: "list", formula1: "L_YN", allowBlank: false, promptTitle: "Cam kết hoàn trả", prompt: "Có chỉ khi hợp đồng cho phép chi bảo trì từ quỹ này.", errorTitle: "Chưa đúng danh sách", error: "Chọn Có hoặc Không." },
    { sqref: "C14:C15", type: "decimal", operator: "greaterThanOrEqual", formula1: "0", allowBlank: true, errorTitle: "Số tiền", error: "Nhập số không âm, hoặc để trống." },
  );
  sheet.widths.set(1, 62); sheet.widths.set(2, 3); sheet.widths.set(3, 62); sheet.widths.set(4, 56);
  return sheet;
}

function buildLists(): Sheet {
  const sheet = new Sheet(LISTS);
  const columns = [
    ["Nguồn quỹ", FUNDS], ["Có / Không", YN], ["Mô hình", MODELS], ["Tính chất", NATURES], ["Chế độ quỹ bảo trì", QBT_MODES],
  ] as const;
  columns.forEach(([title, values], index) => {
    paint(sheet.cell(1, index + 1, title), { font: { bold: true, color: "FFFFFF" }, fill: NAVY, border: true });
    values.forEach((value, row) => paint(sheet.cell(row + 2, index + 1, value), { border: true, align: { wrap: true } }));
    sheet.widths.set(index + 1, index === 4 ? 62 : 28);
  });
  sheet.cell(8, 1, "Sheet này là nguồn của các danh sách thả xuống. Không đổi chữ, không xóa dòng.");
  return sheet;
}

function buildFast(): { sheet: Sheet; last: number } {
  const sheet = new Sheet("FAST");
  ["Mã FAST", "Diễn giải", "Tên tiếng Anh"].forEach((label, index) => paint(sheet.cell(1, index + 1, label), { font: { bold: true, color: "FFFFFF" }, fill: NAVY, border: true }));
  const rows = [...FAST_CODES.values()].sort((a, b) => a.code.localeCompare(b.code));
  rows.forEach((item, index) => {
    [item.code, item.vi, item.en].forEach((value, col) => paint(sheet.cell(index + 2, col + 1, value), { border: true, align: { wrap: true, vertical: "center" } }));
  });
  const last = Math.max(2, rows.length + 1);
  sheet.widths.set(1, 16); sheet.widths.set(2, 46); sheet.widths.set(3, 40);
  sheet.freeze = { row: 2, col: 1 };
  sheet.autoFilter = `A1:C${last}`;
  return { sheet, last };
}

function catalogRows(prepared: Prepared): CashflowCatalogRow[] {
  const rows: CashflowCatalogRow[] = [];
  for (const group of prepared.groups) {
    const kids = prepared.children.get(group.code) || [];
    if (!kids.length && String(group.fast_code || "").trim()) rows.push({ ...group, parent_code: group.code });
    rows.push(...kids);
  }
  return rows;
}

function buildCatalog(prepared: Prepared): { sheet: Sheet; last: number } {
  const sheet = new Sheet(CATALOG);
  paint(sheet.cell(1, 1, "DANH MỤC MÃ NGÂN SÁCH"), { font: { bold: true, size: 16, color: NAVY } });
  paint(sheet.cell(2, 1, "Cột A–K là mã con (chọn ở sheet chi tiết). Cột N–Q là mã mẹ. Diễn giải FAST tra từ danh mục FAST chính thức."), { font: { italic: true, color: "52616B" }, align: { wrap: true } });
  sheet.merges.push("A1:K1", "A2:K2");
  sheet.heights.set(2, 22);
  const headers = ["Mã mẹ", "Mã con", "Tên tiếng Việt", "Tên tiếng Anh", "Mã FAST", "Diễn giải FAST", "Đối chiếu FAST", "Ghi chú thay đổi", "Quỹ mặc định", "Loại", "Nhóm báo cáo"];
  headers.forEach((label, index) => paint(sheet.cell(4, index + 1, label), { font: { bold: true, color: "FFFFFF" }, fill: NAVY, border: true, align: { horizontal: "center", wrap: true, vertical: "center" } }));
  ["Mã mẹ", "Tên nhóm", "Tên tiếng Anh", "Loại"].forEach((label, index) => paint(sheet.cell(4, 14 + index, label), { font: { bold: true, color: "FFFFFF" }, fill: SECTION, border: true, align: { horizontal: "center", wrap: true, vertical: "center" } }));
  sheet.heights.set(4, 30);
  const rows = catalogRows(prepared);
  rows.forEach((row, index) => {
    const line = index + 5;
    const parent = String(row.parent_code || "").trim() || row.code;
    const values: Array<string | { formula: string }> = [
      parent, row.code, row.name, row.name_en || "", row.fast_code || "",
      { formula: `IF(E${line}="","",IFERROR(INDEX(FAST_DESC,MATCH(E${line},FAST_CODE,0)),"KHÔNG CÓ TRONG FAST"))` },
      { formula: `IF(E${line}="","",IF(F${line}="KHÔNG CÓ TRONG FAST","Không có trong FAST","Có"))` },
      row.change_note || "", fundLabel(row.fund), row.kind, row.report_group || "",
    ];
    values.forEach((value, col) => paint(sheet.cell(line, col + 1, value), { border: true, align: { wrap: true, vertical: "center" }, fill: col >= 5 && col <= 6 ? GREEN : undefined }));
  });
  prepared.groups.forEach((group, index) => {
    const line = index + 5;
    [group.code, group.name, group.name_en || "", group.kind].forEach((value, col) => paint(sheet.cell(line, 14 + col, value), { border: true, font: { bold: true }, fill: BLUE, align: { wrap: true, vertical: "center" } }));
  });
  const last = Math.max(5, rows.length + 4);
  [14, 14, 42, 36, 14, 36, 22, 28, 20, 14, 16].forEach((width, index) => sheet.widths.set(index + 1, width));
  [14, 36, 32, 14].forEach((width, index) => sheet.widths.set(14 + index, width));
  sheet.freeze = { row: 5, col: 3 };
  if (rows.length) sheet.autoFilter = `A4:K${last}`;
  return { sheet, last };
}

function buildDetail(prepared: Prepared, options: CashflowOptions, labels: string[]): { sheet: Sheet; meta: DetailMeta } {
  const sheet = new Sheet(DETAIL);
  const n = labels.length;
  const nsCols = labels.map((_, index) => colName(11 + index * 2));
  const dkCols = labels.map((_, index) => colName(12 + index * 2));
  const totalNs = colName(11 + n * 2);
  const totalDk = colName(12 + n * 2);
  const varCol = colName(13 + n * 2);
  const pctCol = colName(14 + n * 2);
  const explainCol = colName(15 + n * 2);
  const typeCol = colName(16 + n * 2);
  const fundCol = colName(17 + n * 2);
  const lastCol = 17 + n * 2;
  const lastLetter = colName(lastCol);
  const span = labels.length > 1 ? `${labels[0]} – ${labels[n - 1]}` : labels[0];
  paint(sheet.cell(1, 1, `CHI TIẾT DỰ THU – DỰ CHI ${span} – ${options.projectName.toUpperCase()}`), { font: { bold: true, size: 16, color: NAVY } });
  paint(sheet.cell(2, 1, "Chọn mã con ở cột B. Mã mẹ, FAST, tên, loại và quỹ áp dụng tự điền. NS dòng đầu mỗi mã lấy từ ngân sách đã duyệt; dòng thêm cùng mã thì để trống NS."), { align: { wrap: true, vertical: "center" }, font: { italic: true, color: "52616B" } });
  paint(sheet.cell(3, 1, "Ô vàng: nhập. Ô xanh: công thức. Nguồn quỹ trống = quỹ mặc định. Giải trình khi % đỏ (quá ±10% hoặc Ngoài NS). Không đổi tên sheet."), { align: { wrap: true, vertical: "center" } });
  sheet.merges.push(`A1:${lastLetter}1`, `A2:${lastLetter}2`, `A3:${lastLetter}3`);
  sheet.heights.set(2, 28); sheet.heights.set(3, 22);
  labels.forEach((label, index) => {
    const col = 11 + index * 2;
    paint(sheet.cell(4, col, label), { font: { bold: true, color: "FFFFFF" }, fill: NAVY, align: { horizontal: "center" }, border: true });
    paint(sheet.cell(4, col + 1), { fill: NAVY, border: true });
    sheet.merges.push(`${colName(col)}4:${colName(col + 1)}4`);
  });
  paint(sheet.cell(4, 11 + n * 2, "Cả kỳ"), { font: { bold: true, color: "FFFFFF" }, fill: SECTION, align: { horizontal: "center" }, border: true });
  for (let col = 12 + n * 2; col <= lastCol; col++) paint(sheet.cell(4, col), { fill: SECTION, border: true });
  sheet.merges.push(`${totalNs}4:${lastLetter}4`);
  const headers = ["STT", "Mã con", "Mã mẹ", "Mã FAST", "Tên khoản mục", "Nội dung chi tiết", "Đối tác / nhà cung cấp", "Nguồn quỹ (trống = mặc định)", "Có HĐ VAT", "Tính chất"];
  labels.forEach(() => headers.push("NS", "DỰ KIẾN"));
  headers.push("Tổng NS", "Tổng dự kiến", "Chênh lệch", "%", "Giải trình", "Loại", "Quỹ áp dụng");
  headers.forEach((label, index) => paint(sheet.cell(5, index + 1, label), { font: { bold: true, color: "FFFFFF", size: 10 }, fill: NAVY, border: true, align: { horizontal: "center", vertical: "center", wrap: true } }));
  sheet.heights.set(5, 32);

  let row = 6;
  const writeBanner = (group: CashflowCatalogRow) => {
    const line = row++;
    paint(sheet.cell(line, 1, group.code), { font: { bold: true }, fill: BLUE, border: true });
    paint(sheet.cell(line, 5, group.name), { font: { bold: true }, fill: BLUE, border: true });
    for (let col = 1; col <= lastCol; col++) if (col !== 1 && col !== 5) paint(sheet.cell(line, col), { fill: BLUE, border: true });
  };
  const writeInput = (code: string | undefined, budget: Array<number | null> | undefined, forecast: Array<number | null> | undefined, level: number) => {
    const line = row++;
    const formula = (text: string, col: number, fmt?: string) => paint(sheet.cell(line, col, { formula: text }), { border: true, fill: GREEN, numFmt: fmt, align: { vertical: "center", wrap: col === 5 } });
    formula(`IF(B${line}="","",COUNTA($B$6:B${line}))`, 1);
    paint(sheet.cell(line, 2, code || null), { border: true, fill: YELLOW, font: code ? { bold: true } : undefined });
    formula(`IF(B${line}="","",IFERROR(INDEX(DM_PAR,MATCH(B${line},DM_CODE,0)),"#MÃ?"))`, 3);
    formula(`IF(B${line}="","",IFERROR(INDEX(DM_FAST,MATCH(B${line},DM_CODE,0)),""))`, 4);
    formula(`IF(B${line}="","",IFERROR(INDEX(DM_NAME,MATCH(B${line},DM_CODE,0)),""))`, 5);
    for (let col = 6; col <= 10; col++) paint(sheet.cell(line, col, col === 9 && code ? "Có" : col === 10 && code ? "Phát sinh trong kỳ" : null), { border: true, fill: YELLOW, align: { vertical: "center" } });
    nsCols.forEach((letter, index) => {
      const amount = code ? budget?.[index] : null;
      const expected = code ? forecast?.[index] : null;
      paint(sheet.cell(line, 11 + index * 2, amount == null ? null : amount), { border: true, fill: YELLOW, numFmt: MONEY });
      paint(sheet.cell(line, 12 + index * 2, expected == null ? null : expected), { border: true, fill: YELLOW, numFmt: MONEY });
    });
    formula(nsCols.map((letter) => `N(${letter}${line})`).join("+"), 11 + n * 2, MONEY);
    formula(dkCols.map((letter) => `N(${letter}${line})`).join("+"), 12 + n * 2, MONEY);
    formula(`IF(AND(${totalNs}${line}=0,${totalDk}${line}=0),"",${totalNs}${line}-${totalDk}${line})`, 13 + n * 2, MONEY);
    formula(`IF(AND(${totalNs}${line}=0,${totalDk}${line}=0),"",IF(${totalNs}${line}=0,"Ngoài NS",${varCol}${line}/${totalNs}${line}))`, 14 + n * 2, PCT);
    paint(sheet.cell(line, 15 + n * 2), { border: true, fill: YELLOW, align: { wrap: true, vertical: "center" } });
    formula(`IF(B${line}="","",IFERROR(INDEX(DM_TYPE,MATCH(B${line},DM_CODE,0)),""))`, 16 + n * 2);
    formula(`IF(B${line}="","",IF(H${line}="",IFERROR(INDEX(DM_FUND,MATCH(B${line},DM_CODE,0)),""),H${line}))`, 17 + n * 2);
    if (level) sheet.outline.set(line, level);
  };
  const ordered = [...prepared.groups.filter((group) => group.kind === "DOANH THU"), ...prepared.groups.filter((group) => group.kind !== "DOANH THU")];
  for (const group of ordered) {
    const kids = prepared.children.get(group.code) || [];
    if (kids.length) writeBanner(group);
    if (!kids.length && String(group.fast_code || "").trim()) writeInput(group.code, options.budget?.get(group.code.toUpperCase()), options.forecast?.get(group.code.toUpperCase()), 0);
    for (const child of kids) writeInput(child.code, options.budget?.get(child.code.toUpperCase()), options.forecast?.get(child.code.toUpperCase()), 1);
  }
  const extraBanner = row++;
  paint(sheet.cell(extraBanner, 5, "Dòng thêm — cùng mã thì để trống cột NS, chỉ nhập dự kiến"), { font: { bold: true, italic: true }, fill: BLUE, border: true });
  for (let col = 1; col <= lastCol; col++) if (col !== 5) paint(sheet.cell(extraBanner, col), { fill: BLUE, border: true });
  for (let i = 0; i < EXTRA_ROWS; i++) writeInput(undefined, undefined, undefined, 0);
  const first = 6;
  const last = row - 1;
  sheet.summaryBelow = false;
  sheet.freeze = { row: 6, col: 6 };
  sheet.autoFilter = `A5:${lastLetter}${last}`;
  sheet.printTitleRows = [4, 5];
  sheet.landscapeFitWidth = true;
  const block = `${first}:${last}`;
  sheet.validations.push(
    { sqref: `B${block}`, type: "list", formula1: "DM_CODE", allowBlank: true, promptTitle: "Mã con", prompt: "Chọn mã con. Mã mẹ, FAST và tên tự điền.", errorTitle: "Sai mã", error: "Chọn mã trong danh mục." },
    { sqref: `H${block}`, type: "list", formula1: "L_FUND", allowBlank: true, promptTitle: "Nguồn quỹ", prompt: "Để trống nếu dùng quỹ mặc định của mã.", errorTitle: "Sai quỹ", error: "Chọn quỹ trong danh sách hoặc để trống." },
    { sqref: `I${block}`, type: "list", formula1: "L_YN", allowBlank: true, errorTitle: "Có HĐ VAT", error: "Chọn Có hoặc Không." },
    { sqref: `J${block}`, type: "list", formula1: "L_NATURE", allowBlank: true, errorTitle: "Tính chất", error: "Chọn Phát sinh trong kỳ hoặc Công nợ kỳ trước." },
    { sqref: [...nsCols, ...dkCols].map((letter) => `${letter}${block}`).join(" "), type: "decimal", operator: "greaterThanOrEqual", formula1: "0", allowBlank: true, errorTitle: "Số tiền", error: "Nhập số không âm, hoặc để trống." },
  );
  sheet.conditionalFormats.push(
    { sqref: `${pctCol}${first}:${pctCol}${last}`, formula: `OR(${pctCol}${first}="Ngoài NS",AND(ISNUMBER(${pctCol}${first}),ABS(${pctCol}${first})>0.1))` },
    { sqref: `${fundCol}${first}:${fundCol}${last}`, formula: `AND(LEFT(QBT_MODE,3)="BQT",${fundCol}${first}="Quỹ bảo trì")` },
  );
  [6, 12, 12, 12, 34, 36, 24, 24, 12, 20].forEach((width, index) => sheet.widths.set(index + 1, width));
  for (let col = 11; col <= lastCol; col++) sheet.widths.set(col, colName(col) === explainCol ? 28 : colName(col) === fundCol ? 20 : 14);
  return { sheet, meta: { first, last, parentCol: "C", codeCol: "B", typeCol, fundCol, nsCols, dkCols, totalNs, totalDk } };
}

function buildReport(detail: DetailMeta, labels: string[], projectName: string): Sheet {
  const sheet = new Sheet("Tổng hợp dòng tiền");
  const n = labels.length;
  const monthNs = (index: number) => 3 + index * 3;
  const totalNsCol = 3 + n * 3;
  const totalDkCol = totalNsCol + 1;
  const totalVarCol = totalNsCol + 2;
  const totalPctCol = totalNsCol + 3;
  const lastCol = totalPctCol;
  const lastLetter = colName(lastCol);
  const span = labels.length > 1 ? `${labels[0]} – ${labels[n - 1]}` : labels[0];
  paint(sheet.cell(1, 1, `TỔNG HỢP DÒNG TIỀN ${span} – ${projectName.toUpperCase()}`), { font: { bold: true, size: 16, color: NAVY } });
  paint(sheet.cell(2, 1, "Dòng G là tiền mặt tài khoản vận hành (mục đích 1.1). Chênh lệch NS và dự kiến phục vụ đối chiếu ngân sách tháng (mục đích 1.2). Đơn vị: đồng, chưa VAT."), { font: { italic: true, color: "52616B" }, align: { wrap: true } });
  paint(sheet.cell(3, 1, "C = A − B.   G = C + D1 − D2 − D3 − F.   M1–M3 không cộng vào G. Tháng G âm cần xử lý trước khi tới tháng đó."), { align: { wrap: true, vertical: "center" } });
  sheet.merges.push(`A1:${lastLetter}1`, `A2:${lastLetter}2`, `A3:${lastLetter}3`);
  sheet.heights.set(2, 28); sheet.heights.set(3, 22);
  labels.forEach((label, index) => {
    const col = monthNs(index);
    paint(sheet.cell(4, col, label), { font: { bold: true, color: "FFFFFF" }, fill: NAVY, align: { horizontal: "center" }, border: true });
    paint(sheet.cell(4, col + 1), { fill: NAVY, border: true });
    paint(sheet.cell(4, col + 2), { fill: NAVY, border: true });
    sheet.merges.push(`${colName(col)}4:${colName(col + 2)}4`);
  });
  paint(sheet.cell(4, totalNsCol, "Cả kỳ"), { font: { bold: true, color: "FFFFFF" }, fill: SECTION, align: { horizontal: "center" }, border: true });
  for (let col = totalDkCol; col <= lastCol; col++) paint(sheet.cell(4, col), { fill: SECTION, border: true });
  sheet.merges.push(`${colName(totalNsCol)}4:${lastLetter}4`);
  paint(sheet.cell(5, 1, "Mã"), { font: { bold: true, color: "FFFFFF" }, fill: NAVY, border: true, align: { horizontal: "center" } });
  paint(sheet.cell(5, 2, "Khoản mục"), { font: { bold: true, color: "FFFFFF" }, fill: NAVY, border: true, align: { horizontal: "center" } });
  for (let index = 0; index < n; index++) ["NS", "Dự kiến", "Chênh lệch"].forEach((label, offset) => paint(sheet.cell(5, monthNs(index) + offset, label), { font: { bold: true, color: "FFFFFF", size: 10 }, fill: NAVY, border: true, align: { horizontal: "center", wrap: true } }));
  ["Tổng NS", "Tổng dự kiến", "Chênh lệch", "%"].forEach((label, offset) => paint(sheet.cell(5, totalNsCol + offset, label), { font: { bold: true, color: "FFFFFF", size: 10 }, fill: SECTION, border: true, align: { horizontal: "center", wrap: true } }));
  sheet.heights.set(5, 30);

  let cursor = 6;
  const place = (nodes: CashflowLayoutNode[]): Placed[] => nodes.map((node) => {
    const row = cursor++;
    return { node, row, children: node.children ? place(node.children) : [] };
  });
  const placed = place(CASHFLOW_LAYOUT);
  const byId = new Map<string, Placed>();
  const index = (list: Placed[]) => list.forEach((item) => { byId.set(item.node.id, item); index(item.children); });
  index(placed);
  const range = (col: string) => absRange(DETAIL, col, detail.first, detail.last);
  const sumifs = (sumCol: string, criteria: Array<[string, string]>) => {
    const args = [range(sumCol)];
    for (const [col, value] of criteria) args.push(range(col), `"${value}"`);
    return `SUMIFS(${args.join(",")})`;
  };
  const lineFormula = (node: CashflowLayoutNode, sumCol: string, column: number) => {
    if (node.match === "parent") return sumifs(sumCol, [[detail.parentCol, node.code || ""], [detail.fundCol, node.fund || ""]]);
    if (node.match === "code") {
      const criteria: Array<[string, string]> = [[detail.codeCol, node.code || ""]];
      if (node.fund) criteria.push([detail.fundCol, node.fund]);
      return sumifs(sumCol, criteria);
    }
    if (node.match === "typefund") {
      const criteria: Array<[string, string]> = [[detail.typeCol, node.kind || ""], [detail.fundCol, node.fund || ""]];
      if (node.exclude?.length) criteria.push([detail.codeCol, `<>${node.exclude[0]}`]);
      return sumifs(sumCol, criteria);
    }
    const letter = colName(column);
    const base = sumifs(sumCol, [[detail.typeCol, "CHI PHÍ"], [detail.fundCol, node.fund || ""]]);
    return `${base}-${letter}${byId.get("EMO8")!.row}-${letter}${byId.get("EMO9")!.row}`;
  };
  const sumChildren = (column: number, children: Placed[]) => {
    if (!children.length) return "0";
    const letter = colName(column);
    const rows = children.map((child) => child.row);
    const contiguous = rows.every((item, index) => index === 0 || item === rows[index - 1] + 1);
    return contiguous ? `SUM(${letter}${rows[0]}:${letter}${rows[rows.length - 1]})` : `SUM(${rows.map((item) => letter + item).join(",")})`;
  };
  const calcFormula = (column: number, expr: CashflowLayoutNode["expr"]) => (expr || []).map((term, index) => {
    const cell = colName(column) + byId.get(term.id)!.row;
    if (index === 0) return (term.sign < 0 ? "-" : "") + cell;
    return (term.sign < 0 ? "-" : "+") + cell;
  }).join("");
  const fillNode = (item: Placed) => {
    const { node, row } = item;
    const memo = node.id === "M" || node.id.startsWith("M");
    const emphasis = node.id === "G" ? NAVY : node.role === "section" ? SECTION : "";
    const baseFill = emphasis || (node.role === "calc" ? BLUE : memo ? MEMO : node.role === "group" ? "EEF3F8" : "FFFFFF");
    const font = { bold: node.role !== "line", color: emphasis ? "FFFFFF" : NAVY, size: node.id === "G" ? 12 : 10 };
    paint(sheet.cell(row, 1, node.id), { font, fill: baseFill, border: true, align: { horizontal: "center", vertical: "center" } });
    paint(sheet.cell(row, 2, node.label), { font, fill: baseFill, border: true, align: { wrap: true, vertical: "center" } });
    sheet.heights.set(row, node.label.length > 80 ? 36 : 20);
    const columns: number[] = [];
    for (let index = 0; index < n; index++) columns.push(monthNs(index), monthNs(index) + 1, monthNs(index) + 2);
    columns.push(totalNsCol, totalDkCol, totalVarCol, totalPctCol);
    for (const column of columns) {
      const letter = colName(column);
      const monthIndex = labels.findIndex((_, index) => monthNs(index) === column || monthNs(index) + 1 === column || monthNs(index) + 2 === column);
      let formula = "";
      if (monthIndex >= 0 && column === monthNs(monthIndex)) formula = node.role === "line" ? lineFormula(node, detail.nsCols[monthIndex], column) : node.role === "calc" ? calcFormula(column, node.expr) : sumChildren(column, item.children);
      else if (monthIndex >= 0 && column === monthNs(monthIndex) + 1) formula = node.role === "line" ? lineFormula(node, detail.dkCols[monthIndex], column) : node.role === "calc" ? calcFormula(column, node.expr) : sumChildren(column, item.children);
      else if (monthIndex >= 0) formula = `IF(AND(N(${colName(column - 2)}${row})=0,N(${colName(column - 1)}${row})=0),"",${colName(column - 2)}${row}-${colName(column - 1)}${row})`;
      else if (column === totalNsCol) formula = labels.map((_, index) => `${colName(monthNs(index))}${row}`).join("+");
      else if (column === totalDkCol) formula = labels.map((_, index) => `${colName(monthNs(index) + 1)}${row}`).join("+");
      else if (column === totalVarCol) formula = `IF(AND(N(${colName(totalNsCol)}${row})=0,N(${colName(totalDkCol)}${row})=0),"",${colName(totalNsCol)}${row}-${colName(totalDkCol)}${row})`;
      else formula = `IF(N(${colName(totalNsCol)}${row})=0,"",${colName(totalVarCol)}${row}/${colName(totalNsCol)}${row})`;
      const numFmt = letter === colName(totalPctCol) ? PCT : MONEY;
      paint(sheet.cell(row, column, { formula }), { font, fill: node.role === "line" ? GREEN : baseFill, border: true, numFmt, align: { horizontal: "right" } });
    }
    item.children.forEach(fillNode);
  };
  placed.forEach(fillNode);

  const check = cursor + 1;
  const balanceNs = check;
  const balanceDk = check;
  paint(sheet.cell(check, 2, "Kiểm tra cân đối với sheet chi tiết (phải bằng 0)"), { font: { bold: true }, border: true, align: { wrap: true, vertical: "center" } });
  const covered = ["A", "B", "D1", "D2", "D3", "F", "M1", "M2", "M3"];
  const balance = (column: number, detailCol: string) => `ROUND(SUM(${absRange(DETAIL, detailCol, detail.first, detail.last)})-(${covered.map((id) => colName(column) + byId.get(id)!.row).join("+")}),0)`;
  paint(sheet.cell(balanceNs, totalNsCol, { formula: balance(totalNsCol, detail.totalNs) }), { border: true, numFmt: MONEY, fill: YELLOW, font: { bold: true } });
  paint(sheet.cell(balanceDk, totalDkCol, { formula: balance(totalDkCol, detail.totalDk) }), { border: true, numFmt: MONEY, fill: YELLOW, font: { bold: true } });
  const qbt = check + 1;
  paint(sheet.cell(qbt, 2, "Quy tắc Quỹ bảo trì"), { font: { bold: true }, border: true });
  paint(sheet.cell(qbt, 3, { formula: `IF(AND(LEFT(QBT_MODE,3)="BQT",ROUND(${colName(totalDkCol)}${byId.get("M1")!.row},0)<>0),"SAI – BQT trực tiếp chi Quỹ bảo trì: không ghi dự chi quỹ bảo trì","OK")` }), { border: true, fill: YELLOW, font: { bold: true }, align: { wrap: true } });
  sheet.merges.push(`C${qbt}:${lastLetter}${qbt}`);
  const ckht = check + 2;
  paint(sheet.cell(ckht, 2, "Quy tắc chi bảo trì từ quỹ cam kết hoàn trả"), { font: { bold: true }, border: true });
  paint(sheet.cell(ckht, 3, { formula: `IF(AND(CKHT<>"Có",ROUND(${colName(totalDkCol)}${byId.get("D3.2")!.row},0)<>0),"SAI – hợp đồng không cho chi bảo trì từ quỹ cam kết hoàn trả","OK")` }), { border: true, fill: YELLOW, font: { bold: true }, align: { wrap: true } });
  sheet.merges.push(`C${ckht}:${lastLetter}${ckht}`);
  const sign = check + 4;
  paint(sheet.cell(sign, 2, "Lập bởi – Trưởng ban quản lý"), { font: { bold: true, color: NAVY } });
  paint(sheet.cell(sign, 6, "Kiểm tra – Trưởng phòng"), { font: { bold: true, color: NAVY } });
  paint(sheet.cell(sign, totalNsCol, "Phê duyệt – Trưởng khối quản lý bất động sản"), { font: { bold: true, color: NAVY } });
  sheet.heights.set(check, 24); sheet.heights.set(qbt, 24); sheet.heights.set(ckht, 24);
  sheet.conditionalFormats.push(
    { sqref: `${colName(totalNsCol)}${balanceNs}`, formula: `${colName(totalNsCol)}${balanceNs}<>0` },
    { sqref: `${colName(totalDkCol)}${balanceDk}`, formula: `${colName(totalDkCol)}${balanceDk}<>0` },
    { sqref: `C${qbt}`, formula: `LEFT(C${qbt},3)="SAI"` },
    { sqref: `C${ckht}`, formula: `LEFT(C${ckht},3)="SAI"` },
    ...labels.map((_, index) => ({ sqref: `${colName(monthNs(index) + 1)}${byId.get("G")!.row}`, formula: `${colName(monthNs(index) + 1)}${byId.get("G")!.row}<0` })),
    { sqref: `${colName(totalDkCol)}${byId.get("G")!.row}`, formula: `${colName(totalDkCol)}${byId.get("G")!.row}<0` },
  );
  sheet.widths.set(1, 8); sheet.widths.set(2, 62);
  for (let col = 3; col <= lastCol; col++) sheet.widths.set(col, 15);
  sheet.freeze = { row: 6, col: 3 };
  sheet.printTitleRows = [4, 5];
  sheet.landscapeFitWidth = true;
  return sheet;
}

export function buildCashflowSheets(catalog: CashflowCatalogRow[], options: CashflowOptions): { sheets: Sheet[]; names: WorkbookName[] } {
  const labels = cashflowMonths(options.from, options.months);
  const prepared = prepare(catalog);
  const guide = buildGuide(options, labels);
  const info = buildInfo(options, labels);
  const lists = buildLists();
  const fast = buildFast();
  const catalogSheet = buildCatalog(prepared);
  const detail = buildDetail(prepared, options, labels);
  const report = buildReport(detail.meta, labels, options.projectName);
  const codeLast = Math.max(5, catalogRows(prepared).length + 4);
  const parentLast = Math.max(5, prepared.groups.length + 4);
  const names: WorkbookName[] = [
    { name: "DM_CODE", ref: absRange(CATALOG, "B", 5, codeLast) },
    { name: "DM_PAR", ref: absRange(CATALOG, "A", 5, codeLast) },
    { name: "DM_NAME", ref: absRange(CATALOG, "C", 5, codeLast) },
    { name: "DM_FAST", ref: absRange(CATALOG, "E", 5, codeLast) },
    { name: "DM_FUND", ref: absRange(CATALOG, "I", 5, codeLast) },
    { name: "DM_TYPE", ref: absRange(CATALOG, "J", 5, codeLast) },
    { name: "DM_PCODE", ref: absRange(CATALOG, "N", 5, parentLast) },
    { name: "DM_PNAME", ref: absRange(CATALOG, "O", 5, parentLast) },
    { name: "FAST_CODE", ref: absRange("FAST", "A", 2, fast.last) },
    { name: "FAST_DESC", ref: absRange("FAST", "B", 2, fast.last) },
    { name: "L_FUND", ref: absRange(LISTS, "A", 2, 1 + FUNDS.length) },
    { name: "L_YN", ref: absRange(LISTS, "B", 2, 1 + YN.length) },
    { name: "L_MODEL", ref: absRange(LISTS, "C", 2, 1 + MODELS.length) },
    { name: "L_NATURE", ref: absRange(LISTS, "D", 2, 1 + NATURES.length) },
    { name: "L_QBTMODE", ref: absRange(LISTS, "E", 2, 1 + QBT_MODES.length) },
    { name: "PRJ_NAME", ref: absCell(INFO, "C", 6) },
    { name: "PRJ_CODE", ref: absCell(INFO, "C", 7) },
    { name: "MODEL", ref: absCell(INFO, "C", 8) },
    { name: "QBT_MODE", ref: absCell(INFO, "C", 9) },
    { name: "CKHT", ref: absCell(INFO, "C", 10) },
    { name: "FC_START", ref: absCell(INFO, "C", 11) },
    { name: "VERSION", ref: absCell(INFO, "C", 12) },
    { name: "BAL_DATE", ref: absCell(INFO, "C", 13) },
    { name: "AR_OPEN", ref: absCell(INFO, "C", 14) },
    { name: "AP_OPEN", ref: absCell(INFO, "C", 15) },
    { name: "BM", ref: absCell(INFO, "C", 16) },
  ];
  return { sheets: [guide, info, detail.sheet, report, catalogSheet.sheet, lists, fast.sheet], names };
}

export function buildCashflowWorkbook(catalog: CashflowCatalogRow[], options: CashflowOptions): Uint8Array {
  const built = buildCashflowSheets(catalog, options);
  return writeWorkbook(built.sheets, { names: built.names });
}
