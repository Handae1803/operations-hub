// Lượt kiểm tra và phiếu hư hỏng của Lịch ON/OFF (Memo 5.2, 5.3). Dùng chung máy chủ và giao diện.
import { ONOFF_ROUNDS, ONOFF_STANDARD, effectiveRule, type ListData, type Rule } from "./onoff-shared";

export const PRIORITY_HOURS: Record<"A" | "B" | "C", number> = { A: 4, B: 24, C: 72 };
export const PERIODIC_ID = "DK";
export const PERIODIC_LATE_DAYS = 2;

export type RoundState = "upcoming" | "soon" | "open" | "grace" | "late";
export const ROUND_STATE_LABEL: Record<RoundState, string> = { upcoming: "Chưa đến giờ", soon: "Sắp đến giờ", open: "Trong khung giờ", grace: "Trong thời gian cho phép trễ", late: "Quá hạn" };

export type FaultStatus = "new" | "assigned" | "in_progress" | "waiting" | "resolved" | "closed" | "cancelled";
export const FAULT_STATUS_LABEL: Record<FaultStatus, string> = {
  new: "Mới", assigned: "Đã phân công", in_progress: "Đang xử lý", waiting: "Chờ vật tư / nhà thầu",
  resolved: "Đã xử lý – chờ BQL xác nhận", closed: "Đã đóng", cancelled: "Đã hủy",
};
export const OPEN_STATUSES: FaultStatus[] = ["new", "assigned", "in_progress", "waiting"];
export type FaultSource = "patrol" | "resident" | "bms" | "maintenance" | "other";
export const FAULT_SOURCE_LABEL: Record<FaultSource, string> = { patrol: "Tuần tra", resident: "Cư dân phản ánh", bms: "Cảnh báo BMS", maintenance: "Bảo trì", other: "Khác" };
export const DEPARTMENTS = ["Kỹ thuật", "An ninh", "Lễ tân/CSKH", "Vệ sinh", "Cảnh quan", "Nhà thầu"];

/** Thao tác trên phiếu: ai làm được và chuyển sang trạng thái nào. "manage" = Trưởng BQL / Kỹ sư trưởng. */
export const FAULT_ACTIONS = {
  assign: { label: "Phân công", from: ["new", "assigned", "in_progress", "waiting"], to: "assigned", manage: true },
  start: { label: "Bắt đầu xử lý", from: ["new", "assigned", "waiting"], to: "in_progress", manage: false },
  wait: { label: "Chờ vật tư / nhà thầu", from: ["new", "assigned", "in_progress"], to: "waiting", manage: false },
  resolve: { label: "Báo đã xử lý", from: ["new", "assigned", "in_progress", "waiting"], to: "resolved", manage: false },
  close: { label: "Xác nhận đóng", from: ["resolved"], to: "closed", manage: true },
  reopen: { label: "Trả lại xử lý tiếp", from: ["resolved"], to: "in_progress", manage: true },
  cancel: { label: "Hủy phiếu", from: ["new", "assigned", "in_progress", "waiting", "resolved"], to: "cancelled", manage: true },
  note: { label: "Ghi chú", from: ["new", "assigned", "in_progress", "waiting", "resolved"], to: null, manage: false },
  explain: { label: "Gửi giải trình", from: ["new", "assigned", "in_progress", "waiting", "resolved", "closed"], to: null, manage: false },
  judge: { label: "Quyết định giải trình", from: ["new", "assigned", "in_progress", "waiting", "resolved", "closed"], to: null, manage: true },
} as const;
export type FaultAction = keyof typeof FAULT_ACTIONS;

