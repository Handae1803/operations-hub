import fs from "fs";
import path from "path";
import { hasFullBusinessAccess } from "./role-levels";
import { supabaseAdmin } from "./db";
import { getModule } from "./store";
import type { HubUser } from "./types";
import { applyWorkRemote, listEventsRemote, readDeskRemote, readPatrolScanPageRemote, type ScanCursor } from "./work-remote";
import { normalizeTicketSlaInput } from "./ticket-sla";
import { rejectSelfApproval } from "./approval";
import { AccessDenied, canOpenModule, requireModule, requirePermission, requireProject, requireTaskRecord, requireWorkAction } from "./permissions";
import { scopeDesk } from "./desk-access";
import {
  ISSUE_TYPES,
  REPORT_SECTIONS,
  parseMoney,
  type Base,
  type Budget,
  type Debt,
  type DebtMonth,
  type DeskData,
  type FieldIssue,
  type HubEvent,
  type Proposal,
  type Report,
  type Scan,
  type TaskItem,
  type Ticket,
} from "./work-shared";

export type { Budget, Debt, DeskData, FieldIssue, HubEvent, Point, Proposal, Report, Scan, TaskItem, Ticket } from "./work-shared";
export { ISSUE_TYPES, REPORT_SECTIONS, parseMoney } from "./work-shared";

type Store = DeskData & { events: HubEvent[] };

const filePath = path.join(process.cwd(), "data", "work.json");

function emptyStore(): Store {
  return {
    reports: [],
    points: [],
    scans: [],
    issues: [],
    tickets: [],
    debts: [],
    debtMonths: [],
    debtMonth: "",
    budgets: [],
    proposals: [],
    tasks: [],
    units: [],
    shifts: [],
    routes: [],
    settings: [],
    groups: [],
    spends: [],
    ops: [],
    roster: [],
    scanTotal: 0,
    scanDate: "",
    events: [],
  };
}

function readStore(): Store {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Store;
    return { ...emptyStore(), ...parsed };
  } catch {
    return emptyStore();
  }
}

function writeStore(data: Store) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function now() {
  return new Date().toISOString();
}

function text(value: unknown, max = 240) {
  return String(value ?? "").trim().slice(0, max);
}


function stamp(user: HubUser, projectId: string): Base {
  return {
    id: crypto.randomUUID(),
    projectId,
    createdAt: now(),
    createdBy: user.id,
    createdName: user.name,
  };
}

function log(store: Store, user: HubUser, projectId: string, moduleId: string, title: string, detail: string) {
  store.events.unshift({
    id: crypto.randomUUID(),
    projectId,
    moduleId,
    at: now(),
    actorId: user.id,
    name: user.name,
    title,
    detail,
  });
  store.events = store.events.slice(0, 200);
}

function inProject<T extends { projectId: string }>(rows: T[], projectId: string) {
  return rows.filter((row) => row.projectId === projectId);
}

function addMoney(current: number | null, value: number | null) {
  if (typeof value !== "number") return current;
  return (current ?? 0) + value;
}

function visibleDebts(moduleId: string, debts: Debt[], feeMonth?: string) {
  const normalized = debts.map((row) => ({ ...row, source: row.source || "hub" }));
  if (moduleId !== "finance") return { debts: [] as Debt[], debtMonths: [] as DebtMonth[], debtMonth: "" };
  const map = new Map<string, DebtMonth>();
  for (const row of normalized) {
    if (row.prepaid) continue;
    const item = map.get(row.feeMonth) ?? { month: row.feeMonth, count: 0, receivable: null, collected: null, remaining: null };
    item.count += 1;
    item.receivable = addMoney(item.receivable, row.receivable);
    item.collected = addMoney(item.collected, row.collected);
    item.remaining = addMoney(item.remaining, row.remaining);
    map.set(row.feeMonth, item);
  }
  const debtMonths = [...map.values()].sort((a, b) => b.month.localeCompare(a.month));
  const debtMonth = debtMonths.some((item) => item.month === feeMonth) ? String(feeMonth) : (debtMonths[0]?.month ?? "");
  return { debts: debtMonth ? normalized.filter((row) => row.feeMonth === debtMonth) : normalized, debtMonths, debtMonth };
}

