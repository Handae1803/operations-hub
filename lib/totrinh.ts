import type { HubUser } from "./types";
import { supabaseAdmin } from "./db";
import { AccessDenied, canApprovePlan, hasCode, hasPermission, requirePermission } from "./permissions";
import { applySeq, cleanData, cleanProfile, isFormCode, money, str, subjectOf, type BudgetLine, type FormCode, type Profile, type TotrinhData } from "./totrinh-forms";
import { findProject } from "./projects";

export type TotrinhSummary = {
  id: string; projectId: string; formCode: FormCode; refNo: string; subject: string; amount: number | null;
  status: TotrinhStatus; urgent: boolean; createdBy: string; createdName: string; createdAt: string; updatedName: string; updatedAt: string;
  reviewedName: string; reviewedAt: string; reviewNote: string;
};
/** draft: nháp · done: đã trình, chờ duyệt · approved: đã duyệt · rejected: trả lại để sửa. */
export type TotrinhStatus = "draft" | "done" | "approved" | "rejected";
export type TotrinhRights = { canEdit: boolean; canApprove: boolean; canDelete: boolean; canWithdraw: boolean };
export type Totrinh = TotrinhSummary & { data: TotrinhData };

type Row = Record<string, unknown>;
const COLUMNS = "id,project_id,form_code,ref_no,subject,amount,status,urgent,created_by,created_name,created_at,updated_name,updated_at,reviewed_name,reviewed_at,review_note";
const STATUSES: TotrinhStatus[] = ["draft", "done", "approved", "rejected"];

function db() {
  const client = supabaseAdmin();
  if (!client) throw new Error("Chưa kết nối cơ sở dữ liệu.");
  return client;
}
function summary(r: Row): TotrinhSummary {
  return {
    id: String(r.id), projectId: String(r.project_id), formCode: String(r.form_code) as FormCode, refNo: String(r.ref_no || ""),
    subject: String(r.subject || ""), amount: r.amount == null ? null : Number(r.amount), status: STATUSES.includes(r.status as TotrinhStatus) ? r.status as TotrinhStatus : "draft",
    urgent: Boolean(r.urgent), createdBy: String(r.created_by || ""), createdName: String(r.created_name || ""), createdAt: String(r.created_at || ""),
    updatedName: String(r.updated_name || ""), updatedAt: String(r.updated_at || ""),
    reviewedName: String(r.reviewed_name || ""), reviewedAt: String(r.reviewed_at || ""), reviewNote: String(r.review_note || ""),
  };
}
function columns(data: TotrinhData) {
  const amount = money(data.v["h.amount"]);
  return { ref_no: str(data, "ref").slice(0, 120), subject: subjectOf(data), amount: amount != null && Math.abs(amount) < 1e15 ? amount : null };
}
/** Lập, sửa, trình tờ trình: cùng quyền với tạo ngân sách (quyền ghi ngân sách + mã F3). */
export function canCreateTotrinh(user: HubUser, projectId: string) {
  return hasPermission(user, projectId, "budget.write") && hasCode(user, projectId, "F3");
}
function owns(user: HubUser, projectId: string, row: TotrinhSummary) {
  return row.createdBy === user.id || hasPermission(user, projectId, "totrinh.manage");
}
/** Duyệt giống kế hoạch ngân sách: quyền duyệt + mã F4 của người duyệt tài chính, người lập không tự duyệt. */
export function canReview(user: HubUser, projectId: string, row: TotrinhSummary) {
  return row.status === "done" && row.createdBy !== user.id && hasPermission(user, projectId, "budget.approve") && canApprovePlan(user, projectId);
}
/** Xóa giống công nợ / chi tiêu: mã F7 xóa được mọi tờ trình; người lập (hoặc quản lý dự án) xóa được bản chưa duyệt. */
function canRemove(user: HubUser, projectId: string, row: TotrinhSummary) {
  if (!canCreateTotrinh(user, projectId) && !hasCode(user, projectId, "F7")) return false;
  if (hasCode(user, projectId, "F7")) return true;
  return owns(user, projectId, row) && row.status !== "approved" && row.status !== "done";
}
export function rightsOf(user: HubUser, projectId: string, row: TotrinhSummary): TotrinhRights {
  const write = canCreateTotrinh(user, projectId);
  const mine = write && owns(user, projectId, row);
  return {
    canEdit: mine && (row.status === "draft" || row.status === "rejected"),
    canWithdraw: write && row.createdBy === user.id && row.status === "done",
    canApprove: canReview(user, projectId, row),
    canDelete: canRemove(user, projectId, row),
  };
}
function canEdit(user: HubUser, projectId: string, row: TotrinhSummary) { return rightsOf(user, projectId, row).canEdit; }

