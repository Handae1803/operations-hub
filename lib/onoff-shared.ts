// Danh mục Lịch ON/OFF theo Memo …/2026/MEMO-QLBĐS và PL1.
// Dùng chung cho máy chủ và giao diện: kiểm tra dữ liệu, so với bộ chuẩn, xác định cấp duyệt (Mục 5.1.2).
import standard from "./onoff-standard.json";

export const ONOFF_STANDARD = standard;
export type StdItem = (typeof standard.items)[number];
export type RuleType = "round" | "shift" | "daily" | "weekly" | "monthly";
export type Rule = { type: RuleType; rounds?: string[]; weekday?: number; day?: number; extra?: string };

export const SAFETY_CODES: string[] = standard.items.filter(item => item.locked).map(item => item.code);
/** Lượt trong ngày theo Mục 5.2. ĐK không còn là lượt: việc tuần/tháng có lịch riêng trong quy tắc hạng mục. */
export const ONOFF_ROUNDS = [
  { id: "TT1", name: "Kiểm tra sáng", start: "05:30", end: "06:30", grace: 30, department: "An ninh" },
  { id: "TT2", name: "Kiểm tra tối", start: "18:15", end: "18:45", grace: 30, department: "An ninh" },
  { id: "TT3", name: "Kiểm tra đêm", start: "22:15", end: "23:00", grace: 30, department: "An ninh" },
  { id: "PM", name: "Kiểm tra phòng máy", start: "08:00", end: "10:00", grace: 60, department: "Kỹ thuật" },
] as const;
export const ROUND_IDS: string[] = ONOFF_ROUNDS.map(round => round.id);
/** Giờ cao điểm giá điện (Mục 5.1.4) và các hạng mục không được chạy trong khung này (PL1 sheet 4, dòng 3). */
export const PEAK = { start: 17 * 60 + 30, end: 22 * 60 + 30, label: "17:30–22:30, Thứ Hai đến Thứ Bảy" };
export const PEAK_CODES = ["CN-02", "TI-02", "CQ-09", "CQ-12"];
export const RULE_TYPES: { id: RuleType; label: string }[] = [
  { id: "round", label: "Theo lượt" }, { id: "shift", label: "Mỗi ca" }, { id: "daily", label: "Hằng ngày" },
  { id: "weekly", label: "Hằng tuần" }, { id: "monthly", label: "Hằng tháng" },
];
export const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

export type ItemStatus = "pending" | "apply" | "skip";
export type ProjectItem = {
  status: ItemStatus;
  location: string;
  /** "" = theo chuẩn; ngược lại một hoặc nhiều mốc "HH:MM", cách nhau bằng " / ". */
  on: string;
  off: string;
  /** "" = theo chuẩn; nội dung khung giảm tải của dự án. */
  dimming: string;
  dimmingOff: boolean;
  /** null = theo quy tắc chuẩn. */
  rule: Rule | null;
  reason: string;
  assignee: string;
};
export type CustomItem = { code: string; group: string; name: string; location: string; on: string; off: string; mode: string; priority: "A" | "B" | "C"; rule: Rule; reason: string };
export type RoundWindow = { start: string; end: string; grace: number };
export type ListData = { items: Record<string, ProjectItem>; custom: CustomItem[]; rounds: Record<string, RoundWindow>; note: string };

export type Level = "info" | "site" | "dept" | "division";
export const LEVEL_LABEL: Record<Exclude<Level, "info">, string> = { site: "Trưởng BQL duyệt", dept: "Trưởng phòng duyệt", division: "Văn phòng Khối duyệt" };
export type Change = { code: string; name: string; field: string; label: string; from: string; to: string; level: Level; note?: string };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
const pad = (n: number) => String(n).padStart(2, "0");
export const formatMinutes = (n: number) => `${pad(Math.floor(n / 60) % 24)}:${pad(n % 60)}`;

