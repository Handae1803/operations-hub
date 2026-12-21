// KPI tháng và việc cần nhắc của Lịch ON/OFF (Memo mục 3, 5.2.2, 5.3, 6.2). Hàm thuần: dùng chung máy chủ, giao diện và test.
import type { ListData } from "./onoff-shared";
import { OPEN_STATUSES, ROUNDS_WITH_PERIODIC, addDays, itemsFor, roundState, roundWindow, vnClock, type FaultStatus } from "./onoff-ops-shared";

export const KPI_TARGETS = { compliance: 0.95, onTime: 0.95, selfDetect: 0.9 } as const;

export type KpiRun = { round_id: string; run_date: string; timing: "on_time" | "late"; backfill?: boolean; backfill_confirmed_at?: string | null };
export type KpiFault = {
  fault_no: string; code: string; item_name: string; source: string; status: FaultStatus | string; priority: "A" | "B" | "C" | string;
  detected_at: string; due_at: string; resolved_at: string | null; timing: "on_time" | "late" | null; explanation: string; explanation_accepted: boolean | null;
  department?: string; updated_at?: string;
};
export type RoundSlot = { date: string; round: string; name: string };

const rate = (part: number, whole: number) => whole > 0 ? part / whole : null;

/** Ngày đầu, ngày cuối của tháng "YYYY-MM". */
export function monthRange(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Tháng không hợp lệ.");
  const first = `${month}-01`;
  let last = addDays(first, 27);
  while (addDays(last, 1).slice(0, 7) === month) last = addDays(last, 1);
  return { first, last };
}

/**
 * Lượt bắt buộc trong khoảng ngày: lượt có hạng mục trong danh mục, từ ngày hiệu lực,
 * và đã qua hạn cập nhật (lượt chưa tới hạn không tính là bỏ sót).
 */
export function requiredSlots(list: ListData, effectiveFrom: string, from: string, to: string, now: Date): RoundSlot[] {
  const slots: RoundSlot[] = [];
  for (let date = from < effectiveFrom ? effectiveFrom : from; date <= to; date = addDays(date, 1)) {
    for (const round of ROUNDS_WITH_PERIODIC) {
      if (!itemsFor(list, round.id, date).length) continue;
      if (roundState(roundWindow(list, round.id), date, now) !== "late") continue;
      slots.push({ date, round: round.id, name: round.name });
    }
  }
  return slots;
}

export type OnOffKpi = {
  month: string;
  rounds: { required: number; onTime: number; late: number; missed: number; rate: number | null; missedList: RoundSlot[]; lateList: RoundSlot[] };
  repairs: { completed: number; completedOnTime: number; overdue: number; rate: number | null };
  detection: { patrol: number; resident: number; residentExcused: number; rate: number | null };
  faults: { created: number; byPriority: Record<"A" | "B" | "C", number>; open: number };
};

/** KPI tháng theo định nghĩa của Memo mục 3. */
export function computeKpi(input: { list: ListData; effectiveFrom: string; runs: KpiRun[]; faults: KpiFault[]; month: string; now: Date }): OnOffKpi {
  const { first, last } = monthRange(input.month);
  const today = vnClock(input.now).date;
  const slots = first > today ? [] : requiredSlots(input.list, input.effectiveFrom, first, last < today ? last : today, input.now);
  const runFor = (slot: RoundSlot) => input.runs.find(run => run.round_id === slot.round && run.run_date === slot.date);
  const onTime = slots.filter(slot => runFor(slot)?.timing === "on_time");
  const lateList = slots.filter(slot => runFor(slot)?.timing === "late");
  const missedList = slots.filter(slot => !runFor(slot));

  // Tỷ lệ xử lý đúng hạn = phiếu báo hoàn thành đúng hạn / (phiếu đã hoàn thành + phiếu đang quá hạn).
  const monthStart = Date.parse(`${first}T00:00:00+07:00`);
  const monthEnd = Date.parse(`${addDays(last, 1)}T00:00:00+07:00`);
  const cutoff = Math.min(monthEnd, input.now.getTime());
  const live = input.faults.filter(f => f.status !== "cancelled");
  const completed = live.filter(f => f.resolved_at && Date.parse(f.resolved_at) >= monthStart && Date.parse(f.resolved_at) < monthEnd);
  const overdue = live.filter(f => Date.parse(f.due_at) < cutoff && Date.parse(f.detected_at) < monthEnd && (!f.resolved_at || Date.parse(f.resolved_at) > cutoff));

  // Tỷ lệ tự phát hiện = phiếu do tuần tra / (tuần tra + cư dân phản ánh không được chấp nhận giải trình).
  const created = live.filter(f => Date.parse(f.detected_at) >= monthStart && Date.parse(f.detected_at) < monthEnd);
  const patrol = created.filter(f => f.source === "patrol").length;
  const residentAll = created.filter(f => f.source === "resident");
  const residentExcused = residentAll.filter(f => f.explanation_accepted === true).length;
  const resident = residentAll.length - residentExcused;
  const byPriority = { A: 0, B: 0, C: 0 };
  for (const f of created) if (f.priority === "A" || f.priority === "B" || f.priority === "C") byPriority[f.priority] += 1;

  return {
    month: input.month,
    rounds: { required: slots.length, onTime: onTime.length, late: lateList.length, missed: missedList.length, rate: rate(onTime.length, slots.length), missedList, lateList },
    repairs: { completed: completed.length, completedOnTime: completed.filter(f => f.timing === "on_time").length, overdue: overdue.length, rate: rate(completed.filter(f => f.timing === "on_time").length, completed.length + overdue.length) },
    detection: { patrol, resident, residentExcused, rate: rate(patrol, patrol + resident) },
    faults: { created: created.length, byPriority, open: live.filter(f => OPEN_STATUSES.includes(f.status as FaultStatus)).length },
  };
}