const VN_OFFSET = 7 * 60;
/** Giờ Việt Nam dưới dạng { ngày "YYYY-MM-DD", phút trong ngày }. */
export function vnClock(at: Date) {
  const shifted = new Date(at.getTime() + VN_OFFSET * 60000);
  return { date: shifted.toISOString().slice(0, 10), minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(), weekday: shifted.getUTCDay(), day: shifted.getUTCDate() };
}
export function addDays(date: string, days: number) { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
const toMinute = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** Mốc thời gian tuyệt đối (ms) của ngày + phút theo giờ Việt Nam. */
export function vnTime(date: string, minute: number) { return Date.parse(`${date}T00:00:00Z`) + (minute - VN_OFFSET) * 60000; }

export type Window = { start: string; end: string; grace: number };
export function windowBounds(window: Window, date: string) {
  const start = vnTime(date, toMinute(window.start));
  let end = vnTime(date, toMinute(window.end));
  if (end <= start) end += 86400000; // khung qua nửa đêm
  return { start, end, deadline: end + window.grace * 60000 };
}

/** Ngày tuần tra của lượt: trước 05:00, lượt có giờ kết thúc còn cách hơn 12 giờ tính cho hôm trước (giữ cách tính của bản gốc). */
export function patrolDate(window: Window, now: Date) {
  const clock = vnClock(now);
  const today = clock.date;
  if (clock.minute < 5 * 60 && windowBounds(window, today).end - now.getTime() > 12 * 3600000) return addDays(today, -1);
  return today;
}

export function roundState(window: Window, date: string, now: Date): RoundState {
  const { start, end, deadline } = windowBounds(window, date);
  const t = now.getTime();
  if (t < start - 30 * 60000) return "upcoming";
  if (t < start) return "soon";
  if (t <= end) return "open";
  if (t <= deadline) return "grace";
  return "late";
}

/** Cập nhật bù khi hệ thống gặp sự cố (Memo 5.2.3): trong 12 giờ sau hạn của lượt, ghi chú bắt buộc, BM xác nhận thì không tính trễ. */
export const BACKFILL_HOURS = 12;
export const BACKFILL_NOTE = "Cập nhật bù – sự cố hệ thống";
export function canBackfill(window: Window, date: string, now: Date) {
  const { deadline } = windowBounds(window, date);
  return now.getTime() > deadline && now.getTime() - deadline <= BACKFILL_HOURS * 3600000;
}

/** Đúng giờ nếu gửi trước hạn (hết khung + thời gian cho phép trễ); mở nhận sớm 30 phút trước giờ bắt đầu. */
export function submissionTiming(window: Window, date: string, now: Date): "on_time" | "late" | "too_early" {
  const state = roundState(window, date, now);
  if (state === "upcoming") return "too_early";
  return state === "late" ? "late" : "on_time";
}

export type CheckItem = { code: string; name: string; group: string; location: string; on: string; off: string; priority: "A" | "B" | "C"; photo: boolean; note: string; rule: Rule };

function checkItem(data: ListData, code: string): CheckItem | null {
  const item = ONOFF_STANDARD.items.find(row => row.code === code);
  if (item) {
    const row = data.items[code];
    return { code, name: item.name, group: item.group, location: row.location || item.location, on: row.on || item.on, off: row.off || item.off, priority: item.priority as CheckItem["priority"], photo: item.photo, note: item.note, rule: effectiveRule(item, row) };
  }
  const custom = data.custom.find(row => row.code === code);
  return custom ? { code, name: custom.name, group: custom.group, location: custom.location, on: custom.on, off: custom.off, priority: custom.priority, photo: false, note: custom.reason, rule: custom.rule } : null;
}

export function allItems(data: ListData): CheckItem[] {
  const codes = [...ONOFF_STANDARD.items.filter(item => data.items[item.code].status !== "skip").map(item => item.code), ...data.custom.map(row => row.code)];
  return codes.map(code => checkItem(data, code)!).filter(Boolean);
}

/** Hạng mục của một lượt trong ngày, hoặc của việc định kỳ đến hạn ngày đó. */
export function itemsFor(data: ListData, roundId: string, date: string): CheckItem[] {
  if (roundId === PERIODIC_ID) {
    const d = new Date(`${date}T00:00:00Z`);
    return allItems(data).filter(item => (item.rule.type === "weekly" && item.rule.weekday === d.getUTCDay()) || (item.rule.type === "monthly" && item.rule.day === d.getUTCDate()));
  }
  return allItems(data).filter(item => item.rule.type !== "weekly" && item.rule.type !== "monthly" && (item.rule.rounds || []).includes(roundId));
}

/** Khung giờ việc định kỳ: cả ngày làm việc, quá 2 ngày tính bỏ sót. */
export const PERIODIC_WINDOW: Window = { start: "08:00", end: "17:00", grace: PERIODIC_LATE_DAYS * 24 * 60 };
export function roundWindow(data: ListData, roundId: string): Window { return roundId === PERIODIC_ID ? PERIODIC_WINDOW : data.rounds[roundId]; }
export const ROUNDS_WITH_PERIODIC = [...ONOFF_ROUNDS.map(round => ({ id: round.id, name: round.name, department: round.department as string })), { id: PERIODIC_ID, name: "Việc định kỳ tuần / tháng", department: "Kỹ thuật" }];

export function dueAt(detectedAt: Date, priority: "A" | "B" | "C") { return new Date(detectedAt.getTime() + PRIORITY_HOURS[priority] * 3600000); }
export function isOverdue(fault: { status: string; due_at: string }, now: Date) { return OPEN_STATUSES.includes(fault.status as FaultStatus) && Date.parse(fault.due_at) < now.getTime(); }
export function raisePriority(current: "A" | "B" | "C", next: unknown): "A" | "B" | "C" {
  const order = { A: 0, B: 1, C: 2 } as const;
  return next === "A" || next === "B" || next === "C" ? (order[next] < order[current] ? next : current) : current;
}
export function hoursLeft(dueAtText: string, now: Date) { return Math.round((Date.parse(dueAtText) - now.getTime()) / 360000) / 10; }
