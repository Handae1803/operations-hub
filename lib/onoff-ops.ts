// Vận hành Lịch ON/OFF: gửi kết quả lượt, tạo và xử lý phiếu hư hỏng.
import { supabaseAdmin } from "./db";
import { AccessDenied, canOpenModule, hasPermission, requireModule, requirePermission } from "./permissions";
import type { HubUser } from "./types";
import { isActive, type OnOffList } from "./onoff";
import { validateList, type ListData } from "./onoff-shared";
import {
  BACKFILL_HOURS, BACKFILL_NOTE, FAULT_ACTIONS, OPEN_STATUSES, allItems, canBackfill, PERIODIC_ID, PERIODIC_LATE_DAYS, ROUNDS_WITH_PERIODIC, addDays, dueAt, itemsFor, patrolDate, raisePriority,
  roundWindow, submissionTiming, vnClock, type CheckItem, type FaultAction, type FaultSource, type FaultStatus,
} from "./onoff-ops-shared";
import { photoKeyFor } from "./field-photo";
import { computeKpi, monthRange, reminders, type KpiFault, type KpiRun, type OnOffKpi, type OnOffReminder } from "./onoff-kpi";

export type Run = { id: string; round_id: string; run_date: string; submitted_at: string; actor_name: string; timing: "on_time" | "late"; total: number; ok: number; ng: number; na: number; bulk_ok: boolean; note: string; backfill: boolean; backfill_confirmed_at: string | null; backfill_confirmed_name: string | null };
export type Fault = {
  id: string; fault_no: string; code: string; item_name: string; group_id: string; location: string; source: FaultSource; priority: "A" | "B" | "C"; description: string;
  detected_at: string; due_at: string; status: FaultStatus; department: string; assignee: string; plan: string; action_taken: string; photo_before: string | null; photo_after: string | null;
  resolved_at: string | null; timing: "on_time" | "late" | null; explanation: string; explanation_accepted: boolean | null; created_name: string; updated_at: string; updated_name: string; closed_at: string | null; closed_name: string | null;
};
export type FaultEvent = { fault_id: string; action: string; from_status: string | null; to_status: string | null; note: string; actor_name: string; at: string };
export type OpsState = { list: { id: string; version: number; effective_from: string; data: ListData } | null; runs: Run[]; faults: Fault[]; events: FaultEvent[]; can: { run: boolean; manage: boolean }; now: string };

const RUN_COLUMNS = "id,round_id,run_date,submitted_at,actor_name,timing,total,ok,ng,na,bulk_ok,note,backfill,backfill_confirmed_at,backfill_confirmed_name";
const FAULT_COLUMNS = "id,fault_no,code,item_name,group_id,location,source,priority,description,detected_at,due_at,status,department,assignee,plan,action_taken,photo_before,photo_after,resolved_at,timing,explanation,explanation_accepted,created_name,updated_at,updated_name,closed_at,closed_name";

function db() { const client = supabaseAdmin(); if (!client) throw new Error("Chưa kết nối cơ sở dữ liệu."); return client; }
const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";

async function activeList(project: string) {
  const result = await db().from("hub_onoff_lists").select("id,version,status,data,effective_from,timer_confirmed_at").eq("project_id", project).eq("status", "approved").order("version", { ascending: false }).limit(10);
  if (result.error) throw new Error("Chưa tải được danh mục đang áp dụng.");
  const row = (result.data || []).find(list => isActive(list as unknown as OnOffList));
  return row ? { id: String(row.id), version: Number(row.version), effective_from: String(row.effective_from), data: validateList(row.data) } : null;
}

const KPI_FAULT_COLUMNS = "fault_no,code,item_name,source,status,priority,detected_at,due_at,resolved_at,timing,explanation,explanation_accepted,department,updated_at";

/** KPI một tháng (Memo mục 3, 6.2): tuân thủ tuần tra, xử lý đúng hạn, tự phát hiện. */
export async function readKpi(user: HubUser, project: string, month: string): Promise<OnOffKpi | null> {
  requireModule(user, "onoff", project);
  const { first, last } = monthRange(month);
  const list = await activeList(project);
  if (!list) return null;
  const monthStart = new Date(`${first}T00:00:00+07:00`).toISOString();
  const monthEnd = new Date(`${addDays(last, 1)}T00:00:00+07:00`).toISOString();
  const [runs, faults] = await Promise.all([
    db().from("hub_onoff_runs").select("round_id,run_date,timing").eq("project_id", project).gte("run_date", first).lte("run_date", last).limit(5000),
    // Phiếu phát hiện trước cuối tháng và chưa xong trước đầu tháng: đủ cho cả ba chỉ số.
    db().from("hub_onoff_faults").select(KPI_FAULT_COLUMNS).eq("project_id", project).lt("detected_at", monthEnd).or(`resolved_at.is.null,resolved_at.gte.${monthStart}`).limit(5000),
  ]);
  if (runs.error || faults.error) throw new Error("Chưa tải được số liệu KPI.");
  return computeKpi({ list: list.data, effectiveFrom: list.effective_from, runs: (runs.data || []) as KpiRun[], faults: (faults.data || []) as KpiFault[], month, now: new Date() });
}