export function emptyList(): ListData {
  return {
    items: Object.fromEntries(standard.items.map(item => [item.code, { status: "pending", location: "", on: "", off: "", dimming: "", dimmingOff: false, rule: null, reason: "", assignee: "" } satisfies ProjectItem])),
    custom: [],
    rounds: Object.fromEntries(ONOFF_ROUNDS.map(round => [round.id, { start: round.start, end: round.end, grace: round.grace }])),
    note: "",
  };
}

/** Mùa theo PL1: T4–T9 giờ hè, T10–T3 giờ đông; đổi mùa ngày 01/4 và 01/10. */
export function seasonOf(month: number): "summer" | "winter" { return month >= 4 && month <= 9 ? "summer" : "winter"; }

/** Các mốc giờ chuẩn của một ô PL1 trong tháng đang xét; null nếu ô không phải giờ cụ thể (24/24, Auto, cảm biến…). */
export function standardSlots(text: string, month: number): number[] | null {
  const season = seasonOf(month);
  const lines = text.split("\n").map(line => line.trim()).filter(Boolean);
  let chosen = lines[0] || "";
  if (lines.length > 1) {
    const marker = season === "summer" ? /T4\s*[–-]\s*T9/ : /T10\s*[–-]\s*T3/;
    chosen = lines.find(line => marker.test(line)) || lines[0];
  }
  const head = chosen.replace(/\(.*?\)/g, "");
  if (/24\/24/.test(head)) return null;
  const times = head.match(/\b([01]\d|2[0-3]):[0-5]\d\b/g);
  return times && times.length ? times.map(minutes) : null;
}

/** Mốc giờ dự án nhập: "HH:MM" hoặc "HH:MM / HH:MM". */
export function parseSlots(text: string): number[] | null {
  const parts = text.split("/").map(part => part.trim()).filter(Boolean);
  if (!parts.length || parts.some(part => !HHMM.test(part))) return null;
  return parts.map(minutes);
}

const circular = (a: number, b: number) => { const d = Math.abs(a - b) % 1440; return Math.min(d, 1440 - d); };

/** Độ lệch lớn nhất (phút) giữa giờ dự án và giờ chuẩn; null nếu không so được. */
export function deviation(stdText: string, proposed: string, month: number): number | null {
  const base = standardSlots(stdText, month), next = parseSlots(proposed);
  if (!base || !next || base.length !== next.length) return null;
  return Math.max(...next.map((value, index) => circular(value, base[index])));
}

export function inPeak(slot: number) { return slot >= PEAK.start && slot < PEAK.end; }

export function effectiveRule(item: StdItem, row: ProjectItem): Rule { return row.rule || (item.rule as Rule); }

export function ruleLabel(rule: Rule): string {
  const rounds = (rule.rounds || []).join(", ");
  if (rule.type === "round") return `Lượt ${rounds}`;
  if (rule.type === "shift") return `Mỗi ca · ${rounds}`;
  if (rule.type === "daily") return `Hằng ngày · trong lượt ${rounds}`;
  if (rule.type === "weekly") return `Hằng tuần · ${WEEKDAYS[rule.weekday ?? 1]}`;
  return `Hằng tháng · ngày ${rule.day ?? 5}`;
}

function sameRule(a: Rule, b: Rule) {
  return a.type === b.type && (a.rounds || []).join() === (b.rounds || []).join() && (a.weekday ?? null) === (b.weekday ?? null) && (a.day ?? null) === (b.day ?? null);
}

