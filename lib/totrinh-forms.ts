// Bộ mẫu tờ trình (Memo kênh trình duyệt v3.0): 01A / 01B / 02, mỗi loại có bản đầy đủ (Đ) và rút gọn (R).
// Tệp này chỉ mô tả mẫu và tính toán, không gọi DB hay React: dùng chung cho màn hình điền, bản in và test.

export type FormCode = "01A-D" | "01A-R" | "01B-D" | "01B-R" | "02-D" | "02-R";
export type Family = "01A" | "01B" | "02";
export type Opt = { v: string; vi: string; en?: string };
// Nhãn dùng "_chữ_" cho phần tiếng Anh (in nghiêng xanh như mẫu). print: "hide" = chỉ để nhập, không in; "inline" = in nối dòng.
export type Field =
  | { key: string; kind: "text" | "long" | "date" | "money"; label?: string; hint?: string; init?: string; print?: "hide" | "inline" }
  | { key: string; kind: "radio" | "checks"; label?: string; opts: Opt[]; init?: string | string[]; other?: string; hint?: string; stack?: boolean; enLine?: boolean }
  | { kind: "static"; vi: string; en?: string; bold?: boolean };
export type Row = { vi: string; en?: string; items: Field[] };
export type Col = { vi: string; en?: string; kind?: "text" | "money" };
export type Cond = { key: string; is: string[] };
export type Block = (
  | { t: "para"; key: string; vi?: string; en?: string; init: string; plain?: boolean }
  | { t: "rows"; rows: Row[] }
  | { t: "field"; vi?: string; en?: string; field: Field }
  // groups: dòng tiêu đề gộp phía trên các cột (bỏ cột đầu); sums: chỉ số cột thành tiền để in dòng Cộng / VAT / Tổng cộng.
  | { t: "table"; key: string; vi?: string; en?: string; cols: Col[]; labels?: string[]; init?: string[][]; add?: boolean; note?: string; groups?: { vi: string; en?: string; span: number }[]; sums?: number[] }
  | { t: "budget"; short?: boolean }
  | { t: "quotes"; rows: number }
  | { t: "grid3" }
  | { t: "deficit" }
  | { t: "revenue" }
  | { t: "text"; vi: string; en?: string }
  | { t: "heading"; vi: string; en?: string }
) & { when?: Cond; hint?: string; noPrint?: boolean };
export type Section = { id: string; no: string; vi: string; en: string; opt?: string; blocks: Block[] };
export type FormDef = {
  code: FormCode; family: Family; full: boolean; name: string;
  type: { vi: string; en: string }; refInit: string; header: Row[]; sections: Section[];
};
export type Value = string | string[];
export type TotrinhData = { v: Record<string, Value>; t: Record<string, string[][]>; off: string[] };

export const FORM_CODES: FormCode[] = ["01A-R", "01A-D", "01B-R", "01B-D", "02-R", "02-D"];

// ---------- số tiền ----------
export function money(raw: unknown): number | null {
  const text = String(raw ?? "").replace(/\s|đ|vnđ|vnd/gi, "");
  if (!text) return null;
  const clean = text.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}
export function fmt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.round(n));
}
const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
function readTriple(n: number, full: boolean): string {
  const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), u = n % 10;
  const out: string[] = [];
  if (full || h) out.push(DIGITS[h] + " trăm");
  if (t === 0 && u) { if (full || h) out.push("lẻ"); }
  else if (t === 1) out.push("mười");
  else if (t > 1) out.push(DIGITS[t] + " mươi");
  if (u) out.push(u === 5 && t ? "lăm" : u === 1 && t > 1 ? "mốt" : u === 4 && t > 1 ? "tư" : DIGITS[u]);
  return out.join(" ");
}
/** Đọc số tiền bằng chữ, ví dụ 1.250.000 → "Một triệu hai trăm năm mươi nghìn đồng". */
export function inWords(raw: number | null): string {
  if (raw == null || !Number.isFinite(raw)) return "";
  let n = Math.round(Math.abs(raw));
  if (n === 0) return "Không đồng";
  const units = ["", " nghìn", " triệu", " tỷ", " nghìn tỷ", " triệu tỷ"];
  const groups: number[] = [];
  while (n > 0) { groups.push(n % 1000); n = Math.floor(n / 1000); }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i]) parts.push(readTriple(groups[i], i < groups.length - 1) + units[i]);
  }
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  return (raw < 0 ? "Âm " : "") + text.charAt(0).toUpperCase() + text.slice(1) + " đồng";
}

// ---------- giá trị ----------
export function str(data: TotrinhData, key: string): string {
  const value = data.v[key];
  return Array.isArray(value) ? value.join(", ") : value || "";
}
export function list(data: TotrinhData, key: string): string[] {
  const value = data.v[key];
  return Array.isArray(value) ? value : value ? [value] : [];
}
export function holds(data: TotrinhData, cond?: Cond): boolean {
  if (!cond) return true;
  const value = data.v[cond.key];
  const values = Array.isArray(value) ? value : [value || ""];
  return cond.is.some(item => values.includes(item));
}

export type BudgetCalc = { a: number | null; b: number | null; c: number | null; d: number | null; e: number | null; f: number | null };
export function budgetCalc(data: TotrinhData, short: boolean): BudgetCalc {
  const a = money(data.v["b.a"]), b = short ? null : money(data.v["b.b"]), d = money(data.v["b.d"]);
  const c = short ? money(data.v["b.c"]) : a != null ? a - (b || 0) : null;
  const e = c != null && d != null ? c - d : null;
  const f = !short && a ? ((b || 0) + (d || 0)) * 100 / a : null;
  return { a, b, c, d, e, f };
}
export function grid3Calc(data: TotrinhData) {
  const rows = data.t.g || [];
  const vat = money(data.v["g.vat"]) ?? 10;
  const sums = [1, 2, 3].map(col => rows.reduce((total, row) => total + (money(row[col]) || 0), 0));
  const used = [1, 2, 3].map(col => rows.some(row => money(row[col]) != null));
  return { sums, vat, taxes: sums.map(s => s * vat / 100), totals: sums.map(s => s * (1 + vat / 100)), used };
}
export function revenueCalc(data: TotrinhData) {
  const a = money(data.v["r.a"]), n = money(data.v["r.n"]), c = money(data.v["r.c"]) || 0, d = money(data.v["r.d"]) || 0;
  const b = a != null && n ? a * n : null;
  const e = b != null ? b - c - d : null;
  const f = e != null && n ? e / n : null;
  return { a, n, b, c, d, e, f };
}
export function compareText(value: number | null, budget: number | null): string {
  if (value == null || budget == null) return "";
  const diff = value - budget;
  if (diff === 0) return "Bằng ngân sách";
  return diff < 0 ? `Thấp hơn ${fmt(-diff)}` : `Vượt ${fmt(diff)}`;
}

// ---------- chọn mẫu (Mẫu 00) ----------
export type WizardStep = { id: string; q: string; detail?: string };
// ---------- mô tả nhóm cho màn hình chọn mẫu ----------
// shared: phần hai bản đều có; full: phần bản đầy đủ thêm hoặc làm kỹ hơn so với bản rút gọn.
export type FamilyInfo = { family: Family; title: string; to: string; use: string; short: string[]; full: string[] };
export const FAMILIES: FamilyInfo[] = [
  {
    family: "01A", title: "Quỹ vận hành", to: "Gửi Ban Giám đốc Demo Property",
    use: "Thuê, gia hạn, thay đơn vị dịch vụ; mua sắm, sửa chữa nhỏ, sự kiện cư dân.",
    short: ["2 báo giá", "Bảng ngân sách gọn (theo FAST)", "Tăng EB: trả lời 4 câu"],
    full: ["3 báo giá", "Hiện trạng tách 3 ý: hiện trạng, lý do, hệ quả", "Bảng ngân sách đủ: đã dùng lũy kế, tỷ lệ sử dụng", "Tăng EB: trả lời đủ 7 câu", "Thêm Rủi ro và Tiến độ", "Phụ lục 01: chào giá quy đổi định biên, đánh giá 8 tiêu chí"],
  },
  {
    family: "01B", title: "Quỹ bảo trì, hoàn trả, kết dư", to: "Gửi BQT / Chủ đầu tư và Ban Giám đốc Demo Property",
    use: "Sửa chữa, thay thiết bị, chọn nhà thầu bằng quỹ bảo trì 2%, quỹ hoàn trả, quỹ kết dư.",
    short: ["3 báo giá", "Bảng ngân sách đủ", "Giải trình ngoài kế hoạch, bảng thâm hụt"],
    full: ["Hiện trạng tách 3 ý: hiện trạng, lý do, hệ quả", "Thêm Rủi ro và Tiến độ", "Phụ lục 01: bảng giá theo hạng mục, đánh giá 7 tiêu chí kỹ thuật"],
  },
  {
    family: "02", title: "Khai thác sở hữu chung", to: "Gửi BQT / Chủ đầu tư, đồng gửi Khối QLBĐS",
    use: "Cho thuê mặt bằng, quảng cáo, trạm viễn thông, ATM, máy bán hàng …",
    short: ["Hiện trạng khu vực", "Bảng so sánh đơn vị (khi có từ 2 đơn vị)", "Phương án tài chính, phân bổ nguồn thu"],
    full: ["Thêm mục Đơn vị đề xuất và năng lực", "Thêm Điều kiện và kiểm soát vận hành", "Thêm Rủi ro và Tiến độ", "Phụ lục 01: so sánh chi tiết 9 tiêu chí"],
  },
];

export const FULL_TRIGGERS = [
  "Giá trị > 50 triệu đồng/lần hoặc tổng hợp đồng > 200 triệu đồng (chưa VAT).",
  "Lựa chọn mới hoặc thay thế đơn vị dịch vụ định kỳ, bất kể giá trị.",
  "Quỹ bảo trì: chủ trương – dự toán sửa chữa lớn, chọn nhà thầu mới.",
  "Khai thác sở hữu chung mới, thay đơn vị khai thác, giảm đơn giá.",
  "Phần tăng EB thuộc hồ sơ đầy đủ (vượt hạn mức của Phó GĐ theo Memo Tăng ngân sách).",
  "BQT / CĐT yêu cầu bằng văn bản; có khiếu nại, tranh chấp, sự cố an toàn, rủi ro pháp lý.",
];
export const WIZARD: WizardStep[] = [
  { id: "q1", q: "Sự cố khẩn cấp ảnh hưởng an toàn / dịch vụ thiết yếu?", detail: "Kênh K: xin chấp thuận Phó GĐ (điện thoại / email / Zalo) trước, báo cáo sự việc trong 24 giờ, rồi hợp thức hóa bằng mẫu tương ứng trong 03 ngày làm việc." },
  { id: "q2", q: "Đã có hợp đồng / tờ trình khung / kế hoạch tháng được duyệt và còn hạn mức?" },
  { id: "q3", q: "Chi phí định kỳ / bắt buộc (điện, nước, phí…) hoặc nhóm việc mới chưa có báo giá, mà EB không đủ?" },
  { id: "q4", q: "Thu từ khai thác phần sở hữu chung?" },
  { id: "q5", q: "Chi từ Quỹ bảo trì / Quỹ hoàn trả / Quỹ kết dư?" },
  { id: "q6", q: "Quỹ vận hành, EB còn đủ, ≤ 10 triệu đồng/lần, không chọn / thay đơn vị dịch vụ định kỳ?" },
  { id: "q7", q: "Thuộc trường hợp bắt buộc tờ trình đầy đủ (mục 3.2.3 Memo)?" },
];
export type WizardResult =
  | { kind: "ask"; step: WizardStep; urgent: boolean }
  | { kind: "none" | "ttns" | "email"; urgent: boolean; text: string }
  | { kind: "form"; code: FormCode; urgent: boolean };
/** Trả lời lần lượt, dừng ở câu "Có" đầu tiên (Mẫu 00). Câu 1 chỉ đánh dấu khẩn cấp rồi đi tiếp. */
export function wizard(answers: Record<string, boolean | undefined>): WizardResult {
  const urgent = answers.q1 === true;
  const ask = (id: string): WizardResult => ({ kind: "ask", step: WIZARD.find(step => step.id === id)!, urgent });
  if (answers.q1 === undefined) return ask("q1");
  if (!urgent) {
    if (answers.q2 === undefined) return ask("q2");
    if (answers.q2) return { kind: "none", urgent, text: "Không phải trình: thanh toán theo Quy định hồ sơ thanh toán." };
  }
  if (answers.q3 === undefined) return ask("q3");
  if (answers.q3) return { kind: "ttns", urgent, text: "Lập Đề xuất tăng ngân sách (TT.NS) theo Memo Tăng ngân sách, không dùng các mẫu tờ trình này. Hub chưa có mẫu TT.NS." };
  if (answers.q4 === undefined) return ask("q4");
  const family: Family | null = answers.q4 ? "02" : null;
  if (!family && answers.q5 === undefined) return ask("q5");
  const fam: Family | null = family || (answers.q5 ? "01B" : null);
  if (!fam) {
    if (answers.q6 === undefined) return ask("q6");
    if (answers.q6) return { kind: "email", urgent, text: "Dùng Mẫu A – Email trình duyệt (Kênh A). Hub chưa có Mẫu A; nếu cấp trên vẫn yêu cầu văn bản, chọn mẫu 01A rút gọn." };
  }
  if (answers.q7 === undefined) return ask("q7");
  const base = fam || "01A";
  return { kind: "form", code: `${base}-${answers.q7 ? "D" : "R"}` as FormCode, urgent };
}

// ---------- mảnh dùng chung ----------
const opt = (v: string, vi: string, en?: string): Opt => ({ v, vi, en });
const PRIORITY: Row = {
  vi: "Mức độ ưu tiên", en: "Priority", items: [
    { key: "h.priority", kind: "radio", opts: [opt("urgent", "Khẩn cấp", "Urgent"), opt("high", "Cao", "High"), opt("normal", "Bình thường", "Normal")], init: "normal" },
    { key: "h.priorityWhy", kind: "text", label: "Lý do (nếu Khẩn cấp / Cao) / _Reason (if Urgent / High)_", hint: "Hợp đồng hiện hữu hết hạn / đơn vị hiện hữu thông báo chấm dứt – tăng giá cần phản hồi bằng văn bản / sự cố an toàn …" },
  ],
};
const SUBMITTER: Row = {
  vi: "Người trình", en: "Submitted by", items: [
    { key: "h.name", kind: "text", label: "Họ tên / _Name_" },
    { key: "h.title", kind: "text", label: "Chức vụ / _Title_", init: "[Trưởng Ban Quản lý / Phó Ban Quản lý / Giám sát dịch vụ tòa nhà …]" },
    { kind: "static", vi: "Bộ phận / _Department_: Ban Quản lý Tòa nhà {project}" },
  ],
};
const DATE: Row = { vi: "Ngày trình", en: "Submission date", items: [{ key: "h.date", kind: "date" }] };
const PROJECT: Row = { vi: "Dự án", en: "Project", items: [{ kind: "static", vi: "Nhà chung cư {project}", bold: true }] };
const VAT_OPTS = [opt("excl", "Chưa bao gồm VAT", "Excl. VAT"), opt("incl", "Đã bao gồm VAT", "Incl. VAT")];
const AMOUNT: Row = {
  vi: "Tổng giá trị trình duyệt", en: "Total amount requested", items: [
    { key: "h.amount", kind: "money", label: "Số tiền (VNĐ)" },
    { key: "h.amountUnit", kind: "text", label: "Ghi thêm sau số tiền", init: "[/tháng – đối với dịch vụ định kỳ; ghi thêm giá trị cả thời hạn hợp đồng nếu có]", print: "hide" },
    { key: "h.vat", kind: "radio", opts: VAT_OPTS, init: "excl" },
    { kind: "static", vi: "Bằng chữ / _In words_: {words:h.amount}" },
  ],
};
const TO_OWNER = (note: string): Row => ({
  vi: "Kính gửi", en: "To", items: [
    { key: "h.to", kind: "radio", stack: true, opts: [opt("bqt", "Ban Quản trị nhà chung cư {project}", "The Building Owners’ Committee of {project}"), opt("cdt", "Chủ đầu tư – {v:h.developer}", "The Developer – {v:h.developer}")], init: "bqt", hint: note },
    { key: "h.developer", kind: "text", label: "Tên Chủ đầu tư (nếu gửi CĐT)", print: "hide" },
    { kind: "static", vi: "và Ban Giám đốc Công ty TNHH Demo Property", en: "and the Board of Directors – Demo Property Co., Ltd.", bold: true },
  ],
});
const SCHEDULE_COLS: Col[] = [{ vi: "Công việc", en: "Task" }, { vi: "Thời gian", en: "Timing" }, { vi: "Phụ trách", en: "Owner" }];
const TIMING_HINT = "Cập nhật thời gian theo thời điểm dự kiến được phê duyệt, không ghi thời điểm lập tờ trình. Thời hạn xử lý khuyến nghị mỗi cấp: khẩn cấp 24 giờ; cao 03 ngày làm việc; bình thường 05–07 ngày làm việc.";
const SIGN: Section = { id: "sign", no: "", vi: "PHẦN KÝ VÀ PHÊ DUYỆT", en: "SUBMISSION & APPROVAL", blocks: [{
  t: "rows", rows: [
    { vi: "Người lập", en: "Prepared by", items: [{ key: "s.prepName", kind: "text", label: "Họ tên" }, { key: "s.prepTitle", kind: "text", label: "Chức vụ", init: "[Giám sát dịch vụ tòa nhà / Kỹ sư trưởng / Kế toán / Phó Ban Quản lý …]" }] },
    { vi: "Kiểm soát và trình", en: "Checked & submitted by", items: [{ key: "s.headName", kind: "text", label: "Họ tên Trưởng Ban Quản lý Tòa nhà" }] },
    { vi: "Cấp kiểm soát / phê duyệt", en: "Reviewers & approvers", items: [
      { key: "s.opsName", kind: "text", label: "Trưởng phòng Quản lý Vận hành" },
      { key: "s.deputyName", kind: "text", label: "Phó Giám đốc Khối Quản lý Bất động sản" },
      { key: "s.techName", kind: "text", label: "Phó Giám đốc Khối Cơ điện – Năng lượng (01B có cơ điện)" },
      { key: "s.dirName", kind: "text", label: "Giám đốc Công ty" },
      { key: "s.ownerName", kind: "text", label: "Người ký phía BQT / CĐT" },
    ] },
  ],
}], };
const lines = (...items: string[]) => items.join("\n");