/** Việc ON/OFF cần nhắc cho người đang đăng nhập; rỗng nếu không mở được phân hệ hoặc chưa có danh mục. */
export async function readReminders(user: HubUser, project: string): Promise<OnOffReminder[]> {
  if (!canOpenModule(user, "onoff", project)) return [];
  try {
    const list = await activeList(project);
    if (!list) return [];
    const now = new Date();
    const today = vnClock(now).date;
    const [runs, faults] = await Promise.all([
      db().from("hub_onoff_runs").select("round_id,run_date,timing,backfill,backfill_confirmed_at").eq("project_id", project).gte("run_date", addDays(today, -2)).limit(50),
      db().from("hub_onoff_faults").select(KPI_FAULT_COLUMNS).eq("project_id", project).in("status", [...OPEN_STATUSES, "resolved"]).limit(500),
    ]);
    if (runs.error || faults.error) return [];
    return reminders({ list: list.data, effectiveFrom: list.effective_from, runs: (runs.data || []) as KpiRun[], faults: (faults.data || []) as KpiFault[], now, manage: hasPermission(user, project, "onoff.close") });
  } catch {
    return [];
  }
}

export async function readOps(user: HubUser, project: string): Promise<OpsState> {
  requireModule(user, "onoff", project);
  const now = new Date();
  const list = await activeList(project);
  const today = vnClock(now).date;
  const runs = await db().from("hub_onoff_runs").select(RUN_COLUMNS).eq("project_id", project).gte("run_date", addDays(today, -PERIODIC_LATE_DAYS - 1)).order("submitted_at", { ascending: false }).limit(60);
  const since = new Date(now.getTime() - 30 * 86400000).toISOString();
  const open = await db().from("hub_onoff_faults").select(FAULT_COLUMNS).eq("project_id", project).in("status", [...OPEN_STATUSES, "resolved"]).order("due_at", { ascending: true }).limit(300);
  const done = await db().from("hub_onoff_faults").select(FAULT_COLUMNS).eq("project_id", project).in("status", ["closed", "cancelled"]).gte("updated_at", since).order("updated_at", { ascending: false }).limit(100);
  if (runs.error || open.error || done.error) throw new Error("Chưa tải được lượt kiểm tra và phiếu hư hỏng.");
  const faults = [...(open.data || []), ...(done.data || [])] as Fault[];
  let events: FaultEvent[] = [];
  if (faults.length) {
    const log = await db().from("hub_onoff_fault_events").select("fault_id,action,from_status,to_status,note,actor_name,at").eq("project_id", project).in("fault_id", faults.slice(0, 150).map(f => f.id)).order("at", { ascending: false }).limit(600);
    if (!log.error) events = (log.data || []) as FaultEvent[];
  }
  return { list, runs: (runs.data || []) as Run[], faults, events, can: { run: hasPermission(user, project, "field.submit"), manage: hasPermission(user, project, "onoff.close") }, now: now.toISOString() };
}

async function logFault(fault: string, project: string, user: HubUser, action: string, from: string | null, to: string | null, note = "") {
  await db().from("hub_onoff_fault_events").insert({ fault_id: fault, project_id: project, action, from_status: from, to_status: to, note: note.slice(0, 1500), actor_id: user.id, actor_name: user.name });
}

async function nextFaultNo(project: string, when: Date) {
  const clock = vnClock(when);
  const prefix = `HH-${project.toUpperCase()}-${clock.date.slice(2, 4)}${clock.date.slice(5, 7)}-`;
  const result = await db().from("hub_onoff_faults").select("fault_no").eq("project_id", project).like("fault_no", `${prefix}%`).order("fault_no", { ascending: false }).limit(1);
  const last = result.data?.[0]?.fault_no ? Number(String(result.data[0].fault_no).slice(prefix.length)) : 0;
  return (offset: number) => `${prefix}${String(last + 1 + offset).padStart(3, "0")}`;
}