function checkRule(rule: unknown, where: string): Rule {
  if (!rule || typeof rule !== "object") throw new Error(`${where}: thiếu quy tắc kiểm tra.`);
  const raw = rule as Rule;
  if (!RULE_TYPES.some(type => type.id === raw.type)) throw new Error(`${where}: loại quy tắc không hợp lệ.`);
  const clean: Rule = { type: raw.type };
  if (raw.type === "round" || raw.type === "shift" || raw.type === "daily") {
    const rounds = Array.isArray(raw.rounds) ? ROUND_IDS.filter(id => raw.rounds!.includes(id)) : [];
    if (!rounds.length) throw new Error(`${where}: chọn ít nhất một lượt kiểm tra.`);
    if (raw.type === "daily" && rounds.length !== 1) throw new Error(`${where}: việc hằng ngày gắn vào đúng một lượt.`);
    clean.rounds = rounds;
  }
  if (raw.type === "weekly") { if (!Number.isInteger(raw.weekday) || raw.weekday! < 0 || raw.weekday! > 6) throw new Error(`${where}: chọn thứ trong tuần.`); clean.weekday = raw.weekday; }
  if (raw.type === "monthly") { if (!Number.isInteger(raw.day) || raw.day! < 1 || raw.day! > 28) throw new Error(`${where}: chọn ngày từ 1 đến 28.`); clean.day = raw.day; }
  if (typeof raw.extra === "string" && raw.extra.trim()) clean.extra = raw.extra.trim().slice(0, 200);
  return clean;
}

const text = (value: unknown, max: number, where: string) => {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > max) throw new Error(`${where}: nội dung quá dài hoặc không hợp lệ.`);
  return value.trim();
};

/** Kiểm tra cấu trúc. Khi gửi duyệt (forSubmit) còn bắt buộc rà soát hết và ghi lý do cho mọi thay đổi. */
export function validateList(input: unknown, forSubmit = false): ListData {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Danh mục không hợp lệ.");
  const raw = input as Partial<ListData>;
  if (!raw.items || typeof raw.items !== "object" || Array.isArray(raw.items)) throw new Error("Thiếu danh sách hạng mục.");
  const clean = emptyList();
  const known = new Set(standard.items.map(item => item.code));
  if (Object.keys(raw.items).some(code => !known.has(code))) throw new Error("Có hạng mục không thuộc bộ chuẩn " + standard.version + ".");
  for (const item of standard.items) {
    const row = (raw.items as Record<string, Partial<ProjectItem>>)[item.code];
    if (!row) continue; // Mục chưa có trong bản cũ giữ trạng thái "Chưa rà soát".
    const where = item.code;
    const status = row.status === "apply" || row.status === "skip" ? row.status : "pending";
    const on = text(row.on, 40, where), off = text(row.off, 40, where);
    for (const [label, value] of [["giờ bật", on], ["giờ tắt", off]] as const) if (value && !parseSlots(value)) throw new Error(`${where}: ${label} cần dạng HH:MM, nhiều mốc cách nhau bằng " / ".`);
    if (item.locked && (on || off || row.dimmingOff)) throw new Error(`${where}: hạng mục an toàn giữ nguyên giờ và chế độ chuẩn.`);
    clean.items[item.code] = {
      status, location: text(row.location, 240, where), on, off, dimming: text(row.dimming, 300, where), dimmingOff: row.dimmingOff === true,
      rule: row.rule ? checkRule(row.rule, where) : null, reason: text(row.reason, 1200, where), assignee: text(row.assignee, 120, where),
    };
  }
  if (Array.isArray(raw.custom)) {
    if (raw.custom.length > 60) throw new Error("Tối đa 60 hạng mục riêng của dự án.");
    const groups = new Set(standard.groups.map(group => group.id));
    const codes = new Set<string>();
    clean.custom = raw.custom.map((row, index) => {
      const where = `Hạng mục riêng ${index + 1}`;
      if (!row || typeof row !== "object") throw new Error(`${where}: không hợp lệ.`);
      const group = String(row.group || "");
      if (!groups.has(group)) throw new Error(`${where}: chọn nhóm hệ thống.`);
      const code = String(row.code || "");
      if (!new RegExp(`^${group}-P\\d{2}$`).test(code) || codes.has(code)) throw new Error(`${where}: mã cần dạng ${group}-P01 và không trùng.`);
      codes.add(code);
      const name = text(row.name, 200, where);
      if (!name) throw new Error(`${where}: nhập tên hạng mục.`);
      const on = text(row.on, 40, where), off = text(row.off, 40, where);
      if ((on && !parseSlots(on)) || (off && !parseSlots(off))) throw new Error(`${where}: giờ cần dạng HH:MM.`);
      const priority = row.priority === "A" || row.priority === "C" ? row.priority : "B";
      return { code, group, name, location: text(row.location, 240, where), on, off, mode: text(row.mode, 120, where), priority, rule: checkRule(row.rule, where), reason: text(row.reason, 1200, where) };
    });
  }
  if (raw.rounds && typeof raw.rounds === "object") {
    for (const round of ONOFF_ROUNDS) {
      const row = (raw.rounds as Record<string, Partial<RoundWindow>>)[round.id];
      if (!row) continue;
      if (!HHMM.test(String(row.start)) || !HHMM.test(String(row.end)) || row.start === row.end) throw new Error(`Lượt ${round.id}: giờ bắt đầu, kết thúc cần dạng HH:MM và khác nhau.`);
      if (!Number.isInteger(row.grace) || row.grace! < 0 || row.grace! > 180) throw new Error(`Lượt ${round.id}: thời gian cho phép trễ từ 0 đến 180 phút.`);
      clean.rounds[round.id] = { start: row.start!, end: row.end!, grace: row.grace! };
    }
  }
  clean.note = text(raw.note, 2000, "Ghi chú");
  if (forSubmit) {
    const report = analyzeList(clean, new Date().getMonth() + 1);
    if (report.pending.length) throw new Error(`Còn ${report.pending.length} hạng mục chưa rà soát (ví dụ ${report.pending.slice(0, 3).join(", ")}).`);
    if (report.errors.length) throw new Error(report.errors[0]);
  }
  return clean;
}