export async function listTotrinh(user: HubUser, projectId: string): Promise<Array<TotrinhSummary & TotrinhRights>> {
  requirePermission(user, projectId, "totrinh.read");
  const { data, error } = await db().from("hub_totrinh").select(COLUMNS).eq("project_id", projectId).order("updated_at", { ascending: false }).limit(200);
  if (error) throw new Error("Không tải được danh sách tờ trình.");
  return (data || []).map(row => { const item = summary(row as Row); return { ...item, ...rightsOf(user, projectId, item) }; });
}

export async function getTotrinh(user: HubUser, projectId: string, id: string): Promise<Totrinh & TotrinhRights> {
  requirePermission(user, projectId, "totrinh.read");
  const { data, error } = await db().from("hub_totrinh").select(`${COLUMNS},data`).eq("project_id", projectId).eq("id", id).maybeSingle();
  if (error) throw new Error("Không đọc được tờ trình.");
  if (!data) throw new Error("Không tìm thấy tờ trình.");
  const item = summary(data as Row);
  return { ...item, data: cleanData((data as Row).data), ...rightsOf(user, projectId, item) };
}

/** Mã dự án in trên số tờ trình: theo thông tin dự án, nếu chưa có thì lấy mã dự án bỏ khoảng trắng (PRJ 101 → PRJ101). */
function refCode(projectId: string, profile: Partial<Profile>) {
  return (profile.refCode || findProject(projectId).code || projectId).replace(/\s+/g, "");
}

export async function createTotrinh(user: HubUser, projectId: string, formCode: unknown, raw: unknown, urgent: boolean): Promise<TotrinhSummary> {
  if (!canCreateTotrinh(user, projectId)) throw new AccessDenied("Bạn không có quyền lập tờ trình ở dự án này (cần quyền tạo ngân sách, mã F3).");
  if (!isFormCode(formCode)) throw new Error("Mẫu tờ trình không hợp lệ.");
  const data = cleanData(raw);
  const dated = /^(\d{4})-\d{2}-\d{2}$/.exec(str(data, "h.date"));
  const year = dated ? Number(dated[1]) : new Date().getFullYear();
  const numbered = typeof data.v.ref === "string" && data.v.ref.includes("[số TT]");
  if (typeof data.v.ref === "string" && data.v.ref.includes("[MÃ DỰ ÁN]")) data.v.ref = data.v.ref.replace("[MÃ DỰ ÁN]", refCode(projectId, (await readProfile(projectId)).project));
  const template = String(data.v.ref || "");
  // Cấp số tiếp theo trong năm; nếu hai người lưu cùng lúc thì thử lại với số kế tiếp.
  for (let attempt = 0; attempt < 4; attempt++) {
    let seq: number | null = null;
    if (numbered) {
      const { data: last, error: lastError } = await db().from("hub_totrinh").select("seq").eq("project_id", projectId).eq("ref_year", year).not("seq", "is", null).order("seq", { ascending: false }).limit(1);
      if (lastError) throw new Error("Không cấp được số tờ trình.");
      seq = Number((last?.[0] as Row | undefined)?.seq || 0) + 1;
      data.v.ref = applySeq(template, seq);
    }
    const { data: row, error } = await db().from("hub_totrinh").insert({
      project_id: projectId, form_code: formCode, ...columns(data), urgent, data, ref_year: seq ? year : null, seq,
      created_by: user.id, created_name: user.name, updated_by: user.id, updated_name: user.name,
    }).select(COLUMNS).single();
    if (!error && row) return summary(row as Row);
    if (error?.code !== "23505") break;
  }
  throw new Error("Không lưu được tờ trình.");
}