type NewFault = { item: CheckItem; source: FaultSource; priority: "A" | "B" | "C"; description: string; photo: string | null; runId?: string; detectedAt: Date };
async function insertFault(user: HubUser, project: string, input: NewFault): Promise<Fault> {
  const numbers = await nextFaultNo(project, input.detectedAt);
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = {
      project_id: project, fault_no: numbers(attempt), code: input.item.code, item_name: input.item.name, group_id: input.item.group, location: input.item.location,
      source: input.source, priority: input.priority, description: input.description, detected_at: input.detectedAt.toISOString(), due_at: dueAt(input.detectedAt, input.priority).toISOString(),
      status: "new", photo_before: input.photo, run_id: input.runId || null, created_by: user.id, created_name: user.name, updated_by: user.id, updated_name: user.name,
    };
    const result = await db().from("hub_onoff_faults").insert(row).select(FAULT_COLUMNS);
    if (!result.error && result.data?.length) {
      const fault = result.data[0] as Fault;
      await logFault(fault.id, project, user, "Tạo phiếu", null, "new", `${input.source === "patrol" ? "Tuần tra" : "Báo tay"}: ${input.description}`);
      return fault;
    }
    if (result.error?.code !== "23505") throw new Error("Chưa tạo được phiếu hư hỏng.");
    const open = await db().from("hub_onoff_faults").select(FAULT_COLUMNS).eq("project_id", project).eq("code", input.item.code).in("status", OPEN_STATUSES).maybeSingle();
    if (open.data) return open.data as Fault; // hạng mục đã có phiếu mở (do người khác vừa tạo)
  }
  throw new Error("Chưa cấp được mã phiếu. Vui lòng thử lại.");
}

const photoOk = (project: string, key: unknown) => typeof key === "string" && key && photoKeyFor(project, key) ? key : null;

export type RunInput = { code: string; result: "ok" | "ng" | "na"; description?: string; count?: number; photo?: string; priority?: "A" | "B" | "C" };
export async function submitRun(user: HubUser, project: string, roundId: string, date: string, results: unknown, note: unknown, bulkOk: unknown, backfill: unknown = false) {
  requireModule(user, "onoff", project);
  requirePermission(user, project, "field.submit");
  if (!ROUNDS_WITH_PERIODIC.some(round => round.id === roundId)) throw new Error("Lượt kiểm tra không hợp lệ.");
  const list = await activeList(project);
  if (!list) throw new Error("Dự án chưa có danh mục đang áp dụng.");
  const now = new Date();
  const window = roundWindow(list.data, roundId);
  const today = vnClock(now).date;
  const isBackfill = backfill === true && roundId !== PERIODIC_ID;
  const reason = text(note, 900);
  if (roundId === PERIODIC_ID) { if (date > today || date < addDays(today, -PERIODIC_LATE_DAYS)) throw new Error("Chỉ gửi việc định kỳ trong 2 ngày kể từ ngày đến hạn."); }
  else if (isBackfill) {
    if (!canBackfill(window, date, now)) throw new Error(`Chỉ cập nhật bù trong ${BACKFILL_HOURS} giờ sau hạn của lượt (Memo 5.2.3).`);
    if (!reason) throw new Error("Cập nhật bù: ghi sự cố hệ thống và lý do gửi chậm.");
  } else if (date !== patrolDate(window, now)) throw new Error("Lượt này không thuộc ngày tuần tra hiện tại.");
  const timing = isBackfill ? "late" : submissionTiming(window, date, now);
  if (timing === "too_early") throw new Error(`Chưa đến giờ lượt ${roundId}. Nhận kết quả từ 30 phút trước giờ bắt đầu.`);
  const items = itemsFor(list.data, roundId, date);
  if (!items.length) throw new Error("Lượt này không có hạng mục cần kiểm tra.");
  if (!Array.isArray(results)) throw new Error("Thiếu kết quả kiểm tra.");
  const byCode = new Map((results as RunInput[]).map(row => [String(row?.code || ""), row]));
  const clean = items.map(item => {
    const row = byCode.get(item.code);
    if (!row || !["ok", "ng", "na"].includes(row.result)) throw new Error(`${item.code}: chưa có kết quả.`);
    const description = text(row.description, 1000);
    const photo = photoOk(project, row.photo);
    if (row.result === "na" && !description) throw new Error(`${item.code}: N/A phải ghi lý do không kiểm tra được.`);
    if (row.result === "ng" && !description) throw new Error(`${item.code}: Không đạt phải mô tả hư hỏng.`);
    if (row.result === "ng" && (item.priority === "A" || item.photo) && !photo) throw new Error(`${item.code}: hạng mục ưu tiên A hoặc yêu cầu ảnh phải chụp ảnh hiện trạng.`);
    const count = Number.isInteger(row.count) && row.count! > 0 && row.count! < 10000 ? row.count! : null;
    return { item, result: row.result, description, photo, count, priority: raisePriority(item.priority, row.priority) };
  });
  const counts = { ok: clean.filter(r => r.result === "ok").length, ng: clean.filter(r => r.result === "ng").length, na: clean.filter(r => r.result === "na").length };
  const insert = await db().from("hub_onoff_runs").insert({
    project_id: project, list_id: list.id, list_version: list.version, round_id: roundId, run_date: date, actor_id: user.id, actor_name: user.name, timing,
    total: clean.length, ...counts, ok_codes: clean.filter(r => r.result === "ok").map(r => r.item.code), bulk_ok: bulkOk === true, note: isBackfill ? `${BACKFILL_NOTE}: ${reason}` : text(note, 1000), backfill: isBackfill,
  }).select(RUN_COLUMNS);
  if (insert.error || !insert.data?.length) {
    if (insert.error?.code === "23505") throw new Error(`Lượt ${roundId} ngày ${date.split("-").reverse().join("/")} đã có người gửi kết quả.`);
    throw new Error("Chưa lưu được kết quả lượt.");
  }
  const run = insert.data[0] as Run;
  const created: string[] = [], updated: string[] = [];
  const detail = [];
  for (const row of clean.filter(r => r.result !== "ok")) {
    let faultId: string | null = null;
    if (row.result === "ng") {
      const open = await db().from("hub_onoff_faults").select("id,fault_no,status").eq("project_id", project).eq("code", row.item.code).in("status", OPEN_STATUSES).maybeSingle();
      if (open.data) {
        faultId = String(open.data.id);
        await logFault(faultId, project, user, `Tuần tra ${roundId} vẫn không đạt`, null, null, row.description);
        updated.push(String(open.data.fault_no));
      } else {
        const fault = await insertFault(user, project, { item: row.item, source: "patrol", priority: row.priority, description: row.description + (row.count ? ` (số điểm hỏng: ${row.count})` : ""), photo: row.photo, runId: run.id, detectedAt: now });
        faultId = fault.id; created.push(fault.fault_no);
      }
    }
    detail.push({ run_id: run.id, project_id: project, code: row.item.code, item_name: row.item.name, result: row.result, fault_count: row.count, description: row.description, photo_key: row.photo, fault_id: faultId });
  }
  if (detail.length) await db().from("hub_onoff_results").insert(detail);
  return { run, created, updated };
}

