import { isSystemAdmin } from "./role-levels";
// Quy trình danh mục Lịch ON/OFF: soạn → gửi duyệt → duyệt theo phân cấp → cài timer → áp dụng.
import { supabaseAdmin } from "./db";
import { AccessDenied, hasPermission, requireModule, requirePermission } from "./permissions";
import type { HubUser } from "./types";
import { ONOFF_STANDARD, analyzeList, emptyList, validateList, type ListData } from "./onoff-shared";

export type ListStatus = "draft" | "submitted" | "returned" | "approved" | "superseded";
export type OnOffList = {
  id: string; project_id: string; version: number; standard_version: string; status: ListStatus; data: ListData;
  needs_site: boolean; needs_division: boolean;
  created_at: string; created_name: string; updated_at: string; updated_name: string;
  submitted_at: string | null; submitted_by: string | null; submitted_name: string | null;
  site_approved_at: string | null; site_approved_name: string | null;
  dept_approved_at: string | null; dept_approved_name: string | null;
  division_approved_at: string | null; division_approved_name: string | null;
  returned_at: string | null; returned_name: string | null; returned_reason: string | null;
  effective_from: string | null; timer_confirmed_at: string | null; timer_confirmed_name: string | null; timer_note: string | null;
};
export type OnOffEvent = { action: string; actor_name: string; note: string; at: string };
/** current: bản đang áp dụng; upcoming: bản đã duyệt mới hơn, chờ cài timer hoặc chờ ngày hiệu lực. */
export type OnOffState = { open: OnOffList | null; current: OnOffList | null; upcoming: OnOffList | null; history: OnOffList[]; events: OnOffEvent[]; can: OnOffAbilities; today: string };
export type OnOffAbilities = { propose: boolean; approveSite: boolean; approveDept: boolean; approveDivision: boolean; timer: boolean };

const COLUMNS = "id,project_id,version,standard_version,status,data,needs_site,needs_division,created_at,created_name,updated_at,updated_name,submitted_at,submitted_by,submitted_name,site_approved_at,site_approved_name,dept_approved_at,dept_approved_name,division_approved_at,division_approved_name,returned_at,returned_name,returned_reason,effective_from,timer_confirmed_at,timer_confirmed_name,timer_note";

function db() { const client = supabaseAdmin(); if (!client) throw new Error("Chưa kết nối cơ sở dữ liệu."); return client; }
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

export function abilities(user: HubUser, project: string): OnOffAbilities {
  return {
    propose: hasPermission(user, project, "onoff.propose"),
    approveSite: hasPermission(user, project, "onoff.approve.site"),
    approveDept: hasPermission(user, project, "onoff.approve.dept"),
    approveDivision: hasPermission(user, project, "onoff.approve.division"),
    timer: hasPermission(user, project, "onoff.timer"),
  };
}

function normalize(row: Record<string, unknown>): OnOffList {
  return { ...(row as unknown as OnOffList), data: validateList(row.data) };
}

/** Bản đang áp dụng: bản đã duyệt mới nhất, đã xác nhận cài timer và đến ngày hiệu lực. */
export function isActive(row: OnOffList, day = today()) {
  return row.status === "approved" && !!row.timer_confirmed_at && !!row.effective_from && row.effective_from <= day;
}

export async function readOnOff(user: HubUser, project: string): Promise<OnOffState> {
  requireModule(user, "onoff", project);
  const result = await db().from("hub_onoff_lists").select(COLUMNS).eq("project_id", project).order("version", { ascending: false }).limit(30);
  if (result.error) throw new Error("Chưa tải được danh mục Lịch ON/OFF.");
  const rows = (result.data || []).map(row => normalize(row as Record<string, unknown>));
  const open = rows.find(row => row.status === "draft" || row.status === "submitted" || row.status === "returned") || null;
  const approved = rows.filter(row => row.status === "approved");
  const current = approved.find(row => isActive(row)) || null;
  const upcoming = approved.find(row => !isActive(row) && (!current || row.version > current.version)) || null;
  let events: OnOffEvent[] = [];
  const focus = open || upcoming || current;
  if (focus) {
    const log = await db().from("hub_onoff_list_events").select("action,actor_name,note,at").eq("project_id", project).eq("list_id", focus.id).order("at", { ascending: false }).limit(40);
    if (!log.error) events = (log.data || []) as OnOffEvent[];
  }
  return { open, current, upcoming, history: rows, events, can: abilities(user, project), today: today() };
}

async function log(list: string, project: string, user: HubUser, action: string, note = "") {
  await db().from("hub_onoff_list_events").insert({ list_id: list, project_id: project, action, actor_id: user.id, actor_name: user.name, note: note.slice(0, 1200) });
}