export async function editable(user: HubUser, projectId: string, id: string) {
  if (!canCreateTotrinh(user, projectId)) throw new AccessDenied("Bạn không có quyền lập tờ trình ở dự án này (cần quyền tạo ngân sách, mã F3).");
  const { data, error } = await db().from("hub_totrinh").select(COLUMNS).eq("project_id", projectId).eq("id", id).maybeSingle();
  if (error) throw new Error("Không đọc được tờ trình.");
  if (!data) throw new Error("Không tìm thấy tờ trình.");
  const item = summary(data as Row);
  if (item.status === "approved") throw new AccessDenied("Tờ trình đã duyệt, không sửa được nữa.");
  if (item.status === "done") throw new AccessDenied("Tờ trình đang chờ duyệt: rút về nháp rồi mới sửa.");
  if (!canEdit(user, projectId, item)) throw new AccessDenied("Chỉ người lập hoặc quản lý dự án được sửa tờ trình này.");
  return item;
}
async function load(projectId: string, id: string) {
  const { data, error } = await db().from("hub_totrinh").select(COLUMNS).eq("project_id", projectId).eq("id", id).maybeSingle();
  if (error) throw new Error("Không đọc được tờ trình.");
  if (!data) throw new Error("Không tìm thấy tờ trình.");
  return summary(data as Row);
}
/** Duyệt hoặc trả lại tờ trình đang chờ duyệt. Trả lại phải ghi lý do. */
export async function reviewTotrinh(user: HubUser, projectId: string, id: string, decision: unknown, note: unknown): Promise<TotrinhSummary> {
  requirePermission(user, projectId, "totrinh.read");
  const item = await load(projectId, id);
  if (item.status !== "done") throw new Error("Chỉ duyệt được tờ trình đang chờ duyệt.");
  if (item.createdBy === user.id) throw new AccessDenied("Người lập không tự duyệt tờ trình này.");
  if (!canReview(user, projectId, item)) throw new AccessDenied("Bạn không có quyền duyệt tờ trình (cần mã F4 của người duyệt tài chính).");
  if (decision !== "approved" && decision !== "rejected") throw new Error("Quyết định không hợp lệ.");
  const text = typeof note === "string" ? note.trim().slice(0, 1000) : "";
  if (decision === "rejected" && !text) throw new Error("Ghi lý do trả lại để người lập biết cần sửa gì.");
  const now = new Date().toISOString();
  const { data: row, error } = await db().from("hub_totrinh").update({
    status: decision, reviewed_by: user.id, reviewed_name: user.name, reviewed_at: now, review_note: text || null,
  }).eq("project_id", projectId).eq("id", id).eq("status", "done").select(COLUMNS).maybeSingle();
  if (error) throw new Error("Không lưu được quyết định duyệt.");
  if (!row) throw new Error("Tờ trình vừa đổi trạng thái. Tải lại để xem bản mới.");
  return summary(row as Row);
}
/** Người lập rút tờ trình đang chờ duyệt về nháp để sửa. */
export async function withdrawTotrinh(user: HubUser, projectId: string, id: string): Promise<TotrinhSummary> {
  const item = await load(projectId, id);
  if (!rightsOf(user, projectId, item).canWithdraw) throw new AccessDenied("Chỉ người lập rút được tờ trình đang chờ duyệt; người duyệt dùng Trả lại.");
  const { data: row, error } = await db().from("hub_totrinh").update({ status: "draft", updated_by: user.id, updated_name: user.name, updated_at: new Date().toISOString() })
    .eq("project_id", projectId).eq("id", id).eq("status", "done").select(COLUMNS).maybeSingle();
  if (error) throw new Error("Không rút được tờ trình.");
  if (!row) throw new Error("Tờ trình vừa đổi trạng thái. Tải lại để xem bản mới.");
  return summary(row as Row);
}

export async function updateTotrinh(user: HubUser, projectId: string, id: string, raw: unknown, status: unknown, expectedUpdatedAt?: string): Promise<TotrinhSummary> {
  const current = await editable(user, projectId, id);
  if (expectedUpdatedAt && current.updatedAt && Date.parse(expectedUpdatedAt) !== Date.parse(current.updatedAt)) {
    throw new Error(`Tờ trình vừa được ${current.updatedName || "người khác"} sửa. Tải lại để xem bản mới trước khi lưu.`);
  }
  const data = cleanData(raw);
  const next = status === "done" || status === "draft" ? status : current.status;
  // Trình lại sau khi bị trả: xóa ý kiến duyệt cũ khỏi cột, giữ lại trong nội dung nếu người lập muốn.
  const review = next === "done" ? { reviewed_by: null, reviewed_name: null, reviewed_at: null } : {};
  const { data: row, error } = await db().from("hub_totrinh").update({
    ...columns(data), data, status: next, ...review, updated_by: user.id, updated_name: user.name, updated_at: new Date().toISOString(),
  }).eq("project_id", projectId).eq("id", id).select(COLUMNS).single();
  if (error || !row) throw new Error("Không lưu được tờ trình.");
  return summary(row as Row);
}