// ---------- 01A: Quỹ vận hành ----------
function form01A(full: boolean): FormDef {
  const k = full ? 7 : 5;
  const sections: Section[] = [
    { id: "basis", no: "I", vi: "CĂN CỨ", en: "BASIS OF SUBMISSION", blocks: [{
      t: "para", key: "p.basis", hint: full ? "Xóa các căn cứ không áp dụng; giữ thứ tự: pháp luật → hợp đồng QLVH → quy chế / nghị quyết → ngân sách → hợp đồng hiện hữu → báo giá → hiện trạng." : "Tối đa 03 căn cứ trực tiếp: hợp đồng QLVH và ngân sách / EB; báo giá; công văn, biên bản sự cố nếu có. Không trích dẫn luật chung.",
      init: full ? lines(
        "Căn cứ Luật Nhà ở số 27/2023/QH15 và Quy chế quản lý, sử dụng nhà chung cư ban hành kèm theo Thông tư 05/2024/TT-BXD;",
        "Căn cứ Hợp đồng dịch vụ quản lý vận hành số [số HĐ] ngày [dd/mm/yyyy] ký giữa [Ban Quản trị / Chủ đầu tư] và Công ty TNHH Demo Property, cùng Phụ lục số […] – [Ngân sách vận hành / Kế hoạch chi phí ngân sách bảo trì & vận hành năm … / Thỏa thuận gói đầu tư tài trợ];",
        "Căn cứ Ngân sách vận hành năm [năm] đã được phê duyệt: hạng mục [tên hạng mục – mã … – giá trị … VNĐ/tháng (chưa VAT)];",
        "Căn cứ Hợp đồng dịch vụ số [số HĐ] ngày [dd/mm/yyyy] với [đơn vị cung cấp hiện hữu] và Công văn / Thông báo số […] ngày [dd/mm/yyyy] của đơn vị về việc [đề nghị điều chỉnh đơn giá / chấm dứt hợp đồng] (đính kèm);",
        "Căn cứ kết quả Khảo sát mức độ hài lòng của cư dân [quý/năm] và các phản ánh, biên bản đánh giá chất lượng dịch vụ [nếu có];",
        "Căn cứ [quy định pháp luật chuyên ngành / quy chuẩn kỹ thuật / yêu cầu kiểm định, bảo trì định kỳ / khuyến cáo của nhà sản xuất – nếu có];",
        "Căn cứ Phụ lục 01 – Bảng tổng hợp chào giá cạnh tranh và đánh giá năng lực của [03] đơn vị cung cấp do Ban Quản lý thu thập [(tên các đơn vị, ngày báo giá)];",
        "Căn cứ [biên bản kiểm tra hiện trạng / báo cáo sự cố / kiến nghị của cư dân – nếu có] và tình hình vận hành thực tế tại Tòa nhà {project}.",
      ) : lines(
        "Căn cứ Hợp đồng dịch vụ quản lý vận hành số [số HĐ] ngày [dd/mm/yyyy] ký giữa [Ban Quản trị / Chủ đầu tư] và Công ty TNHH Demo Property, cùng Phụ lục số […] – [Ngân sách vận hành / Kế hoạch chi phí ngân sách bảo trì & vận hành năm … / Thỏa thuận gói đầu tư tài trợ];",
        "Căn cứ Ngân sách vận hành năm [năm] đã được phê duyệt: hạng mục [tên hạng mục – mã … – giá trị … VNĐ/tháng (chưa VAT)];",
        "Căn cứ [biên bản kiểm tra hiện trạng / báo cáo sự cố / kiến nghị của cư dân – nếu có] và tình hình vận hành thực tế tại Tòa nhà {project}.",
      ),
    }] },
    { id: "why", no: "II", vi: "HIỆN TRẠNG VÀ SỰ CẦN THIẾT", en: "BACKGROUND & JUSTIFICATION", blocks: full ? [
      { t: "para", key: "p.now", vi: "2.1. Mô tả hiện trạng", en: "Current situation", hint: "Xóa các dòng không áp dụng với loại khoản chi đã chọn; số liệu định lượng (tỷ lệ khảo sát, số sự cố, chênh lệch giá) là bắt buộc khi đề xuất thay thế đơn vị hiện hữu.", init: lines(
        "Đối với dịch vụ: [đơn vị cung cấp hiện hữu – số hợp đồng – thời hạn – đơn giá và giá trị/tháng – định biên nhân sự, ca trực – kết quả đánh giá chất lượng (KPI, khảo sát cư dân: … % không hài lòng (…/… lượt), số sự cố, biên bản vi phạm, tồn đọng ghi nhận thực tế) – sự kiện dẫn đến đề xuất]",
        "Đối với chi phí thường xuyên: [hạng mục, định mức tiêu hao, mức chi các kỳ trước, tồn kho hiện tại]",
        "Đối với hạng mục kỹ thuật: [hệ thống / thiết bị, vị trí, tình trạng, sự cố hoặc yêu cầu pháp lý dẫn đến đề xuất]",
      ) },
      { t: "para", key: "p.reason", vi: "2.2. Lý do và sự cần thiết", en: "Reason & necessity", init: lines(
        "[Duy trì liên tục dịch vụ thiết yếu theo cam kết tại hợp đồng QLVH; hợp đồng hiện hữu hết hạn / chấm dứt ngày … ; chất lượng không đạt yêu cầu]",
        "[Cần chào giá cạnh tranh để lựa chọn đơn vị đáp ứng đủ định biên / phạm vi với chi phí tối ưu, nằm trong ngân sách đã duyệt; tiết giảm … VNĐ/tháng (≈ … VNĐ/năm) so với mức đơn vị hiện hữu đề nghị]",
        "[Đảm bảo an toàn cho người sử dụng, thiết bị và hệ thống kỹ thuật]",
        "[Tuân thủ quy định pháp luật / yêu cầu kiểm định định kỳ / hồ sơ quản lý vận hành]",
        "[Duy trì chất lượng dịch vụ, tiện ích và giá trị tài sản cho cư dân]",
      ) },
      { t: "para", key: "p.impact", vi: "2.3. Hệ quả nếu không thực hiện", en: "Consequences if not implemented", init: "[Gián đoạn dịch vụ từ ngày …; rủi ro về an toàn, pháp lý; phản ánh của cư dân gia tăng, ảnh hưởng uy tín Công ty và tỷ lệ thu phí; chi phí phát sinh lớn hơn nếu trì hoãn]" },
    ] : [
      { t: "para", key: "p.now", vi: "Hiện trạng – lý do – hệ quả nếu không thực hiện", en: "Situation – reason – consequence", hint: "Tối đa 05 dòng.", init: lines(
        "Hiện trạng: [hệ thống / hạng mục, vị trí, tình trạng; hợp đồng hiện hữu nếu có]",
        "Lý do cần thực hiện ngay: [sự cố, hết hạn hợp đồng, yêu cầu pháp lý, chất lượng …]",
        "Hệ quả nếu không thực hiện: [gián đoạn dịch vụ, rủi ro an toàn / pháp lý, phản ánh cư dân]",
      ) },
    ] },
    { id: "plan", no: "III", vi: "NỘI DUNG ĐỀ XUẤT", en: "PROPOSAL DETAILS", blocks: [
      { t: "para", key: "p.scope", vi: "3.1. Phạm vi công việc / yêu cầu dịch vụ", en: "Scope of work / service requirements", init: full ? lines(
        "Đối với dịch vụ: [phạm vi, định biên: … vị trí 24/24 (ca 1: …–…; ca 2: …–…) / … nhân sự + … giám sát; tần suất; tiêu chuẩn chất lượng – KPI; trang thiết bị, vật tư, đồng phục, công cụ hỗ trợ, bảo hiểm do đơn vị cung cấp; thời hạn hợp đồng; điều kiện thanh toán]",
        "Đối với chi phí thường xuyên / hạng mục kỹ thuật: [hạng mục, khối lượng, quy cách, tiêu chuẩn áp dụng, sản phẩm bàn giao]",
      ) : "[1–3 dòng: hạng mục, khối lượng, quy cách – hoặc \"Theo báo giá số … ngày … đính kèm\"]" },
      { t: "heading", vi: "3.2. Bảng so sánh báo giá", en: "Quotation comparison" },
      { t: "para", key: "p.quoteIntro", plain: true, init: `Ban Quản lý đã thu thập và tổng hợp báo giá của [${full ? "03" : "02"}] đơn vị cung cấp, quy đổi về cùng phạm vi / định biên [… vị trí 24/24 / … nhân sự]${full ? " (chi tiết đơn giá, định biên, điều kiện thanh toán – dịch vụ và đánh giá năng lực tại Phụ lục 01 đính kèm)" : ""}:` },
      { t: "quotes", rows: full ? 3 : 2, hint: full ? "Đơn vị tính: VNĐ. So sánh trên cùng phạm vi, định biên, ca trực và thời hạn. Tối thiểu 03 báo giá; không đủ 03 báo giá phải giải trình tại mục 3.3." : "Đơn vị tính: VNĐ, chưa VAT. Tối thiểu 02 báo giá cùng phạm vi; 03 nếu chọn đơn vị mới. Chỉ có 01 báo giá: ghi lý do ở mục 3.3." },
      { t: "para", key: "p.pick", vi: "3.3. Đề xuất lựa chọn nhà cung cấp và lý do", en: "Recommended supplier & rationale", init: full ? lines(
        "Ban Quản lý kiến nghị lựa chọn [Tên đơn vị] cung cấp [dịch vụ / hạng mục] với phạm vi [định biên … vị trí 24/24 / … nhân sự], tổng chi phí [… VNĐ/tháng (chưa VAT)], tương đương [… VNĐ/vị trí/tháng hoặc … VNĐ/giờ]; đơn giá đã bao gồm [ngày lễ, Tết, đồng phục, công cụ hỗ trợ, bảo hiểm], không phát sinh phụ phí.",
        "Lý do / _Rationale_:",
        "[Giá: thấp nhất trong … báo giá, thấp hơn ngân sách được duyệt … VNĐ/tháng; chênh lệch … % so với các báo giá còn lại]",
        "[Phạm vi – kỹ thuật: đáp ứng đầy đủ định biên / danh mục, tiêu chuẩn, vật tư chính hãng, bảo hành …]",
        "[Năng lực – kinh nghiệm: giấy phép / chứng chỉ, dự án tương tự đang thực hiện, đánh giá từ các dự án khác của Demo Property – đính kèm hồ sơ năng lực]",
        "[Đối với dịch vụ: chất lượng nhân sự, đào tạo, trang thiết bị, cam kết KPI – chế tài vi phạm – thay thế nhân sự trong 24 giờ, phương án chuyển giao từ đơn vị hiện hữu]",
        "[Điều kiện thanh toán và tiến độ cam kết]",
        "Hạn chế cần quản lý: [đơn vị mới chưa quen địa bàn / chưa có dự án tại khu vực để điều chuyển nhân sự khẩn cấp …] – biện pháp kiểm soát nêu tại Mục V.",
      ) : lines(
        "Ban Quản lý kiến nghị lựa chọn [Tên đơn vị] cung cấp [dịch vụ / hạng mục], tổng chi phí [… VNĐ (chưa VAT)].",
        "Lý do / _Rationale_: [1–3 dòng: giá so với các báo giá và EB; đáp ứng phạm vi; năng lực / kinh nghiệm]",
      ) },
    ] },
    { id: "budget", no: "IV", vi: "NGÂN SÁCH VÀ NGUỒN KINH PHÍ", en: "BUDGET & FUNDING SOURCE", blocks: [
      { t: "field", vi: "4.1. Nguồn kinh phí đề xuất", en: "Proposed funding source", field: { key: "b.source", kind: "checks", init: ["ops"], opts: [
        opt("ops", "Quỹ vận hành của dự án – ngân sách hạng mục theo Phụ lục / Hợp đồng ký với BQT / CĐT", "Operating fund – budget line"),
        opt("lump", "Chi phí thuộc phạm vi khoán dịch vụ của Demo Property (kể cả hạng mục dự phòng trong gói khoán)", "Within Demo Property’ lump-sum service scope"),
        opt("reimb", "Chi phí thuộc phạm vi thu – chi hộ theo hợp đồng", "Reimbursable expense under the contract"),
      ] } },
      { t: "field", vi: "4.2. Tình trạng ngân sách của hạng mục", en: "Budget status of this item", hint: "EB đủ: Phó Giám đốc Khối QLBĐS phê duyệt. Kèm tăng EB: Phó GĐ duyệt trong hạn mức Mục 5.3 Memo Tăng ngân sách; ngoài hạn mức: Phó GĐ thông qua, Giám đốc Công ty phê duyệt. Kế toán dự án xác nhận EB song song bước Trưởng phòng QLVH.", field: { key: "b.status", kind: "radio", init: "ok", opts: [
        opt("ok", "EB trên FAST của mã hạng mục còn đủ (e ≥ 0)", "FAST EB sufficient"),
        opt("short", "EB không đủ hoặc chưa có mã → điền mục 4.4 (gộp phần tăng EB vào tờ trình này)", "EB insufficient or no code → Section 4.4"),
      ] } },
      { t: "heading", vi: "4.3. Bảng theo dõi ngân sách", en: "Budget tracking" },
      { t: "budget", short: !full, hint: "Ghi thống nhất giá trị chưa VAT. (a) là EB hiệu lực trên FAST tại ngày lập; đính kèm ảnh chụp hoặc báo cáo EB của mã hạng mục." },
      { t: "heading", vi: "4.4. Phần đề xuất tăng EB", en: "EB increase request", when: { key: "b.status", is: ["short"] } },
      { t: "field", when: { key: "b.status", is: ["short"] }, field: { key: "x.type", kind: "radio", label: "Loại đề xuất / Type", opts: [
        opt("1", "Loại 1 – phân bổ lại giữa các mã EB"), opt("2", "Loại 2 – tăng tổng EB, trong BOQ HĐ hoặc có nguồn bù"), opt("3", "Loại 3 – vượt BOQ HĐ / hạng mục mới không có nguồn bù"),
      ] }, hint: full ? "Hồ sơ đầy đủ: trả lời đủ 7 câu; đính kèm bản in sheet \"2. Tong hop\" Bảng tính PL2." : "Hồ sơ rút gọn (Loại 1; Loại 2, 3 tăng ≤ 20 triệu đồng và ≤ 10% EB năm của mã): trả lời câu 1, 2, 3, 6. Vượt các mức này phải dùng mẫu đầy đủ." },
      { t: "para", key: "x.q1", when: { key: "b.status", is: ["short"] }, vi: "Câu 1 – Xin bao nhiêu, cho mã nào?", en: "How much, for which code?", init: "[số tăng theo từng mã EB FAST; so với EB và BOQ HĐ (số tiền và %)]" },
      { t: "para", key: "x.q2", when: { key: "b.status", is: ["short"] }, vi: "Câu 2 – Ai chịu cuối cùng?", en: "Who ultimately bears it?", init: "[Demo Property chịu / thu hộ – chi hộ / quỹ BQT; điều khoản hợp đồng làm căn cứ, khả năng thu hồi]" },
      { t: "para", key: "x.q3", when: { key: "b.status", is: ["short"] }, vi: "Câu 3 – Vì sao vượt?", en: "Why the overrun?", init: "[nguyên nhân có số liệu: giá, lượng, hạng mục mới, thay đổi phạm vi / yêu cầu, sự cố, sai sót lập ngân sách, lệch kỳ – kèm bằng chứng]" },
      ...(full ? [
        { t: "para", key: "x.q4", when: { key: "b.status", is: ["short"] }, vi: "Câu 4 – Số dự kiến đến cuối kỳ dựa vào đâu?", en: "What is the forecast based on?", init: "[phương pháp, giả định, xu hướng gần nhất, mùa vụ]" },
        { t: "para", key: "x.q5", when: { key: "b.status", is: ["short"] }, vi: "Câu 5 – Có cách nào không tăng hoặc tăng ít hơn?", en: "Can we avoid or reduce it?", init: "[tối thiểu 01 phương án thay thế và hậu quả nếu không duyệt; hoặc \"chi phí bắt buộc, không có phương án thay thế\" kèm lý do]" },
      ] as Block[] : []),
      { t: "para", key: "x.q6", when: { key: "b.status", is: ["short"] }, vi: "Câu 6 – Cần quyết định trước ngày nào?", en: "Decision needed by when?", init: "[ngày cần có EB và lý do: hạn hóa đơn, ngày sự kiện, yêu cầu cơ quan chức năng]" },
      ...(full ? [
        { t: "para", key: "x.q7", when: { key: "b.status", is: ["short"] }, vi: "Câu 7 – Sau khi duyệt kiểm soát thế nào?", en: "How will it be controlled?", init: "[biện pháp, người phụ trách, thời hạn; giải ngân theo đợt nếu có phần dự phóng]" },
      ] as Block[] : []),
    ] },
  ];
  if (full) sections.push(
    { id: "risk", no: "V", vi: "ĐÁNH GIÁ RỦI RO VÀ TÁC ĐỘNG", en: "RISK & IMPACT ASSESSMENT", opt: "Bắt buộc khi thay đơn vị, gián đoạn dịch vụ cư dân, liên quan an toàn hoặc hợp đồng > 12 tháng; trường hợp khác ghi 01 dòng.", blocks: [{ t: "para", key: "p.risk", init: lines(
      "Tác động đến cư dân và biện pháp giảm thiểu: [thời gian gián đoạn dịch vụ, khu vực ảnh hưởng, khung giờ thực hiện, thông báo trước cho cư dân tối thiểu 48 giờ qua bảng tin / ứng dụng cư dân / Zalo]",
      "Rủi ro chuyển tiếp đơn vị cung cấp (nếu thay thế): [kế hoạch bàn giao chi tiết: vị trí trực, sổ sách, chìa khóa, thẻ xe, thiết bị, hệ thống camera; đơn vị mới tiếp nhận ngay ngày …, không để trống ca; kiểm kê tài sản khi bàn giao; thanh lý hợp đồng cũ theo đúng thời hạn thông báo]",
      "Rủi ro nhân sự và nghiệp vụ: [cam kết trong hợp đồng về nhân sự thay thế trong 24 giờ, lý lịch rõ ràng, đã qua huấn luyện nghiệp vụ và PCCC, mức phạt vi phạm SLA, trách nhiệm bồi thường mất mát; BQL kiểm tra ca trực hàng ngày]",
      "Cam kết chất lượng: [nghiệm thu dịch vụ hàng tháng theo checklist; diễn tập PCCC định kỳ; đánh giá lại mức độ hài lòng cư dân sau 03 tháng triển khai]",
      "Rủi ro pháp lý – tài chính: [thẩm quyền phê duyệt, hạn mức chi, hình thức ký kết hợp đồng, hóa đơn chứng từ, nghĩa vụ thuế]",
    ) }] },
    { id: "timeline", no: "VI", vi: "TIẾN ĐỘ THỰC HIỆN DỰ KIẾN", en: "PROPOSED IMPLEMENTATION SCHEDULE", opt: "Bắt buộc khi thực hiện > 30 ngày hoặc có chuyển tiếp đơn vị; trường hợp khác bỏ mục này và ghi thời điểm thực hiện tại mục Kiến nghị.", blocks: [{ t: "table", key: "sched", cols: SCHEDULE_COLS, add: true, hint: TIMING_HINT, init: [
      ["Lập tờ trình; tổng hợp hồ sơ năng lực, bảng so sánh báo giá", "[dd/mm/yyyy]", "BQL"],
      ["Trình Ban Giám đốc Công ty xem xét, phê duyệt", "[dd/mm – dd/mm/yyyy]", "Phòng QLVH, BGĐ"],
      ["Thương thảo hợp đồng, chốt điều khoản nghiệm thu – SLA, trình ký; thanh lý hợp đồng cũ (nếu thay thế); thông báo cư dân", "[dd/mm – dd/mm/yyyy]", "BQL + Văn phòng Công ty"],
      ["Bàn giao, triển khai dịch vụ mới / thực hiện công việc", "[dd/mm/yyyy]", "Đơn vị cung cấp, BQL giám sát"],
      ["Nghiệm thu; đánh giá chất lượng sau thời gian thử việc (đối với dịch vụ); thanh quyết toán", "[dd/mm/yyyy]", "BQL, Đơn vị cung cấp"],
    ] }] },
  );
  sections.push(
    { id: "ask", no: full ? "VII" : "V", vi: "KIẾN NGHỊ", en: "RECOMMENDATION", blocks: [
      { t: "text", vi: "Kính đề nghị Ban Giám đốc Công ty xem xét và phê duyệt:" },
      { t: "para", key: "p.ask", init: full ? lines(
        `${k}.1. Lựa chọn [Tên đơn vị] cung cấp [dịch vụ / hạng mục] cho dự án {project} với [định biên … / phạm vi …], giá trị [… VNĐ/tháng hoặc … VNĐ] ([chưa/đã] bao gồm VAT[, đã bao gồm ngày lễ, Tết]), thời hạn [… tháng, từ dd/mm/yyyy], từ Quỹ vận hành của dự án[, thay cho đơn vị hiện hữu là …];`,
        `${k}.2. [Không chấp thuận đề nghị điều chỉnh đơn giá lên … đ theo Công văn số … ngày … của đơn vị hiện hữu; thực hiện chấm dứt Hợp đồng số … theo đúng điều khoản và thời hạn thông báo đã thỏa thuận] / [Phương án cân đối phần vượt ngân sách … VNĐ/tháng từ nguồn … như phân tích tại Mục IV];`,
        `${k}.3. Giao Ban Quản lý Tòa nhà, với sự hỗ trợ của Văn phòng Công ty, thực hiện thủ tục chấm dứt, thanh lý hợp đồng với đơn vị hiện hữu (nếu có); đàm phán, hoàn thiện hồ sơ và trình cấp có thẩm quyền ký kết hợp đồng mới theo phân quyền; tổ chức giám sát chuyển giao, nghiệm thu dịch vụ và thanh quyết toán từ Quỹ vận hành theo đúng quy định.`,
      ) : lines(
        `${k}.1. Lựa chọn [Tên đơn vị] cung cấp [dịch vụ / hạng mục] cho dự án {project} với [định biên … / phạm vi …], giá trị [… VNĐ/tháng hoặc … VNĐ] ([chưa/đã] bao gồm VAT), thời hạn [… tháng, từ dd/mm/yyyy], từ Quỹ vận hành của dự án;`,
        `${k}.2. Thời điểm thực hiện / Timing: [dd/mm/yyyy]; thời hạn hợp đồng / bảo hành: […]`,
      ) },
    ] },
    { id: "files", no: full ? "VIII" : "VI", vi: "HỒ SƠ ĐÍNH KÈM", en: "ATTACHMENTS", blocks: [{ t: "field", field: { key: "a.files", kind: "checks", other: "Khác (ghi rõ) / _Other (specify)_", opts: full ? [
      opt("pl01", "Phụ lục 01 – Bảng tổng hợp, đánh giá năng lực và chào giá cạnh tranh (kèm định biên nhân sự)", "Appendix 01 – Evaluation & competitive quotation summary"),
      opt("quotes", "Báo giá của các đơn vị cung cấp (ghi tên, ngày báo giá)", "Quotations (name, date)"),
      opt("profile", "Hồ sơ năng lực, kinh nghiệm của đơn vị được đề xuất", "Capability profile of recommended provider"),
      opt("eb", "Ảnh chụp / báo cáo EB trên FAST của mã hạng mục; sheet \"2. Tong hop\" Bảng tính PL2 (nếu kèm tăng EB)", "FAST EB screenshot; PL2 summary sheet"),
      opt("letter", "Công văn / thông báo của đơn vị hiện hữu và hợp đồng dịch vụ hiện hữu", "Incumbent’s letter & existing service contract"),
      opt("survey", "Kết quả khảo sát mức độ hài lòng cư dân, biên bản đánh giá chất lượng, hình ảnh hiện trạng", "Resident survey, performance evaluation, site photos"),
      opt("sow", "Phạm vi công việc – yêu cầu dịch vụ (SOW) đã gửi các đơn vị báo giá", "Scope of work issued to bidders"),
      opt("draft", "Dự thảo hợp đồng (nếu đã có)", "Draft contract (if available)"),
    ] : [
      opt("quotes", "Báo giá của các đơn vị cung cấp (ghi tên, ngày báo giá)", "Quotations (name, date)"),
      opt("profile", "Hồ sơ năng lực của đơn vị được đề xuất (chỉ khi hợp tác lần đầu với Demo Property)", "Capability profile (first-time providers only)"),
      opt("eb", "Ảnh chụp / báo cáo EB trên FAST của mã hạng mục (và sheet \"2. Tong hop\" PL2 nếu kèm tăng EB)", "FAST EB screenshot"),
      opt("letter", "Công văn / thông báo của đơn vị hiện hữu và hợp đồng dịch vụ hiện hữu", "Incumbent’s letter & existing service contract"),
      opt("draft", "Dự thảo hợp đồng (nếu đã có)", "Draft contract (if available)"),
    ] } }] },
    { ...SIGN, no: full ? "IX" : "VII" },
  );
  if (full) sections.push({ id: "pl01", no: "PL01", vi: "PHỤ LỤC 01 – BẢNG TỔNG HỢP, ĐÁNH GIÁ NĂNG LỰC VÀ CHÀO GIÁ CẠNH TRANH", en: "APPENDIX 01 – EVALUATION & COMPETITIVE QUOTATION SUMMARY", opt: "Bắt buộc với dịch vụ nhân sự (quy đổi định biên) hoặc so sánh nhiều tiêu chí kỹ thuật; trường hợp khác bỏ Phụ lục 01.", blocks: [
    { t: "table", key: "pl.a", vi: "A. Bảng chào giá quy đổi về cùng định biên / phạm vi", en: "Normalised quotation table", add: true, cols: [
      { vi: "Đơn vị cung cấp", en: "Provider" }, { vi: "Số vị trí / nhân sự", en: "Posts / staff" }, { vi: "Ca ngày (người)", en: "Day shift" }, { vi: "Ca đêm (người)", en: "Night shift" },
      { vi: "Đơn giá / giờ", en: "Rate/hour", kind: "money" }, { vi: "Đơn giá / vị trí / tháng", en: "Rate/post/month", kind: "money" }, { vi: "Cơ sở báo giá", en: "Quoted basis" },
      { vi: "Tổng / tháng, chưa VAT", en: "Total/month excl. VAT", kind: "money" }, { vi: "So với ngân sách", en: "vs. budget" },
    ], init: [["[Đơn vị 1]", "", "", "", "", "", "", "", ""], ["[Đơn vị 2 – hiện hữu]", "", "", "", "", "", "", "", ""], ["[Đơn vị 3]", "", "", "", "", "", "", "", ""]],
      note: "Tất cả đơn vị được so sánh trên cùng định biên; 1 vị trí 24/24 = 720 giờ/tháng. Ghi rõ cách quy đổi cho từng đơn vị." },
    { t: "table", key: "pl.b", vi: "B. Đánh giá chi tiết", en: "Detailed assessment", cols: [{ vi: "Tiêu chí", en: "Criteria" }, { vi: "Đơn vị 1" }, { vi: "Đơn vị 2 – hiện hữu" }, { vi: "Đơn vị 3" }], labels: [
      "1. Phạm vi, định biên theo báo giá; các khoản đã bao gồm (ngày lễ, Tết, đồng phục, công cụ hỗ trợ, bảo hiểm, đội cơ động …)",
      "2. Điều kiện thanh toán; thời hạn hợp đồng; phụ phí",
      "3. Năng lực, kinh nghiệm, dự án tham chiếu, trụ sở / địa bàn hoạt động, chứng chỉ",
      "4. Nhân sự, đào tạo (nghiệp vụ, PCCC, sơ cấp cứu), trang thiết bị – vật tư",
      "5. Cam kết chất lượng (KPI, chế tài, thay thế nhân sự); phương án chuyển giao",
      "6. Ưu điểm", "7. Hạn chế / rủi ro", "KẾT LUẬN – BQL đề xuất lựa chọn / Conclusion",
    ] },
  ] });
  return {
    code: full ? "01A-D" : "01A-R", family: "01A", full, name: `Mẫu 01A-${full ? "Đ" : "R"} · Chi phí Quỹ vận hành (${full ? "đầy đủ" : "rút gọn"})`,
    type: { vi: "TỜ TRÌNH ĐỀ XUẤT PHÊ DUYỆT CHI PHÍ – QUỸ VẬN HÀNH", en: "REQUEST FOR APPROVAL OF EXPENDITURE – OPERATING FUND" },
    refInit: "[MÃ DỰ ÁN]-BMB-TT.QVH [số TT]-{month}",
    header: [
      PROJECT,
      { vi: "Kính gửi", en: "To", items: [{ kind: "static", vi: "Ban Giám đốc Công ty TNHH Demo Property", en: "Board of Directors – Demo Property Co., Ltd.", bold: true }] },
      SUBMITTER, DATE,
      { vi: "Về việc", en: "Subject", items: [{ key: "h.subject", kind: "long", init: "Đề xuất phê duyệt [lựa chọn / thay thế / gia hạn đơn vị cung cấp dịch vụ … ; mua sắm … ; sửa chữa … – nêu rõ dự án, giai đoạn nếu chia giai đoạn]" }] },
      { vi: "Loại khoản chi", en: "Type of expenditure", items: [{ key: "h.kind", kind: "checks", other: "Khác (ghi rõ)", opts: [
        opt("provider", "Lựa chọn / gia hạn / thay thế đơn vị cung cấp dịch vụ (bảo vệ, vệ sinh – cây xanh, diệt côn trùng, thu gom rác, bảo trì thang máy, PCCC, lễ tân – kỹ thuật thuê ngoài …)"),
        opt("regular", "Chi phí vận hành thường xuyên (vật tư, công cụ dụng cụ, sửa chữa nhỏ, điện nước khu vực chung, văn phòng phẩm …)"),
        opt("tech", "Hạng mục kỹ thuật (sửa chữa, kiểm định, thay thế thiết bị thuộc phạm vi vận hành)"),
        opt("events", "Hoạt động cư dân, sự kiện, truyền thông"),
      ] }] },
      PRIORITY,
      { vi: "Nguồn kinh phí", en: "Funding source", items: [{ kind: "static", vi: "☒ Quỹ vận hành (kinh phí quản lý vận hành) của dự án – ngân sách hạng mục {v:h.budgetLine} / _Operating fund – budget line_" }, { key: "h.budgetLine", kind: "text", label: "Hạng mục ngân sách", init: "[mã hạng mục, Phụ lục ngân sách số … HĐ số …]", print: "hide" }] },
      AMOUNT,
    ],
    sections,
  };
}