async function load(project: string, id: string): Promise<OnOffList> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Mã danh mục không hợp lệ.");
  const result = await db().from("hub_onoff_lists").select(COLUMNS).eq("project_id", project).eq("id", id).maybeSingle();
  if (result.error || !result.data) throw new Error("Không tìm thấy danh mục.");
  return normalize(result.data as Record<string, unknown>);
}

/** Cập nhật có điều kiện: chỉ thành công nếu bản ghi còn đúng trạng thái và thời điểm sửa mà người dùng đang xem. */
async function guardedUpdate(project: string, id: string, expect: { status: ListStatus[]; updatedAt?: string }, patch: Record<string, unknown>) {
  let query = db().from("hub_onoff_lists").update({ ...patch }).eq("project_id", project).eq("id", id).in("status", expect.status);
  if (expect.updatedAt) query = query.eq("updated_at", expect.updatedAt);
  const result = await query.select(COLUMNS);
  if (result.error) throw new Error("Chưa lưu được danh mục.");
  if (!result.data?.length) throw new Error("Danh mục đã được người khác thay đổi. Tải lại trước khi tiếp tục.");
  return normalize(result.data[0] as Record<string, unknown>);
}

const stamp = (user: HubUser) => ({ updated_at: new Date().toISOString(), updated_by: user.id, updated_name: user.name });

/** Lưu bản soạn. Chưa có bản mở thì tạo phiên bản mới, sao từ bản đang áp dụng nếu có. */
export async function saveDraft(user: HubUser, project: string, raw: unknown, id: unknown, updatedAt: unknown): Promise<OnOffList> {
  requireModule(user, "onoff", project);
  requirePermission(user, project, "onoff.propose");
  const data = validateList(raw);
  if (typeof id === "string" && id) {
    const saved = await guardedUpdate(project, id, { status: ["draft", "returned"], updatedAt: String(updatedAt || "") }, { data, status: "draft", ...stamp(user) });
    return saved;
  }
  const latest = await db().from("hub_onoff_lists").select("version").eq("project_id", project).order("version", { ascending: false }).limit(1);
  if (latest.error) throw new Error("Chưa tạo được phiên bản mới.");
  const version = ((latest.data?.[0]?.version as number) || 0) + 1;
  const insert = await db().from("hub_onoff_lists").insert({
    project_id: project, version, standard_version: ONOFF_STANDARD.version, standard_hash: ONOFF_STANDARD.sha256, status: "draft", data,
    created_by: user.id, created_name: user.name, updated_by: user.id, updated_name: user.name,
  }).select(COLUMNS);
  if (insert.error || !insert.data?.length) {
    if (insert.error?.code === "23505") throw new Error("Dự án đã có một bản đang soạn hoặc chờ duyệt. Tải lại để mở bản đó.");
    throw new Error("Chưa tạo được phiên bản mới.");
  }
  const created = normalize(insert.data[0] as Record<string, unknown>);
  await log(created.id, project, user, "Tạo phiên bản", `Phiên bản ${version}`);
  return created;
}

export async function submitList(user: HubUser, project: string, id: string, updatedAt: string): Promise<OnOffList> {
  requireModule(user, "onoff", project);
  requirePermission(user, project, "onoff.propose");
  const list = await load(project, id);
  const data = validateList(list.data, true);
  const report = analyzeList(data, Number(today().slice(5, 7)));
  const saved = await guardedUpdate(project, id, { status: ["draft", "returned"], updatedAt }, {
    status: "submitted", analysis: { changes: report.changes, warnings: report.warnings, applied: report.applied, skipped: report.skipped },
    needs_site: report.levels.site, needs_division: report.levels.division,
    submitted_at: new Date().toISOString(), submitted_by: user.id, submitted_name: user.name,
    site_approved_at: null, site_approved_by: null, site_approved_name: null, dept_approved_at: null, dept_approved_by: null, dept_approved_name: null,
    division_approved_at: null, division_approved_by: null, division_approved_name: null, returned_reason: null, ...stamp(user),
  });
  await log(id, project, user, "Gửi duyệt", `${report.changes.filter(c => c.level !== "info").length} thay đổi cần duyệt${report.warnings.length ? `; ${report.warnings.length} cảnh báo giờ cao điểm` : ""}`);
  return saved;
}

export type ApprovalLevel = "site" | "dept" | "division";
const LEVEL_PERMISSION: Record<ApprovalLevel, string> = { site: "onoff.approve.site", dept: "onoff.approve.dept", division: "onoff.approve.division" };