/** BM xác nhận lượt cập nhật bù do sự cố hệ thống: lượt được tính đúng giờ (Memo 5.2.3). */
export async function confirmBackfill(user: HubUser, project: string, runId: string) {
  requireModule(user, "onoff", project);
  requirePermission(user, project, "onoff.close");
  if (!/^[0-9a-f-]{36}$/i.test(runId)) throw new Error("Mã lượt không hợp lệ.");
  const result = await db().from("hub_onoff_runs").update({ timing: "on_time", backfill_confirmed_at: new Date().toISOString(), backfill_confirmed_by: user.id, backfill_confirmed_name: user.name })
    .eq("id", runId).eq("project_id", project).eq("backfill", true).is("backfill_confirmed_at", null).select(RUN_COLUMNS);
  if (result.error) throw new Error("Chưa xác nhận được lượt cập nhật bù.");
  if (!result.data?.length) throw new Error("Lượt này không chờ xác nhận cập nhật bù hoặc đã được xác nhận.");
  return result.data[0] as Run;
}

export async function createFault(user: HubUser, project: string, input: Record<string, unknown>) {
  requireModule(user, "onoff", project);
  requirePermission(user, project, "field.submit");
  const list = await activeList(project);
  if (!list) throw new Error("Dự án chưa có danh mục đang áp dụng.");
  const code = text(input.code, 20);
  const item = allItems(list.data).find(row => row.code === code);
  if (!item) throw new Error("Chọn hạng mục thuộc danh mục đang áp dụng.");
  const source = (["resident", "bms", "maintenance", "other", "patrol"] as FaultSource[]).find(s => s === input.source) || "other";
  const description = text(input.description, 1000);
  if (!description) throw new Error("Mô tả hư hỏng.");
  const open = await db().from("hub_onoff_faults").select("fault_no").eq("project_id", project).eq("code", code).in("status", OPEN_STATUSES).maybeSingle();
  if (open.data) throw new Error(`Hạng mục ${code} đang có phiếu ${open.data.fault_no}. Ghi chú vào phiếu đó.`);
  return insertFault(user, project, { item, source, priority: raisePriority(item.priority, input.priority), description, photo: photoOk(project, input.photo), detectedAt: new Date() });
}