// ---------- 01B: Quỹ bảo trì / hoàn trả / kết dư ----------
function form01B(full: boolean): FormDef {
  const k = full ? 7 : 5;
  const sections: Section[] = [
    { id: "basis", no: "I", vi: "CĂN CỨ", en: "BASIS OF SUBMISSION", blocks: [{ t: "para", key: "p.basis",
      hint: full ? "Xóa các căn cứ không áp dụng; giữ thứ tự: pháp luật → hợp đồng QLVH → quy chế / nghị quyết → ngân sách → hợp đồng hiện hữu → báo giá → hiện trạng." : "Tối đa 03 căn cứ trực tiếp: hợp đồng QLVH; nghị quyết / kế hoạch sử dụng quỹ; biên bản kiểm tra, sự cố nếu có. Không trích dẫn luật chung.",
      init: full ? lines(
        "Căn cứ Luật Nhà ở số 27/2023/QH15 và Quy chế quản lý, sử dụng nhà chung cư ban hành kèm theo Thông tư 05/2024/TT-BXD;",
        "Căn cứ Hợp đồng dịch vụ quản lý vận hành số [số HĐ] ngày [dd/mm/yyyy] ký giữa [Ban Quản trị / Chủ đầu tư] và Công ty TNHH Demo Property, cùng Phụ lục số […] – [Ngân sách vận hành / Kế hoạch chi phí ngân sách bảo trì & vận hành năm … / Thỏa thuận gói đầu tư tài trợ];",
        "Căn cứ Quy chế thu, chi tài chính của Ban Quản trị đã được Hội nghị nhà chung cư thông qua ngày [dd/mm/yyyy] (hạn mức chi thuộc thẩm quyền quyết định của Ban Quản trị);",
        "Căn cứ Nghị quyết Hội nghị nhà chung cư / Nghị quyết Ban Quản trị ngày [dd/mm/yyyy] thông qua kế hoạch sử dụng [Quỹ bảo trì / Quỹ kết dư] năm [năm] [(số Nghị quyết, mục/mã hạng mục)] – hoặc Đề nghị của Ban Quản trị / Chủ đầu tư về chủ trương […];",
        "Căn cứ Hợp đồng số [số HĐ] ngày [dd/mm/yyyy] với [nhà thầu hiện hữu], thời hạn [… – …], giá trị [… VNĐ (chưa VAT)] [trường hợp gia hạn / ký mới];",
        "Căn cứ [quy định pháp luật chuyên ngành / quy chuẩn kỹ thuật / yêu cầu kiểm định, bảo trì định kỳ / khuyến cáo của nhà sản xuất – nếu có];",
        "Căn cứ Phụ lục 01 – Bảng tổng hợp chào giá cạnh tranh và đánh giá năng lực của [03] nhà thầu do Ban Quản lý thu thập [(tên các đơn vị, ngày báo giá)];",
        "Căn cứ [biên bản kiểm tra hiện trạng / báo cáo sự cố / kiến nghị của cư dân – nếu có] và tình hình vận hành thực tế tại Tòa nhà {project}.",
      ) : lines(
        "Căn cứ Hợp đồng dịch vụ quản lý vận hành số [số HĐ] ngày [dd/mm/yyyy] ký giữa [Ban Quản trị / Chủ đầu tư] và Công ty TNHH Demo Property, cùng Phụ lục số […] – [Ngân sách vận hành / Kế hoạch chi phí ngân sách bảo trì & vận hành năm … / Thỏa thuận gói đầu tư tài trợ];",
        "Căn cứ Nghị quyết Hội nghị nhà chung cư / Nghị quyết Ban Quản trị ngày [dd/mm/yyyy] thông qua kế hoạch sử dụng [Quỹ bảo trì / Quỹ kết dư] năm [năm] [(số Nghị quyết, mục/mã hạng mục)] – hoặc Đề nghị của Ban Quản trị / Chủ đầu tư về chủ trương […];",
        "Căn cứ [biên bản kiểm tra hiện trạng / báo cáo sự cố / kiến nghị của cư dân – nếu có] và tình hình vận hành thực tế tại Tòa nhà {project}.",
      ) }] },
    { id: "why", no: "II", vi: "HIỆN TRẠNG VÀ SỰ CẦN THIẾT", en: "BACKGROUND & JUSTIFICATION", blocks: full ? [
      { t: "para", key: "p.now", vi: "2.1. Mô tả hiện trạng", en: "Current situation", init: lines(
        "[Mô tả hệ thống / khu vực / thiết bị liên quan: vị trí, số lượng, tuổi thọ, tình trạng kỹ thuật hiện tại, thời hạn kiểm định – bảo trì (nếu có)]",
        "[Trường hợp gia hạn / ký mới: hợp đồng hiện hữu số … hết hạn ngày …; đơn vị hiện hữu là đơn vị chính hãng / đã bảo trì từ năm … nên nắm rõ lịch sử thiết bị; báo giá mới số … ngày …]",
        "[Sự kiện, sự cố, kết quả kiểm tra, đề nghị của Ban Quản trị / Chủ đầu tư hoặc yêu cầu pháp lý dẫn đến đề xuất này]",
      ) },
      { t: "para", key: "p.reason", vi: "2.2. Lý do và sự cần thiết", en: "Reason & necessity", init: lines(
        "[Duy trì bảo trì định kỳ, hỗ trợ sự cố 24/7; tiếp tục với đơn vị chính hãng tránh rủi ro và thời gian chuyển giao – nếu gia hạn]",
        "[Đảm bảo an toàn cho người sử dụng, thiết bị và hệ thống kỹ thuật]",
        "[Tuân thủ quy định pháp luật / yêu cầu kiểm định định kỳ / hồ sơ quản lý vận hành]",
        "[Duy trì chất lượng dịch vụ, tiện ích và giá trị tài sản cho cư dân]",
      ) },
      { t: "para", key: "p.impact", vi: "2.3. Hệ quả nếu không thực hiện", en: "Consequences if not implemented", init: "[Gián đoạn dịch vụ từ ngày …; rủi ro về an toàn, pháp lý; phản ánh của cư dân gia tăng, ảnh hưởng uy tín Công ty và tỷ lệ thu phí; chi phí phát sinh lớn hơn nếu trì hoãn]" },
    ] : [
      { t: "para", key: "p.now", vi: "Hiện trạng – lý do – hệ quả nếu không thực hiện", en: "Situation – reason – consequence", hint: "Tối đa 05 dòng.", init: lines(
        "Hiện trạng: [hệ thống / khu vực / thiết bị, tình trạng kỹ thuật; hợp đồng hiện hữu nếu gia hạn]",
        "Lý do cần thực hiện ngay: [sự cố, kết quả kiểm định, hết hạn hợp đồng, đề nghị của BQT / CĐT]",
        "Hệ quả nếu không thực hiện: [rủi ro an toàn, pháp lý, gián đoạn dịch vụ]",
      ) },
    ] },
    { id: "plan", no: "III", vi: "NỘI DUNG ĐỀ XUẤT", en: "PROPOSAL DETAILS", blocks: [
      { t: "para", key: "p.scope", vi: "3.1. Phạm vi công việc", en: "Scope of work", init: full ? lines(
        "[Hạng mục công việc 1 – khối lượng, vị trí, tiêu chuẩn kỹ thuật áp dụng]",
        "[Hạng mục công việc 2]",
        "[Đối với hợp đồng bảo trì định kỳ: tần suất … lần/tháng/thiết bị; hỗ trợ sự cố 24/7, có mặt trong … phút; vật tư thay thế báo giá và phê duyệt riêng]",
        "[Sản phẩm bàn giao: biên bản nghiệm thu, giấy chứng nhận, hồ sơ kỹ thuật, bảo hành …]",
      ) : "[1–3 dòng: hạng mục, khối lượng, vị trí, tiêu chuẩn – hoặc \"Theo báo giá số … ngày … đính kèm\"]" },
      { t: "heading", vi: "3.2. Bảng so sánh báo giá", en: "Quotation comparison" },
      { t: "para", key: "p.quoteIntro", plain: true, init: `Ban Quản lý đã thu thập và tổng hợp báo giá của [03] nhà thầu cho cùng phạm vi công việc${full ? " (chi tiết tại Phụ lục 01 đính kèm)" : ""}:` },
      { t: "grid3", hint: "Đơn vị tính: VNĐ. Tối thiểu 03 báo giá cho cùng phạm vi; không đủ 03 báo giá (độc quyền, chính hãng, gia hạn với đơn vị hiện hữu, sửa chữa khẩn cấp …) phải giải trình tại mục 3.3. Trình chủ trương chưa chọn nhà thầu: ghi dự toán." },
      { t: "para", key: "p.pick", vi: "3.3. Đề xuất lựa chọn nhà cung cấp và lý do", en: "Recommended supplier & rationale", init: full ? lines(
        "Ban Quản lý kiến nghị lựa chọn [Tên đơn vị] thực hiện [dịch vụ / hạng mục], giá trị [… VNĐ (chưa VAT)] theo báo giá số [...] ngày [dd/mm/yyyy].",
        "Lý do / _Rationale_:",
        "[Giá: thấp nhất trong … báo giá, thấp hơn ngân sách được duyệt … VNĐ; chênh lệch … % so với các báo giá còn lại]",
        "[Phạm vi – kỹ thuật: đáp ứng đầy đủ danh mục, tiêu chuẩn, vật tư chính hãng, bảo hành …]",
        "[Năng lực – kinh nghiệm: giấy phép / chứng chỉ, dự án tương tự đang thực hiện, đánh giá từ các dự án khác của Demo Property – đính kèm hồ sơ năng lực]",
        "[Điều kiện thanh toán và tiến độ cam kết]",
        "Hạn chế cần quản lý: […] – biện pháp kiểm soát nêu tại Mục V.",
      ) : lines(
        "Ban Quản lý kiến nghị lựa chọn [Tên đơn vị] thực hiện [dịch vụ / hạng mục], giá trị [… VNĐ (chưa VAT)] theo báo giá số [...] ngày [dd/mm/yyyy].",
        "Lý do / _Rationale_: [1–3 dòng: giá so với các báo giá và kế hoạch quỹ; đáp ứng phạm vi – kỹ thuật; năng lực]",
      ) },
      { t: "heading", vi: "3.4. So sánh hợp đồng hiện hữu và hợp đồng đề xuất (trường hợp gia hạn / ký mới)", en: "Comparison of existing and proposed contract (renewals)", when: { key: "c.on", is: ["yes"] } },
      { t: "field", noPrint: true, vi: "3.4. So sánh hợp đồng hiện hữu và hợp đồng đề xuất", en: "Comparison of existing and proposed contract", field: { key: "c.on", kind: "radio", label: "Có phải gia hạn / ký mới với đơn vị hiện hữu?", opts: [opt("yes", "Có – lập bảng so sánh"), opt("no", "Không – bỏ mục 3.4")], init: "no" } },
      { t: "table", key: "cmp", when: { key: "c.on", is: ["yes"] }, cols: [{ vi: "Nội dung", en: "Item" }, { vi: "Hợp đồng hiện hữu", en: "Existing contract" }, { vi: "Hợp đồng đề xuất", en: "Proposed contract" }, { vi: "Đánh giá", en: "Assessment" }],
        labels: ["Thời hạn / Term", "Hình thức ký kết / Contract form", "Giá trị trước VAT / Value excl. VAT", "Đơn giá / Unit price", "Phạm vi chính / Main scope", "Ứng cứu sự cố / Emergency response"] },
    ] },
    { id: "budget", no: "IV", vi: "NGÂN SÁCH VÀ NGUỒN KINH PHÍ", en: "BUDGET & FUNDING SOURCE", blocks: [
      { t: "field", vi: "4.1. Nguồn kinh phí đề xuất", en: "Proposed funding source", field: { key: "b.source", kind: "checks", other: "Nguồn khác (ghi rõ) / _Other (specify)_", opts: FUND_OPTS } },
      { t: "para", key: "b.sourceNote", plain: true, init: "[Nêu rõ hạng mục thuộc danh mục bảo trì phần sở hữu chung theo quy định / kế hoạch đã được Hội nghị nhà chung cư thông qua – dẫn chiếu số Tờ trình, Nghị quyết và mã hạng mục; đối với gói đầu tư – tài trợ: ghi rõ giai đoạn và hạn mức còn lại]",
        hint: "Không lập Đề xuất tăng ngân sách riêng: tờ trình này sau khi được Giám đốc phê duyệt và BQT / CĐT chấp thuận là căn cứ để Kế toán mở EB trên FAST." },
      { t: "field", vi: "4.2. Tình trạng ngân sách của hạng mục", en: "Budget status of this item", field: { key: "b.status", kind: "radio", init: "in", opts: [
        opt("in", "TRONG ngân sách đã duyệt (hạng mục có trong kế hoạch và còn đủ hạn mức, e ≥ 0)", "Within approved budget"),
        opt("out", "NGOÀI ngân sách (hạng mục chưa có trong kế hoạch) → điền mục 4.4", "Unbudgeted → Section 4.4"),
        opt("over", "VƯỢT ngân sách (giá trị trình vượt hạn mức còn lại, e < 0) → điền mục 4.4", "Over budget → Section 4.4"),
      ] } },
      { t: "heading", vi: "4.3. Bảng theo dõi ngân sách", en: "Budget tracking" },
      { t: "budget", hint: "Ghi thống nhất giá trị chưa VAT. Đính kèm bảng ngân sách đã ký duyệt, tô vàng các dòng mã hạng mục liên quan." },
      { t: "heading", vi: "4.4. Giải trình vượt / ngoài kế hoạch sử dụng quỹ", en: "Justification against the fund plan", when: { key: "b.status", is: ["out", "over"] } },
      { t: "para", key: "j.a", when: { key: "b.status", is: ["out", "over"] }, vi: "a) Nguyên nhân phát sinh", en: "Root cause", init: "[đơn vị hiện hữu đơn phương chấm dứt / không chấp thuận giảm giá; mặt bằng giá thị trường cao hơn định mức ngân sách …]" },
      { t: "para", key: "j.b", when: { key: "b.status", is: ["out", "over"] }, vi: "b) Lý do không thể trì hoãn sang kỳ ngân sách sau", en: "Why it cannot be deferred", init: "[dịch vụ thiết yếu hàng ngày; an toàn; thời hạn pháp lý …]" },
      { t: "para", key: "j.c", when: { key: "b.status", is: ["out", "over"] }, vi: "c) Phương án cân đối nguồn", en: "Offsetting measures", init: "[cắt giảm hạng mục khác; chuyển nguồn trong cùng nhóm chi phí; bù đắp từ nguồn thu vượt dự toán (xe vãng lai, khai thác sở hữu chung …); trình bổ sung ngân sách – lập bảng cân đối dưới đây]" },
      { t: "para", key: "j.d", when: { key: "b.status", is: ["out", "over"] }, vi: "d) Tác động nếu không được phê duyệt", en: "Impact if not approved", init: "[…]" },
      { t: "heading", vi: "Bảng cân đối thâm hụt và nguồn bù đắp", en: "Deficit & offset analysis", when: { key: "b.status", is: ["out", "over"] } },
      { t: "deficit", when: { key: "b.status", is: ["out", "over"] } },
    ] },
  ];
  if (full) sections.push(
    { id: "risk", no: "V", vi: "ĐÁNH GIÁ RỦI RO VÀ TÁC ĐỘNG", en: "RISK & IMPACT ASSESSMENT", opt: "Bắt buộc khi thay nhà thầu, gián đoạn dịch vụ cư dân, liên quan an toàn hoặc hợp đồng > 12 tháng; trường hợp khác ghi 01 dòng.", blocks: [{ t: "para", key: "p.risk", init: lines(
      "Tác động đến cư dân và biện pháp giảm thiểu: [thời gian gián đoạn dịch vụ, khu vực ảnh hưởng, khung giờ thực hiện, thông báo trước cho cư dân tối thiểu 48 giờ qua bảng tin / ứng dụng cư dân / Zalo]",
      "Yêu cầu an toàn lao động, PCCC, an toàn điện, vệ sinh môi trường: [biện pháp; đơn vị giám sát]",
      "Rủi ro kỹ thuật – chất lượng: [phát sinh khối lượng, tương thích thiết bị, bảo hành; rủi ro chuyển giao nếu thay đổi nhà cung cấp bảo trì]",
      "Rủi ro pháp lý – tài chính: [thẩm quyền phê duyệt, hạn mức chi, hình thức ký kết hợp đồng, hóa đơn chứng từ, nghĩa vụ thuế]",
    ) }] },
    { id: "timeline", no: "VI", vi: "TIẾN ĐỘ THỰC HIỆN DỰ KIẾN", en: "PROPOSED IMPLEMENTATION SCHEDULE", opt: "Bắt buộc khi thực hiện > 30 ngày hoặc thi công nhiều giai đoạn; trường hợp khác bỏ mục này và ghi thời điểm thực hiện tại mục Kiến nghị.", blocks: [{ t: "table", key: "sched", cols: SCHEDULE_COLS, add: true, hint: TIMING_HINT, init: [
      ["Trình Ban Giám đốc Công ty thông qua; trình Ban Quản trị / Chủ đầu tư phê duyệt phương án và dự toán", "[dd/mm – dd/mm/yyyy]", "BQL, Phòng QLVH"],
      ["Thống nhất phương án thực hiện với Ban Quản trị / Chủ đầu tư; chào giá cạnh tranh (nếu mới duyệt chủ trương); ký kết hợp đồng với nhà thầu; thông báo cư dân trước tối thiểu 48 giờ", "[dd/mm – dd/mm/yyyy]", "BQT/CĐT, BQL"],
      ["Thực hiện công việc", "[dd/mm – dd/mm/yyyy] ([…] ngày)", "Nhà thầu, BQL giám sát"],
      ["Nghiệm thu kỹ thuật cùng Ban Quản trị / Chủ đầu tư; cập nhật hồ sơ kỹ thuật; bàn giao đưa vào sử dụng; thanh quyết toán", "[dd/mm/yyyy]", "BQT/CĐT, BQL, Nhà thầu"],
    ] }] },
  );
  sections.push(
    { id: "ask", no: full ? "VII" : "V", vi: "KIẾN NGHỊ", en: "RECOMMENDATION", blocks: [
      { t: "text", vi: "Kính đề nghị Ban Quản trị / Chủ đầu tư và Ban Giám đốc Công ty xem xét và phê duyệt:" },
      { t: "para", key: "p.ask", init: lines(
        `${k}.1. Phê duyệt [chủ trương và dự toán / phương án] [tên công việc, giai đoạn] với tổng giá trị […………] VNĐ ([bằng chữ], [chưa/đã] bao gồm VAT […%]) từ nguồn [Quỹ bảo trì phần sở hữu chung / Quỹ hoàn trả / Quỹ kết dư / Gói đầu tư – tài trợ]; [phần hạn mức còn lại … VNĐ sẽ trình ở giai đoạn tiếp theo];`,
        `${k}.2. Phê duyệt lựa chọn nhà thầu [Tên nhà thầu] theo báo giá số […] ngày [dd/mm/yyyy] – hoặc: phê duyệt ký kết hợp đồng [02 / 03 bên] giữa [CĐT/BQT – Demo Property – Nhà thầu] thời hạn […];`,
        `${k}.3. [Ban Quản trị / Chủ đầu tư] ký kết hợp đồng với nhà thầu theo quy định về quản lý, sử dụng kinh phí [bảo trì / kết dư] – hoặc ủy quyền Demo Property ký kết và chi thanh toán hộ, quyết toán theo quy trình tại [Phụ lục …]; giao Ban Quản lý Tòa nhà tổ chức thực hiện, giám sát, nghiệm thu, cập nhật hồ sơ kỹ thuật.`,
      ) },
    ] },
    { id: "files", no: full ? "VIII" : "VI", vi: "HỒ SƠ ĐÍNH KÈM", en: "ATTACHMENTS", blocks: [{ t: "field", field: { key: "a.files", kind: "checks", other: "Khác (ghi rõ) / _Other (specify)_", opts: [
      ...(full ? [opt("pl01", "Phụ lục 01 – Bảng tổng hợp, đánh giá năng lực và chào giá cạnh tranh", "Appendix 01 – Evaluation & competitive quotation summary")] : []),
      opt("quotes", "Báo giá của các nhà thầu (ghi tên, ngày báo giá)", "Quotations (name, date)"),
      opt("profile", full ? "Hồ sơ năng lực, kinh nghiệm của đơn vị được đề xuất" : "Hồ sơ năng lực của đơn vị được đề xuất (chỉ khi hợp tác lần đầu với Demo Property)", "Capability profile of recommended provider"),
      opt("budget", "Bảng ngân sách đã ký duyệt (tô vàng dòng mã hạng mục liên quan)", "Approved budget sheet (relevant lines highlighted)"),
      opt("resolution", "Nghị quyết / Biên bản Hội nghị nhà chung cư, Nghị quyết hoặc Đề nghị của Ban Quản trị / Chủ đầu tư liên quan", "Relevant resolutions, minutes or requests"),
      opt("contract", "Hợp đồng hiện hữu và báo giá gia hạn (trường hợp gia hạn / ký mới)", "Existing contract & renewal quotation"),
      opt("photos", "Hình ảnh hiện trạng, biên bản kiểm tra / báo cáo sự cố; phương án thi công / cải tạo chi tiết", "Site photos, inspection records; detailed method"),
      opt("draft", "Dự thảo hợp đồng (nếu đã có)", "Draft contract (if available)"),
    ] } }] },
    { ...SIGN, no: full ? "IX" : "VII" },
  );
  if (full) sections.push({ id: "pl01", no: "PL01", vi: "PHỤ LỤC 01 – BẢNG TỔNG HỢP, ĐÁNH GIÁ NĂNG LỰC VÀ CHÀO GIÁ CẠNH TRANH", en: "APPENDIX 01 – EVALUATION & COMPETITIVE QUOTATION SUMMARY", opt: "Bắt buộc khi so sánh nhiều tiêu chí kỹ thuật hoặc từ 03 báo giá chi tiết theo hạng mục; trường hợp khác bỏ Phụ lục 01.", blocks: [
    { t: "table", key: "pl.a", vi: "Bảng giá chi tiết theo hạng mục", en: "Itemised prices", add: true, cols: [
      { vi: "Hạng mục / Phạm vi công việc", en: "Item / Scope" }, { vi: "SL", en: "Qty" }, { vi: "ĐVT", en: "Unit" },
      { vi: "Đơn giá", en: "Unit price", kind: "money" }, { vi: "Thành tiền", en: "Amount", kind: "money" }, { vi: "Đơn giá", en: "Unit price", kind: "money" }, { vi: "Thành tiền", en: "Amount", kind: "money" }, { vi: "Đơn giá", en: "Unit price", kind: "money" }, { vi: "Thành tiền", en: "Amount", kind: "money" },
    ], groups: [{ vi: "Nhà thầu 1", en: "[Tên NT 1]", span: 2 }, { vi: "Nhà thầu 2", en: "[Tên NT 2]", span: 2 }, { vi: "Nhà thầu 3", en: "[Tên NT 3]", span: 2 }], sums: [4, 6, 8], init: [["[Hạng mục 1 – vị trí lắp đặt]", "", "", "", "", "", "", "", ""], ["[Hạng mục 2 – vị trí lắp đặt]", "", "", "", "", "", "", "", ""]],
      note: "Số lượng theo phạm vi được phê duyệt tại Tờ trình; đơn giá đã bao gồm vật tư, nhân công, chưa bao gồm VAT trừ khi ghi rõ. Phụ lục này là bộ phận không tách rời của Tờ trình." },
    { t: "table", key: "pl.b", vi: "Tiêu chí kỹ thuật – dịch vụ do Ban Quản lý đánh giá", en: "Technical & service criteria", cols: [{ vi: "Tiêu chí", en: "Criteria" }, { vi: "Nhà thầu 1" }, { vi: "Nhà thầu 2" }, { vi: "Nhà thầu 3" }], labels: [
      "1. Ưu điểm của báo giá", "2. Nhược điểm của báo giá", "3. Điều kiện thanh toán", "4. Tiến độ thực hiện cam kết",
      "5. Bảo hành / hậu mãi; ứng cứu sự cố", "6. Năng lực, kinh nghiệm, chứng chỉ; an toàn, PCCC, bảo hiểm", "KẾT LUẬN – BQL đề xuất lựa chọn / Conclusion",
    ] },
  ] });
  return {
    code: full ? "01B-D" : "01B-R", family: "01B", full, name: `Mẫu 01B-${full ? "Đ" : "R"} · Quỹ bảo trì / hoàn trả / kết dư (${full ? "đầy đủ" : "rút gọn"})`,
    type: { vi: "TỜ TRÌNH ĐỀ XUẤT PHÊ DUYỆT CHI PHÍ – QUỸ BẢO TRÌ / QUỸ HOÀN TRẢ / QUỸ KẾT DƯ", en: "REQUEST FOR APPROVAL OF EXPENDITURE – MAINTENANCE FUND / REFUNDABLE FUND / SURPLUS FUND" },
    refInit: "[MÃ DỰ ÁN]-BMB-TT.[QBT/QHT/QKD] [số TT]-{month}",
    header: [
      PROJECT,
      TO_OWNER("Ban Quản trị nếu dự án đã thành lập BQT và đã tiếp nhận quỹ; Chủ đầu tư nếu chưa có BQT hoặc quỹ còn do CĐT quản lý."),
      SUBMITTER, DATE,
      { vi: "Về việc", en: "Subject", items: [{ key: "h.subject", kind: "long", init: "Đề xuất phê duyệt [chủ trương và dự toán / lựa chọn nhà thầu và giá trị / ký kết – gia hạn hợp đồng … – nêu rõ hệ thống, khu vực, tòa/tháp, giai đoạn]" }] },
      { vi: "Loại đề xuất", en: "Type of proposal", items: [{ key: "h.kind", kind: "radio", enLine: true, opts: [
        opt("principle", "Phê duyệt chủ trương và dự toán (chưa lựa chọn nhà thầu)", "Approval in principle & cost estimate"),
        opt("contractor", "Phê duyệt lựa chọn nhà thầu và giá trị hợp đồng", "Approval of contractor selection & contract value"),
        opt("renew", "Phê duyệt ký kết / gia hạn hợp đồng với đơn vị hiện hữu (bảo trì định kỳ, bảo hiểm …)", "Approval to sign / renew with the incumbent"),
      ] }] },
      { vi: "Hình thức hợp đồng – bên ký kết", en: "Contract form – contracting party", items: [{ key: "h.signer", kind: "checks", opts: [
        opt("bqt", "Ban Quản trị ký"), opt("cdt", "Chủ đầu tư ký"), opt("ap", "Demo Property ký theo ủy quyền tại HĐ QLVH"),
        opt("three", "Hợp đồng 03 bên: Chủ đầu tư / Ban Quản trị – Demo Property (bên thanh toán hộ) – Nhà thầu"),
      ] }] },
      PRIORITY,
      { vi: "Nguồn kinh phí", en: "Funding source", items: [{ key: "h.fund", kind: "checks", opts: FUND_OPTS.slice(0, 4) }] },
      { vi: "Liên quan hệ thống cơ điện", en: "M&E system related", items: [{ key: "h.me", kind: "radio", init: "no", opts: [opt("yes", "Có", "Yes"), opt("no", "Không", "No")], hint: "Nếu \"Có\": bắt buộc có kiểm soát kỹ thuật của Phó Giám đốc Khối Cơ điện – Năng lượng ở phần ký." }] },
      AMOUNT,
    ],
    sections,
  };
}
const FUND_OPTS: Opt[] = [
  opt("qbt", "Quỹ bảo trì 2% phần sở hữu chung do BQT / CĐT quản lý", "2% Maintenance fund"),
  opt("qht", "Quỹ hoàn trả – kinh phí do Chủ đầu tư ứng trước, Demo Property chi hộ và quyết toán; Chủ đầu tư cấn trừ / hoàn trả vào Quỹ bảo trì khi bàn giao cho Ban Quản trị", "Refundable fund"),
  opt("qkd", "Quỹ kết dư kinh phí quản lý vận hành", "Surplus of operating fund"),
  opt("pkg", "Gói đầu tư – tài trợ cam kết của Demo Property theo Phụ lục HĐ QLVH", "Demo Property’ committed investment / sponsorship package"),
];