export async function deleteTotrinh(user: HubUser, projectId: string, id: string): Promise<void> {
  const item = await load(projectId, id);
  if (!rightsOf(user, projectId, item).canDelete) {
    throw new AccessDenied(item.status === "approved" || item.status === "done" ? "Tờ trình đã trình hoặc đã duyệt: cần mã F7 để xóa." : "Chỉ người lập, quản lý dự án hoặc người có mã F7 được xóa tờ trình này.");
  }
  const { error } = await db().from("hub_totrinh").delete().eq("project_id", projectId).eq("id", id);
  if (error) throw new Error("Không xóa được tờ trình.");
  // Xóa luôn hồ sơ đính kèm trong kho tệp (không chặn nếu lỗi: tờ trình đã xóa).
  const folder = `totrinh/${projectId}/${id.toLowerCase()}`;
  const bucket = db().storage.from("finance-attachments");
  const { data: files } = await bucket.list(folder, { limit: 100 });
  if (files?.length) await bucket.remove(files.map(file => `${folder}/${file.name}`));
}

// ---------- thông tin tự điền ----------
export type ProfileView = { company: Partial<Profile>; project: Partial<Profile>; refCode: string };
async function readProfile(projectId: string): Promise<ProfileView> {
  const { data, error } = await db().from("hub_totrinh_settings").select("scope,data").in("scope", ["company", projectId]);
  if (error) throw new Error("Không tải được thông tin dự án cho tờ trình.");
  const rows = (data || []) as Row[];
  const company = cleanProfile(rows.find(row => row.scope === "company")?.data, "company");
  const project = cleanProfile(rows.find(row => row.scope === projectId)?.data, "project");
  return { company, project, refCode: refCode(projectId, project) };
}
export async function getProfile(user: HubUser, projectId: string): Promise<ProfileView & { canManage: boolean }> {
  requirePermission(user, projectId, "totrinh.read");
  return { ...await readProfile(projectId), canManage: hasPermission(user, projectId, "totrinh.manage") };
}
export async function saveProfile(user: HubUser, projectId: string, raw: unknown): Promise<ProfileView & { canManage: boolean }> {
  requirePermission(user, projectId, "totrinh.manage");
  const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const stamp = { updated_by: user.id, updated_name: user.name, updated_at: new Date().toISOString() };
  const { error } = await db().from("hub_totrinh_settings").upsert([
    { scope: "company", data: cleanProfile(source.company, "company"), ...stamp },
    { scope: projectId, data: cleanProfile(source.project, "project"), ...stamp },
  ]);
  if (error) throw new Error("Không lưu được thông tin dự án.");
  return getProfile(user, projectId);
}

// ---------- ngân sách đã duyệt trên Hub ----------
const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
export async function budgetLines(user: HubUser, projectId: string, year: string): Promise<BudgetLine[]> {
  if (!canCreateTotrinh(user, projectId)) throw new AccessDenied("Bạn không có quyền lập tờ trình ở dự án này (cần quyền tạo ngân sách, mã F3).");
  if (!/^\d{4}$/.test(year)) throw new Error("Năm ngân sách không hợp lệ.");
  const { data: plans, error } = await db().from("hub_budgets").select("*").eq("project_id", projectId).eq("status", "approved").like("month", `${year}%`);
  if (error) throw new Error("Không tải được ngân sách.");
  const totals = new Map<string, number>();
  for (const row of (plans || []) as Row[]) {
    const code = String(row.code || "").trim();
    if (!code) continue;
    let sum = 0;
    for (let m = 1; m <= 12; m++) sum += num(row[`t${m}`]);
    if (!sum) sum = num(row.planned);
    totals.set(code, (totals.get(code) || 0) + sum);
  }
  const codes = [...totals.keys()];
  if (!codes.length) return [];
  const [{ data: catalog, error: catError }, { data: spends, error: spendError }] = await Promise.all([
    db().from("hub_catalog").select("code,name,kind,fund").in("code", codes),
    db().from("hub_spends").select("code,amount,month,status").eq("project_id", projectId).in("code", codes).in("status", ["Approved", "Pending"]).like("month", `${year}%`),
  ]);
  if (catError || spendError) throw new Error("Không tải được ngân sách.");
  const names = new Map(((catalog || []) as Row[]).map(row => [String(row.code), row]));
  const used = new Map<string, number>();
  for (const row of (spends || []) as Row[]) used.set(String(row.code), (used.get(String(row.code)) || 0) + num(row.amount));
  const fallback = new Map(((plans || []) as Row[]).map(row => [String(row.code), String(row.name || "")]));
  return codes.map(code => {
    const cat = names.get(code);
    return { code, name: String(cat?.name || fallback.get(code) || code), fund: String(cat?.fund || ""), kind: String(cat?.kind || ""), year, a: totals.get(code) || 0, b: used.get(code) || 0 };
  }).sort((x, y) => x.code.localeCompare(y.code));
}