export type OnOffReminder = { kind: "round" | "overdue" | "unassigned" | "close" | "explain" | "backfill"; urgent: boolean; title: string; detail: string };

/**
 * Việc cần nhắc ngay (thay cho email nhắc của bản Google Sheets): lượt quá hạn chưa gửi hôm nay và hôm qua,
 * phiếu quá hạn, phiếu mức A chưa phân công sau 1 giờ; với Trưởng BQL thêm phiếu chờ xác nhận quá 24 giờ và giải trình chờ quyết định.
 */
export function reminders(input: { list: ListData; effectiveFrom: string; runs: KpiRun[]; faults: KpiFault[]; now: Date; manage: boolean }): OnOffReminder[] {
  const today = vnClock(input.now).date;
  const slots = requiredSlots(input.list, input.effectiveFrom, addDays(today, -1), today, input.now)
    .filter(slot => !input.runs.some(run => run.round_id === slot.round && run.run_date === slot.date));
  const out: OnOffReminder[] = slots.map(slot => ({
    kind: "round", urgent: true,
    title: `Chưa gửi lượt ${slot.round} · ${slot.name}`,
    detail: `Ngày ${slot.date.split("-").reverse().join("/")} đã quá hạn cập nhật. Thực hiện ngay và ghi lý do (Memo 5.2.2).`,
  }));
  const t = input.now.getTime();
  const open = input.faults.filter(f => OPEN_STATUSES.includes(f.status as FaultStatus));
  for (const f of open.filter(f => Date.parse(f.due_at) < t)) {
    const hours = Math.round((t - Date.parse(f.due_at)) / 3600000);
    out.push({ kind: "overdue", urgent: true, title: `Phiếu ${f.fault_no} quá hạn${hours >= 1 ? ` ${hours} giờ` : ""}`, detail: `Mức ${f.priority} · ${f.code} ${f.item_name}` });
  }
  for (const f of open.filter(f => f.priority === "A" && f.status === "new" && t - Date.parse(f.detected_at) > 3600000 && Date.parse(f.due_at) >= t)) {
    out.push({ kind: "unassigned", urgent: true, title: `Phiếu mức A ${f.fault_no} chưa phân công`, detail: `${f.code} ${f.item_name} · mức A phải phân công trong 1 giờ (Memo 5.3.1).` });
  }
  if (input.manage) {
    for (const f of input.faults.filter(f => f.status === "resolved" && f.resolved_at && t - Date.parse(f.resolved_at) > 24 * 3600000)) {
      out.push({ kind: "close", urgent: false, title: `Phiếu ${f.fault_no} chờ BQL xác nhận quá 24 giờ`, detail: `${f.code} ${f.item_name}` });
    }
    for (const run of input.runs.filter(run => run.backfill && !run.backfill_confirmed_at)) {
      out.push({ kind: "backfill", urgent: false, title: `Lượt ${run.round_id} ngày ${run.run_date.split("-").reverse().join("/")} cập nhật bù chờ xác nhận`, detail: "Xác nhận sự cố hệ thống để lượt không bị tính trễ (Memo 5.2.3)." });
    }
    for (const f of input.faults.filter(f => f.source === "resident" && f.explanation && f.explanation_accepted === null && f.status !== "cancelled")) {
      out.push({ kind: "explain", urgent: false, title: `Phiếu ${f.fault_no} có giải trình chờ quyết định`, detail: `${f.code} ${f.item_name}` });
    }
  }
  return out;
}