// ---------- 02: Khai thác sở hữu chung ----------
function form02(full: boolean): FormDef {
  const k = full ? 8 : 5;
  const sections: Section[] = [
    { id: "basis", no: "I", vi: "CĂN CỨ", en: "BASIS OF SUBMISSION", blocks: [{ t: "para", key: "p.basis",
      hint: full ? "Xóa các căn cứ không áp dụng. Việc khai thác phần sở hữu chung phải phù hợp mục đích sử dụng đã được phê duyệt và không thuộc trường hợp cần Hội nghị nhà chung cư quyết định trước khi trình." : "Tối đa 03 căn cứ trực tiếp. Tờ trình rút gọn áp dụng cho gia hạn với đơn vị hiện hữu, đơn giá không giảm.",
      init: full ? lines(
        "Căn cứ Luật Nhà ở số 27/2023/QH15 (Điều 142 về phần sở hữu chung, sở hữu riêng; quyền của Hội nghị nhà chung cư và Ban Quản trị đối với việc quản lý, sử dụng phần sở hữu chung) và Quy chế quản lý, sử dụng nhà chung cư ban hành kèm theo Thông tư 05/2024/TT-BXD;",
        "Căn cứ Hợp đồng dịch vụ / ủy thác quản lý vận hành số [số HĐ] ngày [dd/mm/yyyy] ký giữa [Ban Quản trị / Chủ đầu tư] và Công ty TNHH Demo Property [(điều khoản về khai thác phần sở hữu chung / phí quản lý khai thác – nếu có)];",
        "Căn cứ Nội quy quản lý, sử dụng nhà chung cư và Quy chế thu, chi tài chính của [Ban Quản trị / Chủ đầu tư];",
        "Căn cứ Nghị quyết Hội nghị nhà chung cư ngày [dd/mm/yyyy] thông qua chủ trương khai thác kinh doanh phần sở hữu chung [nếu có – ghi số Nghị quyết, mục];",
        "Căn cứ Hợp đồng khai thác hiện hữu số [số HĐ] ngày [dd/mm/yyyy] giữa [Demo Property / BQT / CĐT] và [đơn vị khai thác hiện hữu] và Phụ lục số […] Hợp đồng dịch vụ QLVH quy định về nguồn thu khai thác [nếu có];",
        "Căn cứ văn bản đề xuất và phương án khai thác của [Tên đơn vị 1] ngày [dd/mm/yyyy], [Tên đơn vị 2] ngày [dd/mm/yyyy] và [Tên đơn vị 3] ngày [dd/mm/yyyy];",
        "Căn cứ kết quả khảo sát giá thị trường của Ban Quản lý ngày [dd/mm/yyyy] đối với loại hình tương tự tại khu vực;",
        "Căn cứ hiện trạng sử dụng phần sở hữu chung và nhu cầu tiện ích của cư dân tại Tòa nhà {project}.",
      ) : lines(
        "Căn cứ Hợp đồng dịch vụ / ủy thác quản lý vận hành số [số HĐ] ngày [dd/mm/yyyy] ký giữa [Ban Quản trị / Chủ đầu tư] và Công ty TNHH Demo Property [(điều khoản về khai thác phần sở hữu chung / phí quản lý khai thác – nếu có)];",
        "Căn cứ Nghị quyết Hội nghị nhà chung cư ngày [dd/mm/yyyy] thông qua chủ trương khai thác kinh doanh phần sở hữu chung [nếu có – ghi số Nghị quyết, mục];",
        "Căn cứ Hợp đồng khai thác hiện hữu số [số HĐ] ngày [dd/mm/yyyy] giữa [Demo Property / BQT / CĐT] và [đơn vị khai thác hiện hữu] và Phụ lục số […] Hợp đồng dịch vụ QLVH quy định về nguồn thu khai thác [nếu có];",
      ) }] },
    { id: "area", no: "II", vi: "HIỆN TRẠNG KHU VỰC ĐỀ XUẤT KHAI THÁC", en: "CURRENT STATUS OF THE PROPOSED AREA", blocks: [
      { t: "heading", vi: "2.1. Vị trí, diện tích và hiện trạng sử dụng", en: "Location, area & current use" },
      { t: "rows", rows: [
        { vi: "Vị trí", en: "Location", items: [{ key: "ar.loc", kind: "long", init: "[Tầng / khu vực / tòa; trong – ngoài thang máy … – kèm sơ đồ vị trí đính kèm]" }] },
        { vi: "Diện tích / quy mô khai thác", en: "Area / scale", items: [{ key: "ar.size", kind: "long", init: "[… m² hoặc số lượng, kích thước thiết bị (màn hình … inch × … chiếc) – ghi rõ phần giao cho đơn vị khai thác sử dụng và phần dùng chung]" }] },
        { vi: "Hiện trạng sử dụng", en: "Current use", items: [{ key: "ar.use", kind: "long", init: "[Đang để trống / đang sử dụng vào mục đích … / đã khai thác bởi … đến ngày …]" }] },
        { vi: "Hạ tầng kỹ thuật sẵn có", en: "Available utilities", items: [{ key: "ar.util", kind: "long", init: "[Điện, nước, chiếu sáng, điều hòa, đồng hồ đo riêng …]" }] },
        { vi: "Ảnh hưởng đến lối thoát nạn, giao thông, PCCC", en: "Impact on egress, circulation, fire safety", items: [{ key: "ar.fire", kind: "long", init: "[Không ảnh hưởng / có – nêu biện pháp]" }] },
      ] },
      { t: "para", key: "p.reason", vi: "2.2. Lý do và lợi ích của việc khai thác", en: "Reason & benefits", init: full ? lines(
        "[Tạo nguồn thu cho quỹ bảo trì / quỹ vận hành từ việc khai thác phần sở hữu chung theo quy định, góp phần giảm áp lực phí quản lý]",
        "[Tận dụng diện tích nhàn rỗi; bổ sung tiện ích phục vụ cư dân]",
        "[Đơn vị có nhu cầu đề xuất / cư dân có kiến nghị – nêu rõ]",
      ) : "[Tối đa 05 dòng: nguồn thu cho quỹ, tận dụng diện tích, nhu cầu cư dân / đơn vị khai thác]" },
      { t: "heading", vi: "2.3. Tình hình khai thác hiện hữu (nếu có)", en: "Existing exploitation status (if any)", when: { key: "h.existing", is: ["existing"] } },
      { t: "rows", when: { key: "h.existing", is: ["existing"] }, rows: [
        { vi: "Đơn vị khai thác hiện hữu – số hợp đồng", en: "Existing operator – contract no.", items: [{ key: "ex.who", kind: "text", init: "[Tên đơn vị – số HĐ … ngày … – bên ký kết]" }] },
        { vi: "Thời hạn hiện hữu", en: "Current term", items: [{ key: "ex.term", kind: "text", init: "[dd/mm/yyyy – dd/mm/yyyy]; phụ lục gia hạn gần nhất: [số … ngày …]" }] },
        { vi: "Đơn giá hiện hành", en: "Current fee", items: [{ key: "ex.fee", kind: "text", init: "[… VNĐ/năm – gồm / không gồm VAT và tiền điện]" }] },
        { vi: "Số tiền thực nộp quỹ hiện hành", en: "Current net contribution to fund", items: [{ key: "ex.net", kind: "text", init: "[… VNĐ/tháng] (sau VAT, phí quản lý, tiền điện)" }] },
        { vi: "Tình trạng", en: "Status", items: [{ key: "ex.state", kind: "text", init: "[Đang đàm phán gia hạn / hết hạn ngày … / đơn vị chậm phản hồi / phát sinh vướng mắc …]" }] },
      ] },
    ] },
    { id: "plan", no: "III", vi: "PHƯƠNG ÁN KHAI THÁC ĐỀ XUẤT", en: "PROPOSED SCHEME", blocks: [
      { t: "para", key: "p.scope", vi: "3.1. Nội dung khai thác", en: "Scope of use", init: lines(
        "Loại hình, quy mô: [mô tả hoạt động kinh doanh / thiết bị lắp đặt: số lượng, kích thước, vị trí / nội dung quảng cáo thương mại phù hợp quy định pháp luật và quy định của Tòa nhà]",
        "Thời gian hoạt động: [giờ – ngày trong tuần]",
        "Yêu cầu kỹ thuật, thẩm mỹ: [đơn vị khai thác cung cấp, lắp đặt, vận hành và bảo trì thiết bị theo phương án được Ban Quản lý chấp thuận bằng văn bản trước khi lắp đặt; không ảnh hưởng đến thang máy, cư dân và hệ thống kỹ thuật]",
      ) },
      ...(full ? [{ t: "para", key: "p.entities", vi: "3.2. Đơn vị đề xuất tham gia và năng lực", en: "Proposing entities & capability", init: lines(
        "Đơn vị 1: [Tên – mã số thuế – người đại diện theo pháp luật – trụ sở]; Đơn vị 2: […]; Đơn vị 3: […]",
        "Ngành nghề kinh doanh phù hợp: [trích giấy ĐKKD]; giấy phép chuyên ngành (nếu có): [an toàn thực phẩm, quảng cáo, viễn thông …]",
        "Năng lực, kinh nghiệm: [số năm hoạt động; đang khai thác tại các dự án tương đương; hồ sơ năng lực đính kèm]",
      ) } as Block] : []),
      { t: "heading", vi: `${full ? "3.3" : "3.2"}. Bảng so sánh các đơn vị đề xuất`, en: "Comparison of proposing entities", when: { key: "cmp.on", is: ["yes"] } },
      { t: "field", noPrint: true, field: { key: "cmp.on", kind: "radio", label: "Có từ 02 đơn vị đề xuất?", opts: [opt("yes", "Có – lập bảng so sánh"), opt("no", "Không – chỉ gia hạn với 01 đơn vị hiện hữu (bỏ bảng)")], init: full ? "yes" : "no" },
        hint: "Tối thiểu 02 đơn vị đề xuất, hoặc 01 đơn vị kèm khảo sát giá thị trường tại tối thiểu 02 dự án tương đương; chỉ có 01 đơn vị phải giải trình lý do." },
      { t: "table", key: "ent", when: { key: "cmp.on", is: ["yes"] }, cols: [{ vi: "Tiêu chí", en: "Criteria" }, { vi: "Đơn vị 1" }, { vi: "Đơn vị 2" }, { vi: "Đơn vị 3" }, { vi: "Giá khảo sát thị trường", en: "Market benchmark" }], labels: [
        "Tư cách pháp nhân, năng lực, kinh nghiệm", "Thời hạn đề xuất", "Đơn giá (ghi rõ đã/chưa gồm VAT, tiền điện)", "Giá trị cả thời hạn",
        "Giá trị thực nộp quỹ cả thời hạn (sau VAT, chi phí giữ lại)", "Tiền đặt cọc; điều chỉnh đơn giá; kỳ thanh toán", "Phương án thiết bị, lắp đặt, tiến độ triển khai",
        "Ưu điểm", "Hạn chế", "KẾT LUẬN – BQL đề xuất lựa chọn / Conclusion",
      ] },
      { t: "para", key: "p.entNote", plain: true, when: { key: "cmp.on", is: ["yes"] }, init: "[Nhận xét về tính so sánh của các đề xuất …]" },
      { t: "heading", vi: `${full ? "3.4" : "3.3"}. So sánh phương án (đang có hợp đồng khai thác hiện hữu)`, en: "Option comparison", when: { key: "h.existing", is: ["existing"] } },
      { t: "table", key: "opt", when: { key: "h.existing", is: ["existing"] }, cols: [{ vi: "Nội dung", en: "Item" }, { vi: "Phương án A – gia hạn với đơn vị hiện hữu", en: "Option A – renew" }, { vi: "Phương án B – ký kết với đơn vị mới", en: "Option B – new operator" }], labels: [
        "Đơn vị khai thác; thời hạn", "Giá trị thực nộp quỹ bình quân / tháng và % thay đổi so với hợp đồng hiện hữu", "Ưu điểm", "Hạn chế, rủi ro", "KẾT LUẬN – BQL đề xuất lựa chọn / Conclusion",
      ], hint: "Có thể đề xuất phương án kết hợp (gia hạn ngắn hạn với đơn vị hiện hữu, ký kết với đơn vị mới từ kỳ tiếp theo) – nêu rõ thời điểm chuyển giao." },
      { t: "heading", vi: `${full ? "3.5" : "3.4"}. Phương án tài chính và phân bổ nguồn thu`, en: "Financial scheme & revenue allocation" },
      { t: "revenue" },
      { t: "field", field: { key: "r.to", kind: "checks", label: "Nguồn thu ròng được nộp về / Net revenue credited to", opts: [
        opt("qbt", "Tài khoản kinh phí bảo trì phần sở hữu chung (sau khi trừ các chi phí khai thác hợp lệ, cần thiết)", "Maintenance fund account"),
        opt("qkd", "Tài khoản Quỹ kết dư / tài khoản do Ban Quản trị quản lý", "Surplus fund account managed by the Board"),
        opt("ops", "Quỹ vận hành của dự án (bù đắp chi phí vận hành)", "Project operating fund"),
        opt("cdt", "Tài khoản Chủ đầu tư (giai đoạn chưa có Ban Quản trị)", "Developer’s account (pre-Board stage)"),
      ] } },
      { t: "para", key: "r.terms", init: lines(
        "Kỳ thanh toán: [hàng tháng / quý, trước ngày … của kỳ]; hình thức: [chuyển khoản]; hóa đơn, chứng từ: [đơn vị xuất hóa đơn, nghĩa vụ thuế – xác định rõ trước khi ký hợp đồng]",
        "Điều chỉnh giá: [… % sau mỗi 12 tháng]; chấm dứt trước hạn: [thông báo trước … ngày; xử lý đặt cọc]",
        "Chi phí lắp đặt, vận hành, bảo trì và tháo dỡ thiết bị do đơn vị khai thác chịu; Demo Property thực hiện thu, đối soát và quản lý nguồn thu trong phạm vi được [Ban Quản trị / Chủ đầu tư] ủy quyền.",
      ) },
    ] },
    { id: "principles", no: "IV", vi: "NHỮNG NỘI DUNG CHÍNH ĐỀ NGHỊ THÔNG QUA VỀ CHỦ TRƯƠNG", en: "KEY PRINCIPLES SUBMITTED FOR APPROVAL", blocks: [
      { t: "text", vi: "Các nội dung chi tiết sẽ được thể hiện tại hợp đồng ký kết sau khi được phê duyệt chủ trương. Ban Quản lý đề nghị thống nhất trước các nguyên tắc sau:" },
      { t: "para", key: "p.principles", init: lines(
        "Chủ thể ký kết hợp đồng và nơi tiếp nhận nguồn thu ròng: [Ban Quản trị / Chủ đầu tư / Demo Property theo ủy quyền] – [kinh phí bảo trì / kinh phí kết dư / kinh phí quản lý vận hành];",
        "Hợp đồng chấm dứt trước thời hạn khi Công ty TNHH Demo Property không còn là đơn vị quản lý vận hành hợp pháp của tòa nhà hoặc khi Ban Quản trị / Chủ đầu tư chấm dứt ủy quyền khai thác; việc chấm dứt trong trường hợp này không bị xem là vi phạm hợp đồng và không phát sinh nghĩa vụ bồi thường, phạt vi phạm;",
        "Thiết bị lắp đặt không tích hợp camera, cảm biến hoặc thiết bị thu thập dữ liệu, hình ảnh của cư dân; đơn vị khai thác chịu trách nhiệm về an toàn điện, phòng cháy chữa cháy và bồi thường thiệt hại theo quy định pháp luật;",
        "Nghĩa vụ tài chính: thanh toán trước từng kỳ [quý / năm], tiền đặt cọc bảo đảm thực hiện hợp đồng [… tháng], tiền điện theo đồng hồ đo riêng, xuất hóa đơn giá trị gia tăng hợp lệ; hoàn trả mặt bằng theo nguyên trạng khi chấm dứt hợp đồng;",
        "Bên cho khai thác có quyền đơn phương chấm dứt hợp đồng khi đơn vị khai thác chậm thanh toán hoặc vi phạm Nội quy quản lý, sử dụng nhà chung cư sau khi đã được thông báo bằng văn bản.",
        ...(full ? [] : ["Điều kiện và kiểm soát vận hành: giữ nguyên theo hợp đồng khai thác hiện hữu số […] ngày […]; Nội quy nhà chung cư."]),
      ) },
    ] },
  ];
  if (full) sections.push(
    { id: "control", no: "V", vi: "ĐIỀU KIỆN VÀ KIỂM SOÁT VẬN HÀNH", en: "OPERATING CONDITIONS & CONTROLS", blocks: [{ t: "para", key: "p.control", init: lines(
      "Đơn vị khai thác tuân thủ Nội quy quản lý, sử dụng nhà chung cư, quy định về an ninh, PCCC, vệ sinh môi trường, tiếng ồn, mùi, giờ hoạt động; không cản trở lối thoát nạn, giao thông nội bộ và hoạt động của cư dân;",
      "Việc lắp đặt, đấu nối điện – nước, biển hiệu phải được Ban Quản lý chấp thuận bằng văn bản; lắp đồng hồ đo riêng; đơn vị khai thác chịu chi phí tiêu thụ;",
      "Đơn vị khai thác chịu trách nhiệm bồi thường thiệt hại phát sinh đối với tòa nhà và bên thứ ba theo quy định pháp luật;",
      "Ban Quản lý có quyền yêu cầu tạm dừng hoạt động và kiến nghị chấm dứt hợp đồng khi đơn vị khai thác vi phạm; mặt bằng được hoàn trả theo nguyên trạng khi chấm dứt hợp đồng;",
      "Ban Quản lý theo dõi thu, đối soát và báo cáo doanh thu khai thác trong Báo cáo tài chính định kỳ gửi Ban Quản trị / Chủ đầu tư và công khai với cư dân theo quy định.",
    ) }] },
    { id: "risk", no: "VI", vi: "ĐÁNH GIÁ RỦI RO VÀ TÁC ĐỘNG", en: "RISK & IMPACT ASSESSMENT", opt: "Bắt buộc khi khai thác mới hoặc ảnh hưởng cư dân / an toàn; trường hợp khác ghi 01 dòng.", blocks: [{ t: "para", key: "p.risk", init: lines(
      "Tác động đến cư dân và biện pháp giảm thiểu: [thi công gây tiếng ồn, ảnh hưởng mỹ quan ngắn hạn; an ninh; lưu lượng người ra vào – thông báo cư dân, bố trí thời gian phù hợp, giám sát đấu nối và vị trí lắp đặt]",
      "Rủi ro pháp lý: [thẩm quyền quyết định của HNNCC/BQT; mục đích sử dụng phần sở hữu chung; giấy phép chuyên ngành của đơn vị khai thác]",
      "Rủi ro tài chính: [chậm thanh toán, ngừng khai thác – biện pháp: đặt cọc, thanh toán trước kỳ, chế tài và điều khoản bàn giao khi chấm dứt]",
      "Rủi ro về thuế và hóa đơn: [VAT, nghĩa vụ thuế và bên xuất hóa đơn – đối chiếu trước khi phê duyệt hợp đồng]",
      "Rủi ro chuyển giao (trường hợp thay thế đơn vị khai thác): [gián đoạn ngắn khi tháo dỡ, lắp đặt thiết bị; kế hoạch chuyển giao, thời điểm bàn giao, nghĩa vụ hoàn trả mặt bằng của đơn vị hiện hữu]",
    ) }] },
    { id: "timeline", no: "VII", vi: "TIẾN ĐỘ THỰC HIỆN DỰ KIẾN", en: "PROPOSED IMPLEMENTATION SCHEDULE", opt: "Bắt buộc khi khai thác mới hoặc thay đơn vị; gia hạn: bỏ mục này.", blocks: [{ t: "table", key: "sched", cols: SCHEDULE_COLS, add: true, hint: TIMING_HINT, init: [
      ["Trình Ban Giám đốc Công ty thông qua; trình Ban Quản trị / Chủ đầu tư phê duyệt phương án khai thác", "[dd/mm – dd/mm/yyyy]", "BQL, Khối QLBĐS"],
      ["Đàm phán, ký kết hợp đồng với đơn vị được lựa chọn; thu tiền đặt cọc", "[dd/mm – dd/mm/yyyy]", "BQT/CĐT (hoặc Demo Property theo ủy quyền), BQL"],
      ["Thông báo cư dân; bàn giao mặt bằng; giám sát lắp đặt; ký biên bản nghiệm thu lắp đặt", "[dd/mm – dd/mm/yyyy]", "BQL, Đơn vị khai thác"],
      ["Bắt đầu khai thác; theo dõi thu và báo cáo định kỳ", "[từ dd/mm/yyyy]", "BQL"],
    ] }] },
  );
  sections.push(
    { id: "ask", no: full ? "VIII" : "V", vi: "KIẾN NGHỊ", en: "RECOMMENDATION", blocks: [
      { t: "text", vi: "Kính đề nghị Ban Quản trị / Chủ đầu tư và Ban Giám đốc Công ty xem xét và phê duyệt:" },
      { t: "para", key: "p.ask", init: lines(
        `${k}.1. Phê duyệt chủ trương khai thác [loại hình – số lượng, quy mô thiết bị] tại [vị trí], diện tích [… m²], thời hạn […] kể từ ngày [ký hợp đồng / Các Bên ký biên bản nghiệm thu lắp đặt], theo bản vẽ / phương án lắp đặt được duyệt;`,
        `${k}.2. Phê duyệt lựa chọn đơn vị khai thác [Tên đơn vị] (Phương án [A / B] – nếu có hợp đồng hiện hữu) với đơn giá […] VNĐ/năm ([đã/chưa] bao gồm VAT), tổng giá trị cả thời hạn […] VNĐ, tiền đặt cọc […] và các điều kiện tài chính tại mục ${full ? "3.5" : "3.4"};`,
        `${k}.3. Chấp thuận phương án quản lý nguồn thu: nguồn thu ròng được nộp về [tài khoản kinh phí bảo trì / kinh phí kết dư / kinh phí quản lý vận hành] sau khi trừ các chi phí hợp lệ, cần thiết; thống nhất các nguyên tắc tại Mục IV;`,
        `${k}.4. [Ban Quản trị / Chủ đầu tư] ký kết hợp đồng khai thác kinh doanh phần sở hữu chung với đơn vị được lựa chọn [hoặc chấp thuận chủ trương để Công ty TNHH Demo Property thực hiện việc khai thác và ký kết hợp đồng trong phạm vi được ủy quyền tại HĐ QLVH / Phụ lục số …]; giao Ban Quản lý Tòa nhà giám sát lắp đặt, thu và đối soát nguồn thu.`,
      ) },
    ] },
    { id: "files", no: full ? "IX" : "VI", vi: "HỒ SƠ ĐÍNH KÈM", en: "ATTACHMENTS", blocks: [{ t: "field", field: { key: "a.files", kind: "checks", other: "Khác (ghi rõ) / _Other (specify)_", opts: [
      opt("proposals", "Văn bản đề xuất, báo giá và phương án khai thác / lắp đặt của các đơn vị tham gia", "Proposals, quotations & installation plans"),
      opt("renewal", "Văn bản / thư điện tử xác nhận điều kiện gia hạn của đơn vị khai thác hiện hữu", "Renewal confirmation from existing operator"),
      opt("contract", "Hợp đồng và phụ lục khai thác hiện hữu; Phụ lục HĐ QLVH liên quan", "Existing contract, appendices"),
      opt("legal", "Hồ sơ pháp lý, hồ sơ năng lực của đơn vị được đề xuất lựa chọn", "Legal & capability documents"),
      ...(full ? [opt("pl01", "Phụ lục 01 – Bảng so sánh chi tiết các đơn vị đề xuất; kết quả khảo sát giá thị trường", "Appendix 01 – Detailed comparison; market survey")] : []),
      opt("plan", "Sơ đồ vị trí, hình ảnh hiện trạng, bản vẽ / phối cảnh lắp đặt", "Location plan, photos, installation drawings"),
      opt("draft", "Dự thảo hợp đồng (nếu đã có)", "Draft contract (if available)"),
      opt("resolution", "Nghị quyết Hội nghị nhà chung cư / Ban Quản trị liên quan", "Relevant resolutions"),
    ] } }] },
    { ...SIGN, no: full ? "X" : "VII" },
  );
  if (full) sections.push({ id: "pl01", no: "PL01", vi: "PHỤ LỤC 01 – BẢNG SO SÁNH CHI TIẾT CÁC ĐƠN VỊ ĐỀ XUẤT", en: "APPENDIX 01 – DETAILED COMPARISON OF PROPOSING ENTITIES", opt: "Kèm khi có từ 02 đơn vị đề xuất hoặc khảo sát giá thị trường.", blocks: [
    { t: "table", key: "pl.b", cols: [{ vi: "Tiêu chí", en: "Criteria" }, { vi: "Đơn vị 1" }, { vi: "Đơn vị 2" }, { vi: "Đơn vị 3" }], add: true, labels: [
      "Pháp nhân, mã số thuế, người đại diện", "Ngành nghề, giấy phép chuyên ngành", "Năng lực, kinh nghiệm, dự án tham chiếu", "Phương án thiết bị, lắp đặt",
      "Đơn giá, giá trị cả thời hạn", "Đặt cọc, điều chỉnh giá, kỳ thanh toán", "Ưu điểm", "Hạn chế", "KẾT LUẬN – BQL đề xuất lựa chọn / Conclusion",
    ] },
  ] });
  return {
    code: full ? "02-D" : "02-R", family: "02", full, name: `Mẫu 02-${full ? "Đ" : "R"} · Khai thác sở hữu chung (${full ? "đầy đủ" : "rút gọn"})`,
    type: { vi: "TỜ TRÌNH ĐỀ XUẤT PHÊ DUYỆT PHƯƠNG ÁN KHAI THÁC KINH DOANH PHẦN SỞ HỮU CHUNG", en: "REQUEST FOR APPROVAL – COMMERCIAL USE OF COMMON AREAS" },
    refInit: "[MÃ DỰ ÁN]-BMB-TT.KTSHC [số TT]-{month}",
    header: [
      PROJECT,
      TO_OWNER("Ban Quản trị nếu dự án đã thành lập BQT; Chủ đầu tư nếu chưa có BQT / phần sở hữu chung chưa bàn giao."),
      { vi: "Đồng gửi", en: "Cc", items: [{ kind: "static", vi: "Khối Quản lý Bất động sản – Công ty TNHH Demo Property (để theo dõi, kiểm soát)", en: "Property Management Division – Demo Property Co., Ltd. (for monitoring)" }] },
      SUBMITTER, DATE,
      { vi: "Về việc", en: "Subject", items: [{ key: "h.subject", kind: "long", init: "Đề xuất phê duyệt phương án khai thác [loại hình – vị trí / khu vực – đơn vị khai thác]" }] },
      { vi: "Loại hình khai thác", en: "Type of use", items: [{ key: "h.kind", kind: "checks", other: "Khác (ghi rõ)", opts: [
        opt("lease", "Cho thuê vị trí, mặt bằng kinh doanh"), opt("ads", "Quảng cáo (màn hình, biển bảng, thang máy)"), opt("telecom", "Lắp đặt trạm thu phát sóng / hạ tầng viễn thông"),
        opt("atm", "Máy ATM / máy bán hàng tự động"), opt("parking", "Dịch vụ trông giữ xe"), opt("event", "Tổ chức sự kiện, gian hàng ngắn hạn"),
      ] }] },
      { vi: "Đơn vị đề xuất tham gia", en: "Proposing entities", items: [{ key: "h.entities", kind: "long", init: "[1. Đơn vị 1 – mã số thuế; 2. Đơn vị 2 – mã số thuế; 3. Đơn vị 3 – mã số thuế]" }, { key: "h.pick", kind: "text", label: "Đơn vị được BQL đề xuất lựa chọn / _Recommended entity_", init: "[Tên đơn vị]" }] },
      { vi: "Hợp đồng / đơn vị khai thác hiện hữu", en: "Existing contract / operator", items: [{ key: "h.existing", kind: "radio", init: "new", opts: [opt("new", "Chưa có – khai thác mới", "New"), opt("existing", "Đang khai thác – gia hạn / thay thế", "Existing")] }, { key: "h.existingInfo", kind: "long", label: "Thông tin hiện hữu", hint: "Đơn vị khai thác hiện hữu – số HĐ … ngày … – thời hạn đến … – đơn giá hiện hành … VNĐ/năm – Phụ lục HĐ QLVH số … quy định nguồn thu" }] },
      { vi: "Bên ký hợp đồng khai thác", en: "Contracting party", items: [{ key: "h.signer", kind: "radio", opts: [opt("bqt", "Ban Quản trị"), opt("cdt", "Chủ đầu tư"), opt("ap", "Demo Property theo ủy quyền tại HĐ QLVH / Phụ lục")] }] },
      { vi: "Thời hạn khai thác", en: "Term", items: [{ key: "h.term", kind: "text", init: "[… tháng / năm], kể từ ngày [ký hợp đồng / Các Bên ký biên bản nghiệm thu lắp đặt] (dự kiến [dd/mm/yyyy] – [dd/mm/yyyy])" }] },
      PRIORITY,
      { vi: "Giá trị thu dự kiến", en: "Expected revenue", items: [
        { key: "h.perYear", kind: "money", label: "Theo năm / _Per year_", print: "inline" }, { key: "h.perMonth", kind: "money", label: "bình quân / tháng", print: "inline" }, { key: "h.amount", kind: "money", label: "Cả thời hạn / _Whole term_", print: "inline" },
        { key: "h.vat", kind: "radio", opts: VAT_OPTS, init: "excl" }, { kind: "static", vi: "Bằng chữ (cả thời hạn) / _In words_: {words:h.amount}" },
      ] },
    ],
    sections,
  };
}