export async function updateFault(user: HubUser, project: string, id: string, action: FaultAction, input: Record<string, unknown>, updatedAt: string) {
  requireModule(user, "onoff", project);
  requirePermission(user, project, "field.submit");
  const spec = FAULT_ACTIONS[action];
  if (!spec) throw new Error("Thao tác không hợp lệ.");
  if (spec.manage && !hasPermission(user, project, "onoff.close")) throw new AccessDenied("Chỉ Trưởng BQL / Kỹ sư trưởng được thực hiện thao tác này.");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Mã phiếu không hợp lệ.");
  const current = await db().from("hub_onoff_faults").select(FAULT_COLUMNS).eq("project_id", project).eq("id", id).maybeSingle();
  if (current.error || !current.data) throw new Error("Không tìm thấy phiếu.");
  const fault = current.data as Fault;
  if (!(spec.from as readonly string[]).includes(fault.status)) throw new Error(`Phiếu đang ở trạng thái không cho phép "${spec.label}".`);
  const note = text(input.note, 1500);
  const now = new Date();
  const patch: Record<string, unknown> = { updated_at: now.toISOString(), updated_by: user.id, updated_name: user.name };
  if (spec.to) patch.status = spec.to;
  const priority = raisePriority(fault.priority, input.priority);
  if (priority !== fault.priority && action !== "close" && action !== "cancel") { patch.priority = priority; patch.due_at = dueAt(new Date(fault.detected_at), priority).toISOString(); }
  if (action === "assign") {
    const department = text(input.department, 60);
    if (!department) throw new Error("Chọn bộ phận xử lý.");
    patch.department = department; patch.assignee = text(input.assignee, 120);
  }
  if (action === "wait") { patch.plan = text(input.plan, 1000); if (!patch.plan) throw new Error("Ghi kế hoạch và ngày dự kiến hoàn thành (Memo 5.3.3)."); }
  if (action === "resolve") {
    const done = text(input.action_taken, 1500);
    if (!done) throw new Error("Ghi biện pháp đã xử lý.");
    const photo = photoOk(project, input.photo_after);
    if (fault.priority === "A" && !photo) throw new Error("Phiếu ưu tiên A cần ảnh sau xử lý.");
    patch.action_taken = done; patch.photo_after = photo; patch.resolved_at = now.toISOString();
    patch.timing = now.getTime() <= Date.parse(String(patch.due_at || fault.due_at)) ? "on_time" : "late";
  }
  if (action === "reopen") { if (!note) throw new Error("Ghi lý do trả lại."); patch.resolved_at = null; patch.timing = null; }
  if (action === "cancel" && !note) throw new Error("Ghi lý do hủy phiếu.");
  if (action === "close" || action === "cancel") { patch.closed_at = now.toISOString(); patch.closed_name = user.name; }
  if (action === "note" && !note) throw new Error("Nhập nội dung ghi chú.");
  if (action === "explain") { if (fault.source !== "resident") throw new Error("Chỉ phiếu cư dân phản ánh mới cần giải trình."); const explanation = text(input.explanation, 1500); if (!explanation) throw new Error("Nhập nội dung giải trình."); patch.explanation = explanation; patch.explanation_accepted = null; }
  if (action === "judge") { if (fault.source !== "resident" || !fault.explanation) throw new Error("Phiếu chưa có giải trình."); if (typeof input.accepted !== "boolean") throw new Error("Chọn chấp nhận hoặc không."); patch.explanation_accepted = input.accepted; }
  const result = await db().from("hub_onoff_faults").update(patch).eq("project_id", project).eq("id", id).eq("updated_at", updatedAt).eq("status", fault.status).select(FAULT_COLUMNS);
  if (result.error) throw new Error("Chưa cập nhật được phiếu.");
  if (!result.data?.length) throw new Error("Phiếu đã được người khác cập nhật. Tải lại trước khi tiếp tục.");
  const details = [note, action === "assign" ? `${patch.department}${patch.assignee ? " · " + patch.assignee : ""}` : "", action === "resolve" ? String(patch.action_taken) : "", action === "wait" ? String(patch.plan) : "", action === "explain" ? String(patch.explanation) : "", action === "judge" ? (input.accepted ? "Chấp nhận giải trình" : "Không chấp nhận giải trình") : "", patch.priority ? `Nâng ưu tiên lên ${patch.priority}` : ""].filter(Boolean).join(" · ");
  await logFault(id, project, user, spec.label, fault.status, spec.to, details);
  return result.data[0] as Fault;
}
