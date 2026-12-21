// Email tự động của Lịch ON/OFF (Memo 5.2.2, 5.3, 6.2). Hàm thuần: chọn email cần gửi ở một nhịp kiểm tra.
// Mỗi email có một khóa; khóa đã gửi thì không gửi lại, nên nhịp chạy lặp lại hoặc chạy bù đều an toàn.
import type { ListData } from "./onoff-shared";
import { OPEN_STATUSES, addDays, roundWindow, vnClock, windowBounds, type FaultStatus } from "./onoff-ops-shared";
import { KPI_TARGETS, computeKpi, requiredSlots, type KpiFault, type KpiRun, type OnOffKpi } from "./onoff-kpi";

export type MailRecipients = { bm: string[]; security: string[]; engineer: string[]; division: string[] };
export type MailFault = KpiFault & { id: string; location?: string; description?: string; created_name?: string };
export type OutgoingMail = { key: string; kind: "daily" | "kpi" | "missed" | "fault_a" | "overdue" | "late24"; to: string[]; cc: string[]; subject: string; text: string };

export const DAILY_MINUTE = 7 * 60 + 30;
/** Không gửi bù việc quá cũ khi hệ thống vừa bật hoặc nghỉ lâu: lượt bỏ sót và phiếu mới mức A trong 12 giờ. */
export const CATCH_UP_MS = 12 * 3600000;

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
export function cleanEmails(value: unknown): string[] {
  const raw = Array.isArray(value) ? value.join(",") : typeof value === "string" ? value : "";
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase();
    if (!email) continue;
    if (!EMAIL.test(email) || email.length > 120) throw new Error(`Email không hợp lệ: ${part.trim().slice(0, 60)}`);
    if (!out.includes(email)) out.push(email);
  }
  if (out.length > 10) throw new Error("Mỗi nhóm tối đa 10 email.");
  return out;
}
export function cleanRecipients(input: unknown): MailRecipients {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return { bm: cleanEmails(raw.bm), security: cleanEmails(raw.security), engineer: cleanEmails(raw.engineer), division: cleanEmails(raw.division) };
}

const uniq = (list: string[]) => [...new Set(list)];
/** Người nhận chính trước, cc bỏ những ai đã có trong "to". */
function address(to: string[], cc: string[] = []) { const main = uniq(to); return { to: main, cc: uniq(cc).filter(email => !main.includes(email)) }; }

const dmy = (date: string) => date.split("-").reverse().join("/");
const pct = (value: number | null) => value === null ? "—" : `${Math.round(value * 1000) / 10}%`;
const vnTimeText = (iso: string) => { const c = vnClock(new Date(iso)); return `${String(Math.floor(c.minute / 60)).padStart(2, "0")}:${String(c.minute % 60).padStart(2, "0")} ${dmy(c.date)}`; };
const faultLine = (f: MailFault) => `- ${f.fault_no} · mức ${f.priority} · ${f.code} ${f.item_name}${f.location ? ` · ${f.location}` : ""} · hạn ${vnTimeText(f.due_at)}`;
const isOpen = (f: MailFault) => OPEN_STATUSES.includes(f.status as FaultStatus);
const FOOTER = "\n\n—\nEmail tự động của Demo Property Hub · Lịch ON/OFF. Mở Hub để xem chi tiết và cập nhật.";

export type MailInput = {
  project: string; projectName: string; list: ListData; effectiveFrom: string;
  /** Lượt từ đầu tháng trước đến nay (đủ cho báo cáo ngày, lượt bỏ sót và KPI tháng trước). */
  runs: KpiRun[];
  /** Phiếu còn mở, phiếu chờ xác nhận và phiếu thay đổi từ đầu tháng trước. */
  faults: MailFault[];
  recipients: MailRecipients; sent: Set<string>; now: Date;
};