export const FORMS: Record<FormCode, FormDef> = {
  "01A-R": form01A(false), "01A-D": form01A(true), "01B-R": form01B(false), "01B-D": form01B(true), "02-R": form02(false), "02-D": form02(true),
};
export function isFormCode(value: unknown): value is FormCode {
  return typeof value === "string" && (FORM_CODES as string[]).includes(value);
}

// ---------- dữ liệu ban đầu và kiểm tra ----------
export type Ctx = { project: string; userName: string; today: string /* yyyy-mm-dd */ };
export function fill(text: string, ctx: { project: string; month?: string }): string {
  return text.replaceAll("{project}", ctx.project).replaceAll("{month}", ctx.month || "");
}
/** Thay {project}, {v:khóa} (giá trị đã điền) và {words:khóa} (số tiền bằng chữ) trong chữ cố định của mẫu. */
export function fillTokens(text: string, data: TotrinhData, project: string): string {
  return fill(text, { project })
    .replace(/\{v:([a-zA-Z0-9.]+)\}/g, (_, key) => str(data, key) || "[…]")
    .replace(/\{words:([a-zA-Z0-9.]+)\}/g, (_, key) => { const n = money(data.v[key]); return n == null ? "[…………………… đồng]" : inWords(n); });
}
// ---------- tự điền các chỗ trống liên quan ----------
// Nhập một lần, các chỗ "[…]" cùng nghĩa ở mục khác hiện theo (xem trước, bản in, kiểm tra). Chữ đã lưu giữ nguyên chỗ trống,
// nên đổi số tiền / đơn vị sau đó thì mọi chỗ cập nhật theo; người dùng gõ đè vào chỗ trống thì giữ chữ của họ.
const realText = (value: unknown) => { const text = String(value ?? "").replace(/\s+/g, " ").trim(); return text && !text.includes("[") && !text.includes("…") ? text : ""; };
function unitName(form: FormDef, data: TotrinhData): string {
  if (form.family === "01A") return realText(data.t.q?.[0]?.[0]);
  if (form.family === "01B") return realText(data.t["g.head"]?.[0]?.[0]);
  return realText(data.v["h.pick"]);
}
function amountText(data: TotrinhData): string {
  const n = money(data.v["h.amount"]);
  if (n == null) return "";
  // "/tháng – …" → "/tháng": chỉ lấy đơn vị đầu, phần giải thích thêm không đưa vào câu.
  const unit = realText(data.v["h.amountUnit"]).replace(/^\/\s*/, "").split(/[;,–(]/)[0].trim();
  return `${fmt(n)} VNĐ${unit && unit.length <= 12 ? `/${unit}` : ""}`;
}
type Link = { id: string; blanks: string[]; value: (form: FormDef, data: TotrinhData) => string };
const LINKS: Link[] = [
  { id: "unit", blanks: ["[Tên đơn vị]"], value: unitName },
  { id: "vat", blanks: ["[chưa/đã] bao gồm VAT"], value: (_f, d) => str(d, "h.vat") === "incl" ? "đã bao gồm VAT" : str(d, "h.vat") === "excl" ? "chưa bao gồm VAT" : "" },
  { id: "amount", blanks: ["[… VNĐ/tháng hoặc … VNĐ]", "[… VNĐ (chưa VAT)]"], value: (_f, d) => amountText(d) },
  { id: "owner", blanks: ["[Ban Quản trị / Chủ đầu tư]"], value: (f, d) => f.family === "01A" ? "" : str(d, "h.to") === "cdt" ? (realText(d.v["h.developer"]) ? `Chủ đầu tư ${realText(d.v["h.developer"])}` : "") : str(d, "h.to") === "bqt" ? "Ban Quản trị" : "" },
];
const SKIP = /^(auto\.|ref$|h\.amount|h\.vat$|h\.pick$|h\.to$|h\.developer$)/;
export function resolveLinks(form: FormDef, data: TotrinhData): TotrinhData {
  const pairs = LINKS.map(link => [link.blanks, link.value(form, data)] as const).filter(([, value]) => value);
  if (!pairs.length) return data;
  const v = { ...data.v };
  let changed = false;
  for (const [key, value] of Object.entries(v)) {
    if (typeof value !== "string" || SKIP.test(key) || !value.includes("[")) continue;
    let text = value;
    for (const [blanks, fillWith] of pairs) for (const blank of blanks) text = text.split(blank).join(fillWith);
    if (text !== value) { v[key] = text; changed = true; }
  }
  return changed ? { ...data, v } : data;
}
/** Ô số liệu cùng nghĩa: điền khi ô đích còn trống hoặc vẫn đang là giá trị đã tự điền lần trước (ghi ở "auto.*"). */
export function linkData(form: FormDef, data: TotrinhData): TotrinhData {
  const v = { ...data.v };
  let changed = false;
  const copy = (from: string, to: string, ok: (target: string) => boolean) => {
    const source = str(data, from).trim();
    const target = str(data, to).trim();
    const before = str(data, `auto.${to}`);
    if (!source || source === before || !(ok(target) || target === before)) return;
    v[to] = source; v[`auto.${to}`] = source; changed = true;
  };
  if (form.family !== "02") copy("h.amount", "b.d", target => !target);
  if (form.family === "01A") copy("b.code", "h.budgetLine", target => !target || target.includes("["));
  return changed ? { ...data, v } : data;
}

// ---------- thêm / bỏ mục, đánh lại số mục ----------
// Bỏ được mọi mục trừ Kiến nghị, Hồ sơ đính kèm, Phần ký. Mục tự thêm (x1, x2 …) nằm trước Kiến nghị.
// Số La Mã và số con (4.1, 5.2 …, "mục 4.4") đánh lại theo các mục đang dùng; chữ đã lưu giữ số gốc của mẫu.
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI"];
const FIXED = new Set(["ask", "files", "sign"]);
export const MAX_CUSTOM = 8;
export function isCustom(section: Section) { return /^x\d{1,2}$/.test(section.id); }
export function canHide(section: Section) { return !FIXED.has(section.id) && !isCustom(section); }
export function isHidden(section: Section, data: TotrinhData) { return canHide(section) && data.off.includes(section.id); }
export function customIds(data: TotrinhData) { return list(data, "x.list").filter(id => /^x\d{1,2}$/.test(id)).slice(0, MAX_CUSTOM); }
export type Numbering = Record<string, { from: number; to: number }>;
/** Đổi số con "n.m" ở đầu dòng của một mục (from → to). */
export function shiftLines(text: string, from: number, to: number): string {
  if (from === to || !from || !to) return text;
  return text.replace(new RegExp(`(^|\\n)(\\s*)${from}\\.(\\d{1,2})`, "g"), (_, start, space, sub) => `${start}${space}${to}.${sub}`);
}
function shiftRefs(text: string, map: Map<number, number>): string {
  return text
    .replace(/((?:^|\n)\s*)(\d{1,2})\.(\d{1,2})\./g, (all, start, n, m) => map.has(Number(n)) ? `${start}${map.get(Number(n))}.${m}.` : all)
    .replace(/([mM]ục\s+)(\d{1,2})\.(\d{1,2})(?!\.\d)(?!\s+Memo)/g, (all, word, n, m) => map.has(Number(n)) ? `${word}${map.get(Number(n))}.${m}` : all)
    .replace(/([mM]ục\s+)(XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b(?!\s+Memo)/g, (all, word, r) => { const n = ROMAN.indexOf(r) + 1; return map.has(n) ? `${word}${ROMAN[(map.get(n) || n) - 1]}` : all; });
}
function deepMap<T>(value: T, fn: (text: string) => string): T {
  if (typeof value === "string") return fn(value) as T;
  if (Array.isArray(value)) return value.map(item => deepMap(item, fn)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "key" || k === "id" || k === "v" ? v : deepMap(v, fn)])) as T;
  return value;
}
/** Mẫu và dữ liệu theo các mục đang dùng: chèn mục tự thêm, đánh lại số La Mã và số con. */
export function arrange(base: FormDef, data: TotrinhData): { form: FormDef; data: TotrinhData; numbers: Numbering } {
  if (base.sections.some(isCustom)) return { form: base, data, numbers: {} }; // đã sắp rồi: không chèn lần nữa
  const custom: Section[] = customIds(data).map(id => ({ id, no: "", vi: (str(data, `${id}.title`).trim() || "Mục bổ sung").toUpperCase(), en: "Additional section", blocks: [{ t: "para", key: `${id}.body`, init: "" }] }));
  const ordered: Section[] = [];
  for (const section of base.sections) { if (section.id === "ask") ordered.push(...custom); ordered.push(section); }
  const map = new Map<number, number>();
  const numbers: Numbering = {};
  let n = 0;
  const numbered = ordered.map(section => {
    if (section.no === "PL01" || isHidden(section, data)) return section;
    n += 1;
    const from = ROMAN.indexOf(section.no) + 1;
    if (from) { map.set(from, n); numbers[section.id] = { from, to: n }; }
    return { ...section, no: ROMAN[n - 1] || String(n) };
  });
  const moved = [...map].some(([from, to]) => from !== to);
  if (!moved && !custom.length) return { form: base, data, numbers: {} };
  const fn = (text: string) => shiftRefs(text, moved ? map : new Map());
  const form: FormDef = { ...base, header: deepMap(base.header, fn), sections: numbered.map(section => isCustom(section) ? section : deepMap(section, fn)) };
  if (!moved) return { form, data, numbers };
  const v = { ...data.v };
  for (const section of base.sections) {
    const shift = numbers[section.id];
    if (!shift || shift.from === shift.to) continue;
    for (const block of section.blocks) if (block.t === "para" && typeof v[block.key] === "string") v[block.key] = shiftLines(v[block.key] as string, shift.from, shift.to);
  }
  return { form, data: { ...data, v }, numbers };
}