export async function approveList(user: HubUser, project: string, id: string, level: ApprovalLevel, updatedAt: string, effectiveFrom: unknown): Promise<OnOffList> {
  requireModule(user, "onoff", project);
  if (!LEVEL_PERMISSION[level]) throw new Error("Cấp duyệt không hợp lệ.");
  // Trưởng phòng được duyệt thay phần của Trưởng BQL khi dự án không có người duyệt cấp BQL riêng.
  if (!hasPermission(user, project, LEVEL_PERMISSION[level]) && !(level === "site" && hasPermission(user, project, LEVEL_PERMISSION.dept))) throw new AccessDenied();
  const list = await load(project, id);
  if (list.status !== "submitted") throw new Error("Danh mục không ở trạng thái chờ duyệt.");
  if (level === "site" && !list.needs_site) throw new Error("Bản này không có thay đổi cần Trưởng BQL duyệt.");
  if (level === "division" && !list.needs_division) throw new Error("Bản này không có thay đổi cần Văn phòng Khối duyệt.");
  if (list[`${level}_approved_at`]) throw new Error("Cấp này đã duyệt.");
  // Tách bạch người đề xuất và người duyệt (so theo mã tài khoản, không theo tên).
  if (list.submitted_by === user.id && !isSystemAdmin(user)) throw new AccessDenied("Người gửi duyệt không tự duyệt bản của mình.");
  const now = new Date().toISOString();
  const done = { site: level === "site" || !list.needs_site || !!list.site_approved_at, dept: level === "dept" || !!list.dept_approved_at, division: level === "division" || !list.needs_division || !!list.division_approved_at };
  const complete = done.site && done.dept && done.division;
  let effective = list.effective_from;
  if (level === "dept") {
    const value = typeof effectiveFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom) ? effectiveFrom : today();
    if (value < today()) throw new Error("Ngày hiệu lực không được trước hôm nay.");
    effective = value;
  }
  const saved = await guardedUpdate(project, id, { status: ["submitted"], updatedAt }, {
    [`${level}_approved_at`]: now, [`${level}_approved_by`]: user.id, [`${level}_approved_name`]: user.name,
    effective_from: effective, ...(complete ? { status: "approved" } : {}), ...stamp(user),
  });
  await log(id, project, user, level === "site" ? "Trưởng BQL duyệt" : level === "dept" ? "Trưởng phòng duyệt" : "Văn phòng Khối duyệt", complete ? `Đã duyệt đủ; hiệu lực từ ${effective}` : "");
  return saved;
}

export async function returnList(user: HubUser, project: string, id: string, updatedAt: string, reason: unknown): Promise<OnOffList> {
  requireModule(user, "onoff", project);
  const can = abilities(user, project);
  if (!can.approveSite && !can.approveDept && !can.approveDivision) throw new AccessDenied();
  const note = typeof reason === "string" ? reason.trim().slice(0, 1200) : "";
  if (!note) throw new Error("Ghi lý do trả lại để người soạn biết cần sửa gì.");
  const saved = await guardedUpdate(project, id, { status: ["submitted"], updatedAt }, { status: "returned", returned_at: new Date().toISOString(), returned_by: user.id, returned_name: user.name, returned_reason: note, ...stamp(user) });
  await log(id, project, user, "Trả lại", note);
  return saved;
}

export async function confirmTimer(user: HubUser, project: string, id: string, updatedAt: string, note: unknown): Promise<OnOffList> {
  requireModule(user, "onoff", project);
  requirePermission(user, project, "onoff.timer");
  const text = typeof note === "string" ? note.trim().slice(0, 1200) : "";
  if (!text) throw new Error("Ghi số biên bản đối chiếu hoặc nội dung đã cài đặt.");
  const saved = await guardedUpdate(project, id, { status: ["approved"], updatedAt }, { timer_confirmed_at: new Date().toISOString(), timer_confirmed_by: user.id, timer_confirmed_name: user.name, timer_note: text, ...stamp(user) });
  await log(id, project, user, "Xác nhận cài timer/BMS", text);
  return saved;
}

/** Bỏ bản đang soạn (chưa gửi duyệt). */
export async function discardDraft(user: HubUser, project: string, id: string, updatedAt: string): Promise<void> {
  requireModule(user, "onoff", project);
  requirePermission(user, project, "onoff.propose");
  const result = await db().from("hub_onoff_lists").delete().eq("project_id", project).eq("id", id).in("status", ["draft", "returned"]).eq("updated_at", updatedAt).select("id");
  if (result.error) throw new Error("Chưa bỏ được bản soạn.");
  if (!result.data?.length) throw new Error("Bản soạn đã thay đổi hoặc đã được gửi duyệt. Tải lại trang.");
}

export function startingData(state: OnOffState): ListData { return state.open?.data || state.upcoming?.data || state.current?.data || emptyList(); }