function liveDatabase() {
  if (supabaseAdmin()) return true;
  if (process.env.NODE_ENV === "production") throw new Error("Chưa nối database. Không ghi xuống file tạm.");
  return false;
}

const SUBMISSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function claimSubmission(user: HubUser, projectId: string, moduleId: string, action: string, id: string) {
  const db = supabaseAdmin();
  if (!db) return "new" as const;
  const { error } = await db.from("hub_events").insert({
    id,
    project_id: projectId,
    module_id: moduleId,
    at: new Date().toISOString(),
    actor_id: user.id,
    name: user.name,
    title: "Lần gửi",
    detail: action.slice(0, 200),
  });
  if (!error) return "new" as const;
  if (/duplicate|unique|23505/i.test(error.message || error.code || "")) return "duplicate" as const;
  throw new Error("Không ghi được lần gửi");
}

async function releaseSubmission(id: string) {
  const db = supabaseAdmin();
  if (!db) return;
  await db.from("hub_events").delete().eq("id", id).eq("title", "Lần gửi");
}

function patrolSlice(moduleId: string, scans: Scan[], userId: string, requested?: string) {
  if (moduleId === "patrol-field") {
    const mine = scans.filter((scan) => scan.createdBy === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    return { scans: mine.slice(0, 80), scanTotal: mine.length, scanDate: "" };
  }
  if (moduleId === "patrol-admin") {
    const newest = scans.reduce((max, scan) => (scan.businessDate > max ? scan.businessDate : max), "");
    const scanDate = /^\d{4}-\d{2}-\d{2}$/.test(requested || "") ? String(requested) : newest;
    return { scans: scanDate ? scans.filter((scan) => scan.businessDate === scanDate) : [], scanTotal: scans.length, scanDate };
  }
  return { scans, scanTotal: scans.length, scanDate: "" };
}

export async function readPatrolScanPage(projectId: string, user: HubUser, before: ScanCursor | null, date = "") {
  requireModule(user, "patrol-field", projectId);
  if (before && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(before.createdAt) || !Number.isFinite(Date.parse(before.createdAt)) || !/^[A-Za-z0-9_-]{1,128}$/.test(before.id))) throw new Error("Vị trí trang không hợp lệ.");
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date)) throw new Error("Ngày lọc không hợp lệ.");
  if (liveDatabase()) return readPatrolScanPageRemote(projectId, user, before, date);
  const mine = readStore().scans.filter(scan => scan.projectId === projectId && scan.createdBy === user.id && (!date || scan.businessDate === date))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  const older = before ? mine.filter(scan => scan.createdAt < before.createdAt || (scan.createdAt === before.createdAt && scan.id < before.id)) : mine;
  return { scans: older.slice(0, 80), total: mine.length, hasMore: older.length > 80 };
}

export async function readDesk(moduleId: string, projectId: string, user: HubUser, feeMonth?: string, scanDate?: string): Promise<DeskData> {
  requireModule(user, moduleId, projectId);
  if (liveDatabase()) return readDeskRemote(moduleId, projectId, user, feeMonth, scanDate);
  const store = readStore();
  const tickets = inProject(store.tickets, projectId).map((ticket) => {
    if (hasFullBusinessAccess(user) || !user.audiences.includes("resident") || user.audiences.includes("staff")) return ticket;
    return { ...ticket, messages: ticket.messages.filter((message) => !message.internal) };
  });
  const ownTickets =
    moduleId === "cs-resident" && !hasFullBusinessAccess(user)
      ? tickets.filter((ticket) => ticket.createdBy === user.id)
      : tickets;
  const patrol = patrolSlice(moduleId, inProject(store.scans, projectId), user.id, scanDate);
  return scopeDesk({
    reports: inProject(store.reports, projectId),
    points: inProject(store.points, projectId),
    scans: patrol.scans,
    scanTotal: patrol.scanTotal,
    scanDate: patrol.scanDate,
    issues: inProject(store.issues, projectId),
    tickets: ownTickets,
    ...visibleDebts(moduleId, inProject(store.debts, projectId).filter((row) => !row.removed), feeMonth),
    budgets: inProject(store.budgets, projectId),
    proposals: inProject(store.proposals, projectId),
    tasks: inProject(store.tasks, projectId),
    units: inProject(store.units, projectId),
    shifts: inProject(store.shifts, projectId),
    routes: inProject(store.routes, projectId),
    settings: store.settings.filter((row) => row.projectId === projectId),
    groups: inProject(store.groups, projectId),
    spends: inProject(store.spends, projectId),
    ops: inProject(store.ops, projectId),
    roster: inProject(store.roster, projectId),
  }, moduleId, user, projectId);
}