/** Bỏ dấu "_" đánh dấu phần tiếng Anh, dùng khi hiện nhãn trên form điền. */
export function plainLabel(text: string): string { return text.replace(/_([^_]+)_/g, "$1"); }
function fields(form: FormDef): Field[] {
  const out: Field[] = [];
  for (const row of form.header) out.push(...row.items);
  for (const section of form.sections) for (const block of section.blocks) {
    if (block.t === "rows") for (const row of block.rows) out.push(...row.items);
    if (block.t === "field") out.push(block.field);
  }
  return out;
}
export function initialData(form: FormDef, ctx: Ctx): TotrinhData {
  const [y, m] = ctx.today.split("-");
  const data: TotrinhData = { v: { ref: fill(form.refInit, { project: ctx.project, month: `${m}.${y}` }), "h.name": ctx.userName, "h.date": ctx.today, "s.prepName": ctx.userName }, t: {}, off: [] };
  for (const field of fields(form)) if ("key" in field && field.init !== undefined) data.v[field.key] = Array.isArray(field.init) ? [...field.init] : fill(field.init, ctx);
  for (const section of form.sections) for (const block of section.blocks) {
    if (block.t === "para") data.v[block.key] = fill(block.init, ctx);
    if (block.t === "table") data.t[block.key] = block.labels ? block.labels.map(() => new Array(block.cols.length - 1).fill("")) : (block.init || []).map(row => row.map(cell => fill(cell, ctx)));
    if (block.t === "quotes") data.t.q = Array.from({ length: block.rows }, (_, i) => [i === 0 ? "[Đơn vị 1 – đề xuất lựa chọn]" : i === 1 ? "[Đơn vị 2]" : "[Đơn vị 3]", "", "[Đánh giá chính]"]);
    if (block.t === "grid3") { data.t.g = [["[Hạng mục 1]", "", "", ""], ["[Hạng mục 2]", "", "", ""]]; data.t["g.head"] = [["[Nhà thầu 1]", "[Nhà thầu 2]", "[Nhà thầu 3]"], ["[ĐỀ XUẤT LỰA CHỌN: …]", "[Không lựa chọn: …]", "[Không lựa chọn: …]"]]; data.v["g.vat"] = "10"; }
    if (block.t === "budget") { data.v["b.period"] = `Năm ${y}`; }
    if (block.t === "deficit") { data.v["d.3l"] = "[Nguồn bù đắp thực tế – ví dụ: doanh thu xe vãng lai bình quân (T…–T…/năm)]"; data.v["d.4l"] = "[Nguồn bù đắp theo dự toán ngân sách]"; data.v["d.end"] = "Kết luận: [nguồn bù đắp … VNĐ/tháng đủ / không đủ bù đắp thâm hụt … VNĐ/tháng, không làm tăng tổng chi của Quỹ …; phần vượt đề nghị ghi nhận vào ngân sách năm …]"; }
  }
  return data;
}
/** Chuẩn hóa dữ liệu gửi lên: chỉ giữ khóa hợp lệ, cắt độ dài, không tin dữ liệu người dùng. */
export function cleanData(raw: unknown): TotrinhData {
  const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const v: Record<string, Value> = {};
  const values = source.v && typeof source.v === "object" ? source.v as Record<string, unknown> : {};
  for (const [key, value] of Object.entries(values).slice(0, 400)) {
    if (!/^[a-zA-Z0-9.]{1,40}$/.test(key)) continue;
    if (typeof value === "string") v[key] = value.slice(0, 20000);
    else if (Array.isArray(value)) v[key] = value.filter(item => typeof item === "string").slice(0, 40).map(item => (item as string).slice(0, 200));
  }
  const t: Record<string, string[][]> = {};
  const tables = source.t && typeof source.t === "object" ? source.t as Record<string, unknown> : {};
  for (const [key, rows] of Object.entries(tables).slice(0, 40)) {
    if (!/^[a-zA-Z0-9.]{1,40}$/.test(key) || !Array.isArray(rows)) continue;
    t[key] = rows.slice(0, 60).map(row => Array.isArray(row) ? row.slice(0, 12).map(cell => typeof cell === "string" ? cell.slice(0, 4000) : "") : []);
  }
  const off = Array.isArray(source.off) ? source.off.filter((item): item is string => typeof item === "string" && /^[a-z0-9]{1,20}$/.test(item)).slice(0, 20) : [];
  return { v, t, off };
}
export type Gap = { where: string; text: string };
const PLACEHOLDER = /\[[^\]]*\]|…{1,}|\.{4,}/;
/** Những chỗ còn chữ mẫu "[…]" chưa điền, để nhắc trước khi in. */
export function gaps(base: FormDef, raw: TotrinhData): Gap[] {
  const { form, data } = arrange(base, resolveLinks(base, raw));
  const out: Gap[] = [];
  const check = (where: string, value: unknown) => {
    const text = Array.isArray(value) ? value.join(" ") : String(value ?? "");
    const hit = PLACEHOLDER.exec(text);
    if (hit) out.push({ where, text: hit[0].slice(0, 80) });
  };
  check("Số tờ trình", data.v.ref);
  for (const row of form.header) for (const item of row.items) if ("key" in item && item.kind !== "radio" && item.kind !== "checks") check(row.vi, data.v[item.key]);
  for (const section of form.sections) {
    if (isHidden(section, data)) continue;
    const title = section.no && section.no !== "PL01" ? `Mục ${section.no}` : section.vi;
    for (const block of section.blocks) {
      if (!holds(data, block.when)) continue;
      if (block.t === "para") check(`${title}${block.vi ? ` · ${block.vi}` : ""}`, data.v[block.key]);
      if (block.t === "rows") for (const row of block.rows) for (const item of row.items) if ("key" in item) check(`${title} · ${row.vi}`, data.v[item.key]);
      if (block.t === "table") (data.t[block.key] || []).forEach((row, i) => check(`${title} · bảng, dòng ${i + 1}`, row));
      if (block.t === "quotes") (data.t.q || []).forEach((row, i) => check(`${title} · báo giá, dòng ${i + 1}`, row));
      if (block.t === "grid3") { (data.t.g || []).forEach((row, i) => check(`${title} · báo giá, dòng ${i + 1}`, row)); (data.t["g.head"] || []).forEach(row => check(`${title} · nhà thầu`, row)); }
      if (block.t === "deficit") check(`${title} · bảng cân đối`, [data.v["d.3l"], data.v["d.4l"], data.v["d.end"]]);
    }
  }
  return out;
}
export function subjectOf(data: TotrinhData): string {
  return str(data, "h.subject").replace(/\s+/g, " ").trim().slice(0, 300);
}

