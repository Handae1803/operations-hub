// Giờ ca tuần tra theo giờ Việt Nam (UTC+7, không đổi giờ mùa hè).
// Cùng quy tắc với hàm SQL hub_patrol_shift_window.

export const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
export const SHIFT_TOLERANCE_MIN = 30;
export const DUPLICATE_WINDOW_MIN = 2;
export const MAX_FUTURE_SKEW_MIN = 5;
export const LATE_SYNC_MIN = 10;
export const MAX_SCAN_AGE_HOURS = 24;
/** Cờ làm lượt quét không được tính vào độ phủ. */
export const INVALID_SCAN_FLAGS = ["far", "out_of_shift", "time_skew"] as const;

export const SCAN_FLAG_LABELS: Record<string, string> = {
  far: "Xa điểm",
  out_of_shift: "Ngoài giờ ca",
  time_skew: "Giờ máy sai",
  late_sync: "Gửi muộn (mất mạng)",
  manual: "Chọn tay",
};

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function vnDate(at: Date) {
  return new Date(at.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function hasShiftHours(shift: { startLabel?: string; endLabel?: string }) {
  return HHMM.test(shift.startLabel || "") && HHMM.test(shift.endLabel || "");
}

export function shiftWindow(date: string, startLabel: string, endLabel: string) {
  if (!HHMM.test(startLabel) || !HHMM.test(endLabel) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const start = Date.parse(`${date}T${startLabel}:00+07:00`);
  let end = Date.parse(`${date}T${endLabel}:00+07:00`);
  if (end <= start) end += DAY_MS;
  return { start: new Date(start), end: new Date(end) };
}

/**
 * Ngày nghiệp vụ và việc lượt quét có nằm trong giờ ca hay không.
 * Ca qua nửa đêm thuộc ngày bắt đầu ca. Ngoài khung thì lấy ngày của khung gần nhất.
 */
export function resolveShift(at: Date, shift: { startLabel: string; endLabel: string }, toleranceMin = SHIFT_TOLERANCE_MIN) {
  const today = vnDate(at);
  const tolerance = toleranceMin * 60 * 1000;
  let best: { date: string; gap: number } | null = null;
  for (const date of [addDays(today, -1), today, addDays(today, 1)]) {
    const window = shiftWindow(date, shift.startLabel, shift.endLabel);
    if (!window) return null;
    const t = at.getTime();
    if (t >= window.start.getTime() - tolerance && t <= window.end.getTime() + tolerance) return { businessDate: date, inShift: true };
    const gap = t < window.start.getTime() ? window.start.getTime() - t : t - window.end.getTime();
    if (!best || gap < best.gap) best = { date, gap };
  }
  return best ? { businessDate: best.date, inShift: false } : null;
}

export function isValidScan(flags: string[] | undefined) {
  return !(flags || []).some(flag => (INVALID_SCAN_FLAGS as readonly string[]).includes(flag));
}