export function dailyReport(input: MailInput, day: string) {
  const start = Date.parse(`${day}T00:00:00+07:00`), end = start + 86400000;
  const inDay = (iso: string | null) => !!iso && Date.parse(iso) >= start && Date.parse(iso) < end;
  const slots = requiredSlots(input.list, input.effectiveFrom, day, day, input.now);
  const runFor = (round: string) => input.runs.find(run => run.round_id === round && run.run_date === day);
  const live = input.faults.filter(f => f.status !== "cancelled");
  const created = live.filter(f => inDay(f.detected_at));
  const completed = live.filter(f => inDay(f.resolved_at));
  const overdue = live.filter(f => isOpen(f) && Date.parse(f.due_at) < input.now.getTime());
  const lines = [
    `Báo cáo Lịch ON/OFF ngày ${dmy(day)} · ${input.projectName}`, "",
    `LƯỢT KIỂM TRA (${slots.length} lượt bắt buộc)`,
    ...(slots.length ? slots.map(slot => { const run = runFor(slot.round); return `- ${slot.round} · ${slot.name}: ${run ? (run.backfill ? (run.backfill_confirmed_at ? "Cập nhật bù (đã xác nhận sự cố)" : "Cập nhật bù (chờ BQL xác nhận)") : run.timing === "on_time" ? "Đúng giờ" : "Trễ") : "BỎ SÓT"}`; }) : ["- Không có lượt bắt buộc."]),
    "", `PHIẾU MỚI (${created.length})`, ...(created.length ? created.map(faultLine) : ["- Không có."]),
    "", `PHIẾU HOÀN THÀNH (${completed.length})`, ...(completed.length ? completed.map(f => `${faultLine(f)} · ${f.timing === "late" ? "trễ hạn" : "đúng hạn"}`) : ["- Không có."]),
    "", `PHIẾU ĐANG QUÁ HẠN (${overdue.length})`, ...(overdue.length ? overdue.map(faultLine) : ["- Không có."]),
  ];
  const missed = slots.filter(slot => !runFor(slot.round)).length;
  return { subject: `[ON/OFF] ${input.projectName} · báo cáo ngày ${dmy(day)}${missed ? ` · ${missed} lượt bỏ sót` : ""}${overdue.length ? ` · ${overdue.length} phiếu quá hạn` : ""}`, text: lines.join("\n") + FOOTER };
}

export function kpiReport(projectName: string, kpi: OnOffKpi) {
  const [year, month] = kpi.month.split("-");
  const row = (label: string, value: number | null, target: number, detail: string) => `- ${label}: ${pct(value)} (chỉ tiêu ≥ ${Math.round(target * 100)}%)${value !== null && value < target ? " · KHÔNG ĐẠT" : ""}\n  ${detail}`;
  const lines = [
    `KPI Lịch ON/OFF tháng ${month}/${year} · ${projectName}`, "",
    row("Tuân thủ tuần tra", kpi.rounds.rate, KPI_TARGETS.compliance, `${kpi.rounds.onTime}/${kpi.rounds.required} lượt đúng giờ · ${kpi.rounds.late} trễ · ${kpi.rounds.missed} bỏ sót`),
    row("Xử lý đúng hạn", kpi.repairs.rate, KPI_TARGETS.onTime, `${kpi.repairs.completedOnTime} đúng hạn / (${kpi.repairs.completed} hoàn thành + ${kpi.repairs.overdue} quá hạn)`),
    row("Tự phát hiện", kpi.detection.rate, KPI_TARGETS.selfDetect, `${kpi.detection.patrol} do tuần tra · ${kpi.detection.resident} cư dân phản ánh không được chấp nhận giải trình (${kpi.detection.residentExcused} được chấp nhận)`),
    "", `Phiếu tạo trong tháng: ${kpi.faults.created} (A ${kpi.faults.byPriority.A} · B ${kpi.faults.byPriority.B} · C ${kpi.faults.byPriority.C}); còn mở: ${kpi.faults.open}.`,
  ];
  if (kpi.rounds.missedList.length) lines.push("", "Lượt bỏ sót:", ...kpi.rounds.missedList.slice(0, 60).map(slot => `- ${dmy(slot.date)} · ${slot.round} ${slot.name}`));
  lines.push("", "Trưởng phòng nhận xét và đưa vào đánh giá KPI BQL (Memo 6.2).");
  return { subject: `[ON/OFF] ${projectName} · KPI tháng ${month}/${year}`, text: lines.join("\n") + FOOTER };
}