/** Nhật ký một dự án, hoặc gộp nhiều dự án (mới nhất trước) khi truyền danh sách. */
export async function listEvents(user: HubUser, projectId: string | string[]) {
  const ids = Array.isArray(projectId) ? projectId : [projectId];
  for (const id of ids) requireProject(user, id);
  if (liveDatabase()) return listEventsRemote(user, ids);
  const residentOnly = user.audiences.includes("resident") && !user.audiences.includes("staff") && !hasFullBusinessAccess(user);
  return readStore().events.filter((event) => {
    if (!ids.includes(event.projectId)) return false;
    if (!canOpenModule(user, event.moduleId, event.projectId)) return false;
    if (residentOnly && event.actorId !== user.id) return false;
    return true;
  });
}

export async function applyWork(user: HubUser, moduleId: string, projectId: string, action: string, payload: Record<string, unknown>) {
  requireWorkAction(user, moduleId, projectId, action, payload);
  const remote = liveDatabase();
  const submissionId = SUBMISSION.test(String(payload.submissionId ?? "")) ? String(payload.submissionId) : "";
  // Ticket creation has its own unique key and checks the existing ticket's content.
  const genericClaim = remote && submissionId && action !== "ticket.create";
  if (genericClaim) {
    const claim = await claimSubmission(user, projectId, moduleId, action, submissionId);
    if (claim === "duplicate") return { ok: true, duplicate: true };
  }
  try {
    if (remote) return await applyWorkRemote(user, moduleId, projectId, action, payload);
    if (moduleId === "cs-resident" && (action === "ticket.create" || action === "ticket.message")) throw new AccessDenied("Tài khoản chưa được cấp căn trong cơ sở dữ liệu.");
    if (!projectId) throw new Error("Chưa chọn tòa");
    const store = readStore();
    const result = run(store, user, moduleId, projectId, action, payload);
    writeStore(store);
    return result;
  } catch (error) {
    if (genericClaim) await releaseSubmission(submissionId);
    throw error;
  }
}