// ---------- tự điền từ thông tin dự án (đợt 1) ----------
export type Profile = {
  refCode: string; developer: string; to: string; bqlHead: string; qlvhNo: string; qlvhDate: string; ownerSigner: string;
  opsHead: string; deputy: string; tech: string; director: string;
};
export type ProfileKey = keyof Profile;
/** scope "company": dùng chung mọi dự án; "project": riêng từng dự án. */
export const PROFILE_FIELDS: { key: ProfileKey; scope: "company" | "project"; label: string; hint?: string }[] = [
  { key: "refCode", scope: "project", label: "Mã dự án trên số tờ trình", hint: "Ví dụ PRJ101. Số tờ trình sẽ là PRJ101-BMB-TT.QVH 01-12.2026." },
  { key: "to", scope: "project", label: "Kính gửi mặc định", hint: "bqt = Ban Quản trị, cdt = Chủ đầu tư" },
  { key: "developer", scope: "project", label: "Tên Chủ đầu tư" },
  { key: "ownerSigner", scope: "project", label: "Người ký phía BQT / CĐT (họ tên)" },
  { key: "bqlHead", scope: "project", label: "Trưởng Ban Quản lý Tòa nhà (họ tên)" },
  { key: "qlvhNo", scope: "project", label: "Số hợp đồng quản lý vận hành" },
  { key: "qlvhDate", scope: "project", label: "Ngày hợp đồng quản lý vận hành", hint: "dd/mm/yyyy" },
  { key: "opsHead", scope: "company", label: "Trưởng phòng Quản lý Vận hành (họ tên)" },
  { key: "deputy", scope: "company", label: "Phó Giám đốc Khối Quản lý Bất động sản (họ tên)" },
  { key: "tech", scope: "company", label: "Phó Giám đốc Khối Cơ điện – Năng lượng (họ tên)" },
  { key: "director", scope: "company", label: "Giám đốc Công ty (họ tên)" },
];
export function cleanProfile(raw: unknown, scope?: "company" | "project"): Partial<Profile> {
  const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const out: Partial<Profile> = {};
  for (const field of PROFILE_FIELDS) {
    if (scope && field.scope !== scope) continue;
    const value = source[field.key];
    if (typeof value === "string" && value.trim()) out[field.key] = value.trim().replace(/\s+/g, " ").slice(0, 160);
  }
  if (out.to && out.to !== "bqt" && out.to !== "cdt") delete out.to;
  return out;
}
const QLVH = "quản lý vận hành số [số HĐ] ngày [dd/mm/yyyy] ký giữa [Ban Quản trị / Chủ đầu tư]";
/** Điền sẵn tên, chức danh, hợp đồng QLVH… từ thông tin dự án. Chỉ thay chỗ còn trống / còn chữ mẫu. */
export function applyProfile(data: TotrinhData, profile: Partial<Profile>, projectCode: string): TotrinhData {
  const v = { ...data.v };
  const year = String(v["h.date"] || "").slice(0, 4) || String(new Date().getFullYear());
  const setIfEmpty = (key: string, value?: string) => { if (value && !str({ ...data, v }, key).trim()) v[key] = value; };
  const to = profile.to === "cdt" ? "cdt" : profile.to === "bqt" ? "bqt" : "";
  if (to && "h.to" in v) v["h.to"] = to;
  setIfEmpty("h.developer", profile.developer);
  setIfEmpty("s.headName", profile.bqlHead);
  setIfEmpty("s.opsName", profile.opsHead);
  setIfEmpty("s.deputyName", profile.deputy);
  setIfEmpty("s.techName", profile.tech);
  setIfEmpty("s.dirName", profile.director);
  setIfEmpty("s.ownerName", profile.ownerSigner);
  const party = (to || str(data, "h.to")) === "cdt" ? `Chủ đầu tư${profile.developer ? ` ${profile.developer}` : ""}` : "Ban Quản trị";
  const code = (profile.refCode || projectCode).trim();
  if (typeof v.ref === "string" && code) v.ref = v.ref.replace("[MÃ DỰ ÁN]", code);
  for (const [key, value] of Object.entries(v)) {
    if (typeof value !== "string" || !value.includes("[")) continue;
    let text = value;
    if (profile.qlvhNo || profile.qlvhDate) text = text.replaceAll(QLVH, `quản lý vận hành số ${profile.qlvhNo || "[số HĐ]"} ngày ${profile.qlvhDate || "[dd/mm/yyyy]"} ký giữa ${party}`);
    text = text.replaceAll("[Ban Quản trị / Chủ đầu tư]", party).replaceAll("[năm]", year);
    v[key] = text;
  }
  return { ...data, v };
}
/** Số tờ trình tự cấp: thay "[số TT]" bằng số thứ tự 2 chữ số. */
export function applySeq(ref: string, seq: number): string {
  return ref.replace("[số TT]", String(seq).padStart(2, "0"));
}