/** So danh mục với bộ chuẩn: thay đổi nào, ai duyệt, cảnh báo gì. */
export function analyzeList(data: ListData, month: number) {
  const changes: Change[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const pending: string[] = [];
  let applied = 0, skipped = 0;
  for (const item of standard.items) {
    const row = data.items[item.code];
    if (row.status === "pending") { pending.push(item.code); continue; }
    const add = (field: string, label: string, from: string, to: string, level: Level, note?: string) => changes.push({ code: item.code, name: item.name, field, label, from, to, level, note });
    if (row.status === "skip") {
      skipped++;
      add("status", "Không áp dụng", "Áp dụng", "Không áp dụng", item.locked ? "division" : "dept", item.locked ? "Hạng mục an toàn: chỉ bỏ khi dự án không có thiết bị." : undefined);
      if (!row.reason) errors.push(`${item.code}: ghi lý do không áp dụng.`);
      continue;
    }
    applied++;
    for (const [field, label, stdText] of [["on", "Giờ bật", item.on], ["off", "Giờ tắt", item.off]] as const) {
      const value = row[field];
      if (!value) continue;
      const dev = deviation(stdText, value, month);
      const level: Level = dev !== null && dev <= 30 ? "site" : "dept";
      add(field, label, stdText.replace(/\n/g, " · "), value, level, dev === null ? "Giờ chuẩn không phải mốc cố định hoặc khác số mốc." : `Lệch ${dev} phút so với chuẩn.`);
      if (PEAK_CODES.includes(item.code) && (parseSlots(value) || []).some(inPeak)) warnings.push(`${item.code}: giờ ${value} rơi vào giờ cao điểm ${PEAK.label}.`);
    }
    if (row.dimmingOff) add("dimming", "Bỏ khung giảm tải", item.saving, "Không giảm tải", "dept");
    else if (row.dimming && row.dimming !== item.saving) add("dimming", "Khung giảm tải", item.saving, row.dimming, "site");
    if (row.rule && !sameRule(row.rule, item.rule as Rule)) add("rule", "Quy tắc kiểm tra", ruleLabel(item.rule as Rule), ruleLabel(row.rule), item.locked ? "dept" : "site");
    if (row.location) add("location", "Vị trí thực tế", item.location, row.location, "info");
    if (row.assignee) add("assignee", "Người phụ trách", item.operator, row.assignee, "info");
    if (changes.some(change => change.code === item.code && change.level !== "info") && !row.reason) errors.push(`${item.code}: ghi lý do điều chỉnh.`);
  }
  for (const row of data.custom) {
    changes.push({ code: row.code, name: row.name, field: "custom", label: "Hạng mục riêng của dự án", from: "—", to: `${row.name} · ${ruleLabel(row.rule)}`, level: "dept" });
    applied++;
    if (!row.reason) errors.push(`${row.code}: ghi lý do bổ sung hạng mục.`);
  }
  for (const round of ONOFF_ROUNDS) {
    const row = data.rounds[round.id];
    const shift = Math.max(circular(minutes(row.start), minutes(round.start)), circular(minutes(row.end), minutes(round.end)));
    if (row.start !== round.start || row.end !== round.end) changes.push({ code: round.id, name: round.name, field: "window", label: "Khung giờ lượt", from: `${round.start}–${round.end}`, to: `${row.start}–${row.end}`, level: shift <= 30 ? "site" : "dept", note: `Lệch ${shift} phút.` });
    if (row.grace !== round.grace) changes.push({ code: round.id, name: round.name, field: "grace", label: "Cho phép trễ", from: `${round.grace} phút`, to: `${row.grace} phút`, level: "site" });
  }
  const levels = { site: changes.some(c => c.level === "site"), dept: true, division: changes.some(c => c.level === "division") };
  return { changes, errors, warnings, pending, applied, skipped, reviewed: standard.items.length - pending.length, levels };
}

/** Danh sách hạng mục kiểm tra trong một lượt theo danh mục (dùng cho xem trước và giai đoạn 2). */
export function itemsForRound(data: ListData, roundId: string) {
  const fromStandard = standard.items.filter(item => {
    const row = data.items[item.code];
    if (row.status === "skip") return false;
    const rule = effectiveRule(item, row);
    return (rule.rounds || []).includes(roundId) && rule.type !== "weekly" && rule.type !== "monthly";
  }).map(item => ({ code: item.code, name: item.name, priority: item.priority }));
  const custom = data.custom.filter(row => (row.rule.rounds || []).includes(roundId)).map(row => ({ code: row.code, name: row.name, priority: row.priority }));
  return [...fromStandard, ...custom];
}

/** Bảng cài timer/BMS theo danh mục đã duyệt, giờ chuẩn theo mùa của tháng đang xét. */
export function timerRows(data: ListData, month: number) {
  const rows = standard.items.filter(item => data.items[item.code].status !== "skip").map(item => {
    const row = data.items[item.code];
    const pick = (value: string, stdText: string) => value || (standardSlots(stdText, month) ? standardSlots(stdText, month)!.map(formatMinutes).join(" / ") : stdText.replace(/\n/g, " · "));
    return { code: item.code, group: item.group, name: item.name, location: row.location || item.location, on: pick(row.on, item.on), off: pick(row.off, item.off), adjusted: !!(row.on || row.off), dimming: row.dimmingOff ? "Không giảm tải" : row.dimming || item.saving, mode: item.mode, settings: item.settings, operator: row.assignee || item.operator, rule: ruleLabel(effectiveRule(item, row)), locked: item.locked };
  });
  const custom = data.custom.map(row => ({ code: row.code, group: row.group, name: row.name, location: row.location, on: row.on || "—", off: row.off || "—", adjusted: true, dimming: "—", mode: row.mode, settings: "", operator: "", rule: ruleLabel(row.rule), locked: false }));
  return [...rows, ...custom];
}

export function onOffSearch(value: string) { return value.toLocaleLowerCase("vi").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d"); }