function run(store: Store, user: HubUser, moduleId: string, projectId: string, action: string, payload: Record<string, unknown>) {
  if (moduleId === "cs-admin" && action === "sla.save") {
    const { responseHours, resolutionHours } = normalizeTicketSlaInput(payload.responseHours, payload.resolutionHours);
    for (const [key, value] of [["first_response_hours", responseHours], ["resolution_hours", resolutionHours]]) {
      const current = store.settings.find(row => row.projectId === projectId && row.moduleId === moduleId && row.key === key);
      if (current) current.value = value;
      else store.settings.push({ projectId, moduleId, key, value });
    }
    log(store, user, projectId, moduleId, "Cập nhật thời hạn CSKH", `Phản hồi: ${responseHours || "chưa đặt"} giờ · Xử lý: ${resolutionHours || "chưa đặt"} giờ`);
    return { ok: true };
  }
  if (moduleId === "bmb" && action === "report.create") {
    const month = text(payload.month, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Chọn tháng theo dạng năm-tháng");
    if (store.reports.some((row) => row.projectId === projectId && row.month === month)) throw new Error("Kỳ này đã mở");
    const report: Report = {
      ...stamp(user, projectId),
      month,
      status: "draft",
      sections: REPORT_SECTIONS.map((title) => ({ id: crypto.randomUUID(), title, note: "", done: false })),
    };
    store.reports.unshift(report);
    log(store, user, projectId, moduleId, "Mở kỳ báo cáo", month);
    return { ok: true };
  }
  if (moduleId === "bmb" && action === "report.section") {
    const report = store.reports.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!report) throw new Error("Không thấy kỳ");
    if (report.status === "locked") throw new Error("Kỳ đã khóa");
    const section = report.sections.find((item) => item.id === payload.sectionId);
    if (!section) throw new Error("Không thấy mục");
    section.done = Boolean(payload.done);
    section.note = text(payload.note, 500);
    log(store, user, projectId, moduleId, "Cập nhật mục báo cáo", `${report.month} · ${section.title}`);
    return { ok: true };
  }
  if (moduleId === "bmb" && action === "report.lock") {
    const report = store.reports.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!report) throw new Error("Không thấy kỳ");
    report.status = "locked";
    report.lockedAt = now();
    report.snapshot = {
      openIssues: store.issues.filter((row) => row.projectId === projectId && row.status === "open").length,
      debtLines: store.debts.filter((row) => row.projectId === projectId && !row.removed).length,
      budgetLines: store.budgets.filter((row) => row.projectId === projectId).length,
    };
    log(store, user, projectId, moduleId, "Khóa kỳ báo cáo", report.month);
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "point.create") {
    const code = text(payload.code, 40).toUpperCase();
    const name = text(payload.name, 80);
    if (!code || !name) throw new Error("Cần mã và tên điểm");
    if (store.points.some((row) => row.projectId === projectId && row.code === code)) throw new Error("Mã điểm đã có, không nhập đè");
    store.points.unshift({ ...stamp(user, projectId), code, name, zone: text(payload.zone, 40), floor: text(payload.floor, 20), active: true, qrToken: crypto.randomUUID() });
    log(store, user, projectId, moduleId, "Thêm điểm QR", `${code} · ${name}`);
    return { ok: true };
  }
  if (moduleId === "patrol-admin" && action === "point.toggle") {
    const point = store.points.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!point) throw new Error("Không thấy điểm");
    point.active = !point.active;
    log(store, user, projectId, moduleId, point.active ? "Mở lại điểm" : "Ngưng điểm", point.code);
    return { ok: true };
  }
  if (moduleId === "patrol-admin" && action === "point.rotate") {
    const point = store.points.find(row => row.id === payload.id && row.projectId === projectId);
    if (!point) throw new Error("Không thấy điểm");
    point.qrToken = crypto.randomUUID();
    log(store, user, projectId, moduleId, "Thay mã QR điểm", point.code);
    return { ok: true };
  }
  if ((moduleId === "patrol-admin" || moduleId === "patrol-field") && action === "issue.create") {
    const code = text(payload.code, 20);
    if (!ISSUE_TYPES.some((item) => item.code === code)) throw new Error("Chọn loại phiếu");
    const title = text(payload.title, 120);
    if (!title) throw new Error("Cần nội dung phiếu");
    store.issues.unshift({
      ...stamp(user, projectId),
      code,
      title,
      place: text(payload.place, 80),
      assignee: text(payload.assignee, 80),
      due: text(payload.due, 10),
      status: "open",
    });
    log(store, user, projectId, moduleId, "Mở phiếu hiện trường", `${code} · ${title}`);
    if (moduleId === "patrol-field") log(store, user, projectId, "patrol-admin", "Mở phiếu hiện trường", `${code} · ${title}`);
    return { ok: true };
  }
  if (moduleId === "patrol-admin" && action === "issue.close") {
    const issue = store.issues.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!issue) throw new Error("Không thấy phiếu");
    issue.status = "done";
    issue.closedAt = now();
    log(store, user, projectId, moduleId, "Đóng phiếu", issue.title);
    return { ok: true };
  }
  if (moduleId === "patrol-field" && action === "scan.create") {
    const submissionId = text(payload.submissionId, 80);
    if (!submissionId) throw new Error("Thiếu mã lần gửi");
    const existing = store.scans.find((row) => row.projectId === projectId && row.submissionId === submissionId);
    if (existing) return { ok: true, duplicate: true };
    const point = store.points.find((row) => row.id === payload.pointId && row.projectId === projectId && row.active);
    if (!point) throw new Error("Điểm không còn mở");
    const qrToken = text(payload.qrToken, 80);
    if (qrToken && qrToken !== point.qrToken) throw new AccessDenied("Mã QR không khớp điểm này hoặc đã được thay.");
    const scanMethod = qrToken ? "qr" : "manual";
    const manualReason = scanMethod === "manual" ? text(payload.manualReason, 200) : "";
    if (scanMethod === "manual") {
      requirePermission(user, projectId, "field.manual");
      if (manualReason.length < 8) throw new Error("Nêu lý do chọn điểm thủ công, ít nhất 8 ký tự.");
    }
    const shift = text(payload.shift, 40);
    if (!/^[a-z0-9-]{1,40}$/.test(shift) || !store.shifts.some(row => row.projectId === projectId && row.code === shift)) throw new Error("Ca không còn trong dự án này");
    const businessDate = text(payload.businessDate, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate)) throw new Error("Chọn ngày nghiệp vụ");
    if (payload.photoKey) throw new Error("Ảnh chỉ lưu khi Hub đang nối database.");
    store.scans.unshift({
      ...stamp(user, projectId),
      pointId: point.id,
      pointCode: point.code,
      shift,
      businessDate,
      submissionId,
      note: text(payload.note, 240),
      photoKey: "",
      scanMethod,
      manualReason,
    });
    log(store, user, projectId, moduleId, "Quét điểm", `${point.code} · ${businessDate}`);
    return { ok: true, duplicate: false };
  }

  if ((moduleId === "cs-admin" || moduleId === "cs-resident") && action === "ticket.create") {
    const title = text(payload.title, 120);
    const unit = text(payload.unit, 40);
    if (!title || !unit) throw new Error("Cần căn và tiêu đề");
    rememberUnit(store, projectId, unit, "");
    store.tickets.unshift({
      ...stamp(user, projectId),
      unit,
      category: ["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"].includes(String(payload.category)) ? String(payload.category) : "Khác",
      title,
      body: text(payload.body, 800),
      priority: payload.priority === "cao" ? "cao" : "thuong",
      status: "new",
      assignee: "",
      messages: [],
    });
    log(store, user, projectId, moduleId, "Yêu cầu mới", `${unit} · ${title}`);
    if (moduleId === "cs-resident") log(store, user, projectId, "cs-admin", "Yêu cầu mới", `${unit} · ${title}`);
    return { ok: true };
  }
  if (moduleId === "cs-admin" && action === "ticket.update") {
    const ticket = store.tickets.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!ticket) throw new Error("Không thấy yêu cầu");
    if (payload.status === "new" || payload.status === "doing" || payload.status === "done") ticket.status = payload.status;
    ticket.assignee = text(payload.assignee, 80);
    log(store, user, projectId, moduleId, "Cập nhật yêu cầu", ticket.title);
    return { ok: true };
  }
  if ((moduleId === "cs-admin" || moduleId === "cs-resident") && action === "ticket.message") {
    const ticket = store.tickets.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!ticket) throw new Error("Không thấy yêu cầu");
    if (moduleId === "cs-resident" && !hasFullBusinessAccess(user) && ticket.createdBy !== user.id) throw new Error("Không có quyền");
    const message = text(payload.text, 500);
    if (!message) throw new Error("Nhập nội dung");
    const internal = moduleId === "cs-admin" && Boolean(payload.internal);
    ticket.messages.push({ at: now(), by: user.id, name: user.name, text: message, internal });
    log(store, user, projectId, moduleId, internal ? "Ghi chú nội bộ" : "Trao đổi yêu cầu", ticket.title);
    return { ok: true };
  }

  if (moduleId === "finance" && action === "debt.save") {
    const unitCode = text(payload.unitCode, 40);
    const feeMonth = text(payload.feeMonth, 7);
    if (!unitCode || !/^\d{4}-\d{2}$/.test(feeMonth)) throw new Error("Cần mã căn và tháng phí");
    const receivable = parseMoney(payload.receivable);
    const collected = parseMoney(payload.collected);
    let remaining = parseMoney(payload.remaining);
    if (remaining === null && receivable !== null && collected !== null) remaining = receivable - collected;
    rememberUnit(store, projectId, unitCode, text(payload.unitName, 80));
    store.debts.unshift({
      ...stamp(user, projectId),
      unitCode,
      unitName: text(payload.unitName, 80),
      feeMonth,
      receivable,
      collected,
      remaining,
      detail: text(payload.detail, 160),
      prepaid: Boolean(payload.prepaid),
      removed: false,
      source: "hub",
    });
    log(store, user, projectId, moduleId, "Nhập dòng công nợ", `${unitCode} · ${feeMonth}`);
    return { ok: true };
  }
  if (moduleId === "finance" && action === "debt.remove") {
    const debt = store.debts.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!debt) throw new Error("Không thấy dòng");
    debt.removed = true;
    log(store, user, projectId, moduleId, "Gỡ dòng công nợ", debt.unitCode);
    return { ok: true };
  }
  if (moduleId === "finance" && action === "budget.save") {
    const name = text(payload.name, 80);
    const month = text(payload.month, 7);
    if (!name || !/^\d{4}-\d{2}$/.test(month)) throw new Error("Cần tên khoản và tháng");
    const planned = parseMoney(payload.planned);
    const spent = parseMoney(payload.spent);
    const note = text(payload.note, 300);
    const status = payload.status === "approved" ? "approved" : "draft";
    if (status === "approved" && planned !== null && spent !== null && spent > planned && !note) {
      throw new Error("Chi vượt kế hoạch thì phải có lý do");
    }
    store.budgets.unshift({
      ...stamp(user, projectId),
      code: text(payload.code, 40),
      name,
      month,
      planned,
      spent,
      note,
      status,
    });
    log(store, user, projectId, moduleId, "Ghi ngân sách", `${name} · ${month}`);
    return { ok: true };
  }
  if (moduleId === "finance" && action === "proposal.save") {
    const title = text(payload.title, 120);
    if (!title) throw new Error("Cần tiêu đề tờ trình");
    const status = payload.status === "submitted" ? "submitted" : "draft";
    if (payload.status === "approved" || payload.status === "rejected") throw new Error("Người lập không tự duyệt tờ trình khi tạo.");
    store.proposals.unshift({
      ...stamp(user, projectId),
      title,
      amount: parseMoney(payload.amount),
      reason: text(payload.reason, 500),
      status,
    });
    log(store, user, projectId, moduleId, "Tạo tờ trình", title);
    return { ok: true };
  }
  if (moduleId === "finance" && action === "proposal.status") {
    const proposal = store.proposals.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!proposal) throw new Error("Không thấy tờ trình");
    if (["approved", "rejected"].includes(String(proposal.status))) requirePermission(user, projectId, "budget.approve");
    if (payload.status !== "submitted" && payload.status !== "approved" && payload.status !== "rejected" && payload.status !== "draft") {
      throw new Error("Trạng thái không hợp lệ");
    }
    if (payload.status === "approved" || payload.status === "rejected") rejectSelfApproval(user.id, proposal.createdBy, "tờ trình này");
    proposal.status = payload.status;
    log(store, user, projectId, moduleId, "Đổi trạng thái tờ trình", `${proposal.title} · ${proposal.status}`);
    return { ok: true };
  }

  if (moduleId === "tasks" && action === "task.create") {
    const title = text(payload.title, 120);
    if (!title) throw new Error("Cần tên việc");
    store.tasks.unshift({
      ...stamp(user, projectId),
      title,
      detail: text(payload.detail, 500),
      assignee: text(payload.assignee, 80) || user.name,
      due: text(payload.due, 10),
      status: "open",
      comments: [],
    });
    log(store, user, projectId, moduleId, "Giao việc", title);
    return { ok: true };
  }
  if (moduleId === "tasks" && action === "task.status") {
    const task = store.tasks.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!task) throw new Error("Không thấy việc");
    requireTaskRecord(user, projectId, task);
    if (payload.status !== "open" && payload.status !== "doing" && payload.status !== "done" && payload.status !== "cancel") {
      throw new Error("Trạng thái không hợp lệ");
    }
    task.status = payload.status;
    log(store, user, projectId, moduleId, "Cập nhật việc", `${task.title} · ${task.status}`);
    return { ok: true };
  }
  if (moduleId === "tasks" && action === "task.comment") {
    const task = store.tasks.find((row) => row.id === payload.id && row.projectId === projectId);
    if (!task) throw new Error("Không thấy việc");
    requireTaskRecord(user, projectId, task);
    const message = text(payload.text, 500);
    if (!message) throw new Error("Nhập nội dung");
    task.comments.push({ at: now(), by: user.id, name: user.name, text: message });
    log(store, user, projectId, moduleId, "Trao đổi việc", task.title);
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "shift.save") {
    const name = text(payload.name, 80);
    if (!name) throw new Error("Cần tên ca");
    const folded = name.toLowerCase();
    const code = folded === "ca sáng" || folded === "ca sang" ? "sang" : folded === "ca đêm" || folded === "ca dem" ? "dem" : slug(name);
    const current = store.shifts.find((row) => row.projectId === projectId && row.code === code);
    if (current && code !== "sang" && code !== "dem") throw new Error("Ca này đã có");
    if (current) {
      current.startLabel = text(payload.startLabel, 20);
      current.endLabel = text(payload.endLabel, 20);
      current.note = text(payload.note, 200);
      log(store, user, projectId, moduleId, "Cập nhật ca", name);
      return { ok: true };
    }
    store.shifts.unshift({
      ...stamp(user, projectId),
      code,
      name,
      startLabel: text(payload.startLabel, 20),
      endLabel: text(payload.endLabel, 20),
      note: text(payload.note, 200),
    });
    log(store, user, projectId, moduleId, "Thêm ca", name);
    return { ok: true };
  }
  if (moduleId === "patrol-admin" && action === "shift.remove") {
    const index = store.shifts.findIndex((row) => row.id === payload.id && row.projectId === projectId);
    const shift = store.shifts[index];
    if (!shift) throw new Error("Không thấy ca");
    if (shift.code === "sang" || shift.code === "dem") throw new Error("Hai ca quét này giữ lại");
    if (store.scans.some(row => row.projectId === projectId && row.shift === shift.code)) throw new Error("Ca đã có lượt quét, không thể gỡ khỏi lịch sử.");
    store.shifts.splice(index, 1);
    log(store, user, projectId, moduleId, "Gỡ ca", shift.name);
    return { ok: true };
  }
  if (moduleId === "patrol-admin" && action === "route.save") {
    const name = text(payload.name, 80);
    if (!name) throw new Error("Cần tên tuyến");
    let route = store.routes.find((row) => row.projectId === projectId && row.name === name);
    if (!route) {
      route = { ...stamp(user, projectId), name, zone: text(payload.zone, 80), note: text(payload.note, 200), pointIds: [] };
      store.routes.unshift(route);
    } else {
      route.zone = text(payload.zone, 80);
      route.note = text(payload.note, 200);
    }
    const pointId = text(payload.pointId, 80);
    if (pointId) {
      const point = store.points.find((row) => row.id === pointId && row.projectId === projectId);
      if (!point) throw new Error("Điểm không thuộc tòa này");
      if (!route.pointIds.includes(point.id)) route.pointIds.push(point.id);
    }
    log(store, user, projectId, moduleId, "Ghi tuyến", name);
    return { ok: true };
  }
  if (moduleId === "patrol-admin" && action === "route.remove") {
    const index = store.routes.findIndex((row) => row.id === payload.id && row.projectId === projectId);
    const route = store.routes[index];
    if (!route) throw new Error("Không thấy tuyến");
    store.routes.splice(index, 1);
    log(store, user, projectId, moduleId, "Gỡ tuyến", route.name);
    return { ok: true };
  }
  if (moduleId === "patrol-admin" && action === "setting.save") {
    const key = text(payload.key, 60);
    if (!key) throw new Error("Cần tên mục");
    const value = text(payload.value, 240);
    const current = store.settings.find((row) => row.projectId === projectId && row.moduleId === moduleId && row.key === key);
    if (current) current.value = value;
    else store.settings.unshift({ projectId, moduleId, key, value });
    log(store, user, projectId, moduleId, "Lưu cài đặt", key);
    return { ok: true };
  }
  if ((moduleId === "cs-admin" || moduleId === "tasks") && action === "group.save") {
    const name = text(payload.name, 80);
    if (!name) throw new Error("Cần tên nhóm");
    if (store.groups.some((row) => row.projectId === projectId && row.moduleId === moduleId && row.name === name)) {
      throw new Error("Nhóm này đã có");
    }
    store.groups.unshift({ ...stamp(user, projectId), moduleId, name, note: text(payload.note, 200) });
    log(store, user, projectId, moduleId, "Thêm nhóm", name);
    return { ok: true };
  }
  if ((moduleId === "cs-admin" || moduleId === "tasks") && action === "group.remove") {
    const index = store.groups.findIndex((row) => row.id === payload.id && row.projectId === projectId && row.moduleId === moduleId);
    const group = store.groups[index];
    if (!group) throw new Error("Không thấy nhóm");
    store.groups.splice(index, 1);
    for (const person of store.roster) {
      if (person.groupId === group.id) person.groupId = null;
    }
    log(store, user, projectId, moduleId, "Gỡ nhóm", group.name);
    return { ok: true };
  }
  if (moduleId === "finance" && action === "spend.save") {
    const name = text(payload.name, 80);
    const month = text(payload.month, 7);
    if (!name || !/^\d{4}-\d{2}$/.test(month)) throw new Error("Cần khoản và tháng");
    let budgetId: string | null = null;
    if (payload.budgetId) {
      const budget = store.budgets.find((row) => row.id === payload.budgetId && row.projectId === projectId);
      if (!budget) throw new Error("Khoản ngân sách không thuộc tòa này");
      budgetId = budget.id;
    }
    store.spends.unshift({
      ...stamp(user, projectId),
      budgetId,
      name,
      month,
      amount: parseMoney(payload.amount),
      note: text(payload.note, 240),
    });
    log(store, user, projectId, moduleId, "Ghi chi tiêu", `${name} · ${month}`);
    return { ok: true };
  }
  if (moduleId === "finance" && action === "spend.remove") {
    const index = store.spends.findIndex((row) => row.id === payload.id && row.projectId === projectId);
    const spend = store.spends[index];
    if (!spend) throw new Error("Không thấy dòng chi");
    store.spends.splice(index, 1);
    log(store, user, projectId, moduleId, "Gỡ chi tiêu", spend.name);
    return { ok: true };
  }
  if (moduleId === "finance" && action === "ops.save") {
    const name = text(payload.name, 80);
    const month = text(payload.month, 7);
    if (!name || !/^\d{4}-\d{2}$/.test(month)) throw new Error("Cần khoản và tháng");
    store.ops.unshift({ ...stamp(user, projectId), name, month, note: text(payload.note, 300) });
    log(store, user, projectId, moduleId, "Ghi báo cáo vận hành", `${name} · ${month}`);
    return { ok: true };
  }
  if (moduleId === "finance" && action === "ops.remove") {
    const index = store.ops.findIndex((row) => row.id === payload.id && row.projectId === projectId);
    const line = store.ops[index];
    if (!line) throw new Error("Không thấy dòng");
    store.ops.splice(index, 1);
    log(store, user, projectId, moduleId, "Gỡ báo cáo vận hành", line.name);
    return { ok: true };
  }
  if (moduleId === "tasks" && action === "roster.save") {
    const person = text(payload.person, 80);
    if (!person) throw new Error("Cần tên người");
    const groupName = text(payload.groupName, 80);
    const group = store.groups.find((row) => row.projectId === projectId && row.moduleId === "tasks" && row.name === groupName);
    store.roster.unshift({
      ...stamp(user, projectId),
      person,
      groupId: group?.id ?? null,
      groupName,
      note: text(payload.note, 200),
    });
    log(store, user, projectId, moduleId, "Thêm người", person);
    return { ok: true };
  }
  if (moduleId === "tasks" && action === "roster.remove") {
    const index = store.roster.findIndex((row) => row.id === payload.id && row.projectId === projectId);
    const person = store.roster[index];
    if (!person) throw new Error("Không thấy người");
    store.roster.splice(index, 1);
    log(store, user, projectId, moduleId, "Gỡ người", person.person);
    return { ok: true };
  }

  throw new Error("Việc này chưa có trong module");
}

function slug(value: string) {
  const body = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  return body || `ca-${crypto.randomUUID().slice(0, 6)}`;
}

function rememberUnit(store: Store, projectId: string, code: string, name: string) {
  const current = store.units.find((row) => row.projectId === projectId && row.code === code);
  if (current) {
    if (name && !current.name) current.name = name;
    return;
  }
  store.units.unshift({ id: crypto.randomUUID(), projectId, code, name });
}