/** Email cần gửi ở nhịp này. Bỏ qua email chưa có người nhận chính. */
export function dueMails(input: MailInput): OutgoingMail[] {
  const { project, projectName, recipients: r, now } = input;
  const clock = vnClock(now);
  const t = now.getTime();
  const out: OutgoingMail[] = [];
  const push = (mail: OutgoingMail) => { if (mail.to.length && !input.sent.has(mail.key)) out.push(mail); };

  // 07:30 hằng ngày: báo cáo ngày hôm trước cho BM, đồng gửi Khối.
  if (clock.minute >= DAILY_MINUTE) {
    const day = addDays(clock.date, -1);
    if (day >= input.effectiveFrom) push({ key: `daily:${project}:${day}`, kind: "daily", ...address(r.bm, r.division), ...dailyReport(input, day) });
    // Ngày 01 hằng tháng: KPI tháng trước gửi Khối, đồng gửi BM.
    if (clock.day === 1) {
      const month = day.slice(0, 7);
      if (`${month}-31` >= input.effectiveFrom) {
        const kpi = computeKpi({ list: input.list, effectiveFrom: input.effectiveFrom, runs: input.runs, faults: input.faults, month, now });
        push({ key: `kpi:${project}:${month}`, kind: "kpi", ...address(r.division.length ? r.division : r.bm, r.bm), ...kpiReport(projectName, kpi) });
      }
    }
  }

  // Lượt quá hạn chưa gửi: nhắc BM và Trưởng ca An ninh (Kỹ sư trưởng với lượt PM và việc định kỳ).
  for (const slot of requiredSlots(input.list, input.effectiveFrom, addDays(clock.date, -1), clock.date, now)) {
    if (input.runs.some(run => run.round_id === slot.round && run.run_date === slot.date)) continue;
    if (t - windowBounds(roundWindow(input.list, slot.round), slot.date).deadline > CATCH_UP_MS) continue;
    const technical = slot.round === "PM" || slot.round === "DK";
    push({
      key: `missed:${project}:${slot.date}:${slot.round}`, kind: "missed", ...address([...r.bm, ...(technical ? r.engineer : r.security)]),
      subject: `[ON/OFF] ${projectName} · chưa gửi lượt ${slot.round} ngày ${dmy(slot.date)}`,
      text: `Lượt ${slot.round} · ${slot.name} ngày ${dmy(slot.date)} tại ${projectName} đã quá hạn cập nhật nhưng chưa có kết quả.\n\nBM chỉ đạo thực hiện ngay và ghi lý do vào ghi chú lượt (Memo 5.2.2). Lượt gửi sau hạn được tính Trễ.` + FOOTER,
    });
  }

  for (const f of input.faults) {
    if (f.status === "cancelled") continue;
    const detected = Date.parse(f.detected_at), due = Date.parse(f.due_at);
    const detail = `${faultLine(f)}${f.description ? `\n  Mô tả: ${f.description}` : ""}\n  Nguồn: ${f.source === "resident" ? "Cư dân phản ánh" : f.source === "patrol" ? "Tuần tra" : f.source} · phát hiện ${vnTimeText(f.detected_at)}${f.created_name ? ` · ${f.created_name}` : ""}`;
    // Phiếu mức A: email ngay khi tạo (Memo 5.3).
    if (f.priority === "A" && t - detected <= CATCH_UP_MS) push({
      key: `fault_a:${f.id}`, kind: "fault_a", ...address([...r.bm, ...r.engineer]),
      subject: `[ON/OFF] ${projectName} · phiếu mức A ${f.fault_no}`,
      text: `Có phiếu hư hỏng mức A mới tại ${projectName}. Mức A phải phân công trong 1 giờ và hoàn thành trong 4 giờ (Memo 5.3, 5.3.1).\n\n${detail}` + FOOTER,
    });
    if (!isOpen(f) || due >= t) continue;
    // Quá hạn: nhắc BM, Kỹ sư trưởng; mức A đồng gửi Khối ngay.
    push({
      key: `overdue:${f.id}`, kind: "overdue", ...address([...r.bm, ...r.engineer], f.priority === "A" ? r.division : []),
      subject: `[ON/OFF] ${projectName} · phiếu ${f.fault_no} quá hạn`,
      text: `Phiếu hư hỏng đã quá hạn xử lý. Nếu không kịp, thực hiện biện pháp tạm, ghi kế hoạch và báo BM (Memo 5.3.1).\n\n${detail}` + FOOTER,
    });
    // Mức B, C trễ quá 24 giờ: đồng gửi Khối.
    if (f.priority !== "A" && t - due > 24 * 3600000) push({
      key: `late24:${f.id}`, kind: "late24", ...address([...r.bm, ...r.engineer], r.division),
      subject: `[ON/OFF] ${projectName} · phiếu ${f.fault_no} trễ hạn quá 24 giờ`,
      text: `Phiếu hư hỏng mức ${f.priority} đã trễ hạn quá 24 giờ (Memo 5.3).\n\n${detail}` + FOOTER,
    });
  }
  return out;
}