// ---------- chép từ tờ trình cũ ----------
export function cloneData(form: FormDef, source: TotrinhData, ctx: Ctx): TotrinhData {
  const fresh = initialData(form, ctx);
  const t = { ...source.t };
  delete t.att;
  return { v: { ...source.v, ref: fresh.v.ref, "h.date": ctx.today, "h.name": ctx.userName, "s.prepName": ctx.userName }, t, off: [...source.off] };
}

// ---------- ngân sách Hub ----------
export type BudgetLine = { code: string; name: string; fund: string; kind: string; year: string; a: number; b: number };
/** Quỹ của mã ngân sách → mẫu tờ trình phù hợp và ký hiệu quỹ trên số tờ trình. */
export function fundInfo(fund: string, kind: string): { family: Family | null; ref: string; label: string } {
  if (/DOANH THU/i.test(kind)) return { family: "02", ref: "KTSHC", label: "Doanh thu" };
  if (/bảo trì/i.test(fund)) return { family: "01B", ref: "QBT", label: "Quỹ bảo trì" };
  if (/hoàn trả/i.test(fund)) return { family: "01B", ref: "QHT", label: "Quỹ hoàn trả" };
  if (/kết dư/i.test(fund)) return { family: "01B", ref: "QKD", label: "Quỹ kết dư" };
  if (/vận hành/i.test(fund)) return { family: "01A", ref: "QVH", label: "Quỹ vận hành" };
  return { family: null, ref: "", label: fund || "Chưa rõ quỹ" };
}
/** Điền mục 4.3 (và các chỗ liên quan) từ một dòng ngân sách đã duyệt trên Hub. */
export function applyBudget(form: FormDef, data: TotrinhData, line: BudgetLine): TotrinhData {
  const v = { ...data.v };
  const info = fundInfo(line.fund, line.kind);
  v["b.code"] = line.code;
  v["b.a"] = fmt(line.a);
  if (form.full) v["b.b"] = fmt(line.b); else v["b.c"] = fmt(line.a - line.b);
  v["b.period"] = `Năm ${line.year}`;
  v["b.fund"] = line.fund;
  v["b.kind"] = line.kind;
  v["b.n.a"] = `Ngân sách ${line.year} đã duyệt trên Hub – mã ${line.code}`;
  if (form.full) v["b.n.b"] = "Chi đã duyệt và đang chờ duyệt trên Hub";
  const item = `${line.name} – mã ${line.code} – giá trị ${fmt(line.a)} VNĐ/năm (chưa VAT)`;
  for (const [key, value] of Object.entries(v)) {
    if (typeof value === "string") v[key] = value.replace("[tên hạng mục – mã … – giá trị … VNĐ/tháng (chưa VAT)]", item);
  }
  if (typeof v.ref === "string" && info.ref) v.ref = v.ref.replace("[QBT/QHT/QKD]", info.ref);
  if (form.family === "01B" && info.ref) {
    const pick = ({ QBT: "qbt", QHT: "qht", QKD: "qkd" } as Record<string, string>)[info.ref];
    if (pick) v["b.source"] = [pick];
  }
  const calc = budgetCalc({ ...data, v }, !form.full);
  if (calc.e != null) {
    if (form.family === "01A") v["b.status"] = calc.e >= 0 ? "ok" : "short";
    if (form.family === "01B") v["b.status"] = calc.e >= 0 ? "in" : "over";
  }
  return { ...data, v };
}

// ---------- điền vào chỗ trống ----------
export type Piece = { text: string; blank: boolean; n: number };
const BLANK = /\[[^\]\n]*\]/g;
/** Tách một dòng thành chữ thường và các chỗ trống "[…]" (đánh số từ 0). */
export function pieces(line: string): Piece[] {
  const out: Piece[] = [];
  let last = 0, n = 0;
  for (const hit of line.matchAll(BLANK)) {
    if (hit.index! > last) out.push({ text: line.slice(last, hit.index), blank: false, n: -1 });
    out.push({ text: hit[0], blank: true, n: n++ });
    last = hit.index! + hit[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last), blank: false, n: -1 });
  return out;
}
/** Thay chỗ trống thứ n của dòng bằng giá trị đã điền. */
export function fillBlank(line: string, n: number, value: string): string {
  let i = 0;
  return line.replace(BLANK, hit => (i++ === n ? value : hit));
}
/** Gợi ý lựa chọn khi chỗ trống dạng "[A / B / C]". */
export function blankChoices(blank: string): string[] {
  const inner = blank.slice(1, -1);
  if (!inner.includes(" / ")) return [];
  const parts = inner.split(" / ").map(part => part.trim());
  return parts.length <= 6 && parts.every(part => part && part.length <= 40 && !part.includes("…")) ? parts : [];
}

// ---------- kiểm tra trước khi trình ----------
export type Issue = { level: "error" | "warn"; text: string };
const isBlank = (text: string) => !text.trim() || PLACEHOLDER.test(text);
export function checks(form: FormDef, data: TotrinhData, extra: { files: number } = { files: 0 }): Issue[] {
  const out: Issue[] = [];
  const missing = gaps(form, data);
  if (missing.length) out.push({ level: "error", text: `Còn ${missing.length} chỗ chữ mẫu “[…]” chưa điền hoặc chưa xóa.` });
  const amount = money(data.v["h.amount"]);
  if (amount == null) out.push({ level: "error", text: "Chưa nhập Tổng giá trị trình duyệt." });
  if (!str(data, "h.date")) out.push({ level: "error", text: "Chưa có ngày trình." });
  if (!str(data, "h.subject").trim() || isBlank(str(data, "h.subject"))) out.push({ level: "error", text: "Chưa ghi rõ Về việc." });
  if (str(data, "h.priority") === "urgent" || str(data, "h.priority") === "high") {
    if (isBlank(str(data, "h.priorityWhy"))) out.push({ level: "warn", text: "Mức ưu tiên Khẩn cấp / Cao nhưng chưa ghi lý do." });
  }
  if (!form.full && amount != null && amount > 50_000_000) out.push({ level: "warn", text: `Giá trị ${fmt(amount)} VNĐ trên 50 triệu: theo Mẫu 00 thường phải dùng tờ trình đầy đủ (Kênh C).` });
  if (form.family !== "02") {
    const calc = budgetCalc(data, !form.full);
    if (amount != null && calc.d != null && str(data, "h.vat") !== "incl" && Math.round(amount) !== Math.round(calc.d)) {
      out.push({ level: "warn", text: `Tổng giá trị trình duyệt (${fmt(amount)}) khác số đề nghị (d) ở bảng ngân sách (${fmt(calc.d)}).` });
    }
    const status = str(data, "b.status");
    if (calc.e != null && calc.e < 0 && (status === "ok" || status === "in")) out.push({ level: "warn", text: `Ngân sách còn lại sau duyệt âm (${fmt(calc.e)}) nhưng mục 4.2 đang chọn “còn đủ / trong ngân sách”.` });
    if (calc.a == null) out.push({ level: "warn", text: "Bảng ngân sách chưa có (a) ngân sách được duyệt. Có thể bấm “Lấy từ ngân sách Hub”." });
  }
  const fund = str(data, "b.fund");
  if (fund) {
    const info = fundInfo(fund, str(data, "b.kind"));
    if (info.family && info.family !== form.family) out.push({ level: "warn", text: `Mã ngân sách thuộc ${info.label}: mẫu phù hợp là ${info.family}, đang dùng ${form.family}.` });
  }
  if (form.full) {
    const names = form.family === "01A" ? (data.t.q || []).map(row => row[0] || "") : form.family === "01B" ? (data.t["g.head"]?.[0] || []) : [];
    const real = names.filter(name => !isBlank(name)).length;
    if (form.family !== "02" && real < 3) out.push({ level: "warn", text: `Tờ trình đầy đủ nên có tối thiểu 03 báo giá (đang có ${real}).` });
  }
  const ticked = list(data, "a.files").length;
  if (ticked && !extra.files) out.push({ level: "warn", text: `Đã đánh dấu ${ticked} loại hồ sơ kèm theo nhưng chưa tải tệp nào lên Hub.` });
  return out;
}

// ---------- nối ô nhập với vị trí trên bản xem trước ----------
/** Khóa chung của một khối, gắn vào data-k ở cả form điền và bản xem trước. */
export function blockKey(block: Block): string | undefined {
  switch (block.t) {
    case "para": case "table": return block.key;
    case "field": return "key" in block.field ? block.field.key : undefined;
    case "quotes": return "q";
    case "grid3": return "g";
    case "budget": return "budget";
    case "deficit": return "deficit";
    case "revenue": return "revenue";
    default: return undefined;
  }
}
