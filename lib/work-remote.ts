import type { SupabaseClient } from "@supabase/supabase-js";
import { hasFullBusinessAccess } from "./role-levels";
import { supabaseAdmin } from "./db";
import { getModule } from "./store";
import type { HubUser } from "./types";
import { rejectSelfApproval } from "./approval";
import { feeMonthLocked } from "./debt-lock";
import { readPages } from "./paged-query";
import { DataLimitExceeded } from "./data-limit";
import { photoKeyFor } from "./field-photo";
import { addDays, DUPLICATE_WINDOW_MIN, HHMM, LATE_SYNC_MIN, MAX_FUTURE_SKEW_MIN, MAX_SCAN_AGE_HOURS, resolveShift, SCAN_FLAG_LABELS, vnDate } from "./patrol-time";
import { residentUnitIds, residentUnits } from "./resident-units";
import { normalizeTicketSlaInput } from "./ticket-sla";
import { AccessDenied, canOpenModule, hasPermission, requireModule, requirePermission, requireProject, requireTaskRecord, requireWorkAction } from "./permissions";
import { deskFields, scopeDesk } from "./desk-access";
import {
  ISSUE_TYPES,
  ISSUE_SEVERITIES,
  REPORT_SECTIONS,
  parseMoney,
  type Budget,
  type Debt,
  type DebtMonth,
  type DeskData,
  type FieldIssue,
  type GroupRow,
  type HubEvent,
  type OpsLine,
  type Point,
  type Proposal,
  type Report,
  type ReportSection,
  type RosterRow,
  type RouteRow,
  type Scan,
  type SettingRow,
  type ShiftRow,
  type Spend,
  type TaskItem,
  type TaskNote,
  type Ticket,
  type TicketMessage,
  type Unit,
} from "./work-shared";

type Row = Record<string, unknown>;

function db(): SupabaseClient {
  const client = supabaseAdmin();
  if (!client) throw new Error("Chưa nối database");
  return client;
}

function now() {
  return new Date().toISOString();
}

function text(value: unknown, max = 240) {
  return String(value ?? "").trim().slice(0, max);
}

function money(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}


function fail(error: { code?: string; message?: string } | null, uniqueMessage?: string): void {
  if (!error) return;
  if (error.code === "23505" && uniqueMessage) throw new Error(uniqueMessage);
  throw new Error(uniqueMessage && error.code === "23505" ? uniqueMessage : "Không lưu được");
}

function base(row: Row) {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    createdAt: String(row.created_at),
    createdBy: String(row.created_by),
    createdName: String(row.created_name),
  };
}

async function log(user: HubUser, projectId: string, moduleId: string, title: string, detail: string) {
  const { error } = await db().from("hub_events").insert({
    id: crypto.randomUUID(),
    project_id: projectId,
    module_id: moduleId,
    at: now(),
    actor_id: user.id,
    name: user.name,
    title,
    detail,
  });
  fail(error);
}

async function listed(table: string, projectId: string, orderColumn?: string, filters: Record<string, string> = {}, inFilters: Record<string, string[]> = {}) {
  const size = 1000;
  const stableColumn = table === "hub_settings" ? "key" : "id";
  const out: Row[] = [];
  for (let from = 0; from < 8000; from += size) {
    let query = db().from(table).select("*").eq("project_id", projectId);
    for (const [column, value] of Object.entries(filters)) query = query.eq(column, value);
    for (const [column, values] of Object.entries(inFilters)) query = query.in(column, values);
    if (orderColumn) query = query.order(orderColumn, { ascending: false });
    query = query.order(stableColumn, { ascending: true });
    const { data, error } = await query.range(from, from + size - 1);
    if (error) throw new Error("Không đọc được dữ liệu");
    const chunk = (data || []) as Row[];
    out.push(...chunk);
    if (chunk.length < size) break;
  }
  if (out.length === 8000) {
    let query = db().from(table).select(stableColumn).eq("project_id", projectId);
    for (const [column, value] of Object.entries(filters)) query = query.eq(column, value);
    for (const [column, values] of Object.entries(inFilters)) query = query.in(column, values);
    const probe = await query.order(stableColumn, { ascending: true }).range(8000, 8000);
    if (probe.error) throw new Error("Không xác định được tổng số dòng dữ liệu.");
    if ((probe.data || []).length) throw new Error("Dữ liệu vượt giới hạn tải. Cần chia trang trước khi xem đầy đủ.");
  }
  return out;
}

function plain(table: string, projectId: string, filters?: Record<string, string>) {
  return listed(table, projectId, undefined, filters);
}

function rows(table: string, projectId: string, filters?: Record<string, string>, inFilters?: Record<string, string[]>) {
  return listed(table, projectId, "created_at", filters, inFilters);
}

async function loadDebtMonth(projectId: string, requested?: string) {
  const { data, error } = await db()
    .from("hub_debt_months")
    .select("fee_month, line_count, receivable, collected, remaining")
    .eq("project_id", projectId)
    .order("fee_month", { ascending: false })
    .limit(200);
  if (error) throw new Error("Không đọc được dữ liệu");
  const debtMonths: DebtMonth[] = ((data || []) as Row[]).map((row) => ({
    month: String(row.fee_month),
    count: Number(row.line_count ?? 0),
    receivable: money(row.receivable),
    collected: money(row.collected),
    remaining: money(row.remaining),
  }));
  const periods = await db().from("hub_fee_periods").select("*").eq("project_id", projectId).limit(200);
  if (periods.error) throw new Error("Không đọc được dữ liệu");
  const byMonth = new Map<string, Row>();
  for (const row of (periods.data || []) as Row[]) byMonth.set(String(row.fee_month), row);
  for (const item of debtMonths) {
    const period = byMonth.get(item.month);
    if (!period) continue;
    item.opening = money(period.opening);
    item.ledgerReceivable = money(period.receivable);
    item.collectedInMonth = money(period.collected_in_month);
    item.prepaidApplied = money(period.prepaid_applied);
    item.ledgerRemaining = money(period.remaining);
  }
  const debtMonth = debtMonths.some((item) => item.month === requested) ? String(requested) : (debtMonths[0]?.month ?? "");
  if (!debtMonth) return { debts: [] as Debt[], debtMonths, debtMonth };
  const debtRows = await listedMonth(projectId, debtMonth);
  const debts = debtRows
    .filter((row) => !row.removed)
    .map(
      (row): Debt => ({
        ...base(row),
        unitCode: String(row.unit_code),
        unitName: String(row.unit_name ?? ""),
        feeMonth: String(row.fee_month),
        receivable: money(row.receivable),
        collected: money(row.collected),
        remaining: money(row.remaining),
        detail: String(row.detail ?? ""),
        prepaid: Boolean(row.prepaid),
        removed: false,
        source: String(row.source ?? "hub"),
      }),
    );
  return { debts, debtMonths, debtMonth };
}

async function listedMonth(projectId: string, feeMonth: string) {
  const size = 1000;
  const out: Row[] = [];
  for (let from = 0; from < 8000; from += size) {
    const { data, error } = await db()
      .from("hub_debts")
      .select("*")
      .eq("project_id", projectId)
      .eq("fee_month", feeMonth)
      .eq("removed", false)
      .order("unit_code", { ascending: true })
      .range(from, from + size - 1);
    if (error) throw new Error("Không đọc được dữ liệu");
    const chunk = (data || []) as Row[];
    out.push(...chunk);
    if (chunk.length < size) break;
  }
  if (out.length === 8000) {
    const probe = await db().from("hub_debts").select("id").eq("project_id", projectId).eq("fee_month", feeMonth).eq("removed", false).range(8000, 8000);
    if (probe.error) throw new Error("Không xác định được tổng số dòng công nợ.");
    if ((probe.data || []).length) throw new Error("Dữ liệu công nợ vượt giới hạn tải. Cần chia trang trước khi xem đầy đủ.");
  }
  return out;
}

async function loadPatrolScans(moduleId: string, projectId: string, userId: string, requested?: string) {
  if (moduleId === "patrol-field") {
    const [count, list] = await Promise.all([
      db().from("hub_scans").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("created_by", userId),
      db().from("hub_scans").select("*").eq("project_id", projectId).eq("created_by", userId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(80),
    ]);
    if (count.error || list.error || typeof count.count !== "number") throw new Error("Không đọc được dữ liệu");
    return { rows: (list.data || []) as Row[], total: count.count, date: "", aggregated: false };
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(requested || "") ? String(requested) : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const summary = await db().rpc("hub_patrol_scan_summary", { p_project: projectId, p_date: date });
  if (summary.error || !Array.isArray(summary.data)) throw new Error("Không đọc được số liệu tuần tra.");
  // Tổng trong ngày đang xem, lấy từ số gộp (không đếm lại cả bảng lượt quét mỗi lần mở trang).
  const total = (summary.data as Row[]).reduce((sum, row) => sum + Number(row.scan_count || 0), 0);
  return { rows: summary.data as Row[], total, date, aggregated: true };
}

function scanFromRow(row: Row): Scan {
  return {
    ...base(row),
    pointId: String(row.point_id), pointCode: String(row.point_code), shift: String(row.shift),
    businessDate: String(row.business_date), submissionId: String(row.submission_id),
    note: String(row.note ?? ""), photoKey: String(row.photo_key ?? ""),
    scanMethod: row.scan_method === "qr" ? "qr" : "manual",
    manualReason: String(row.manual_reason ?? ""),
    scannedAt: String(row.scanned_at ?? row.created_at ?? ""),
    flags: Array.isArray(row.flags) ? row.flags.map(String) : [],
  };
}

export type ScanCursor = { createdAt: string; id: string };

export type PatrolProgressPoint = { pointId: string; valid: number; mine: boolean; lastAt: string };

/** Tiến độ một ca cho người đi quét: điểm nào đã có lượt hợp lệ (của cả đội), điểm nào có lượt của chính mình. Không trả tên người khác. */
export async function readPatrolProgressRemote(projectId: string, user: HubUser, date: string, shift: string) {
  requireModule(user, "patrol-field", projectId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !shift || shift.length > 40) throw new Error("Ngày hoặc ca không hợp lệ.");
  const rows = await readPages<Row>(async (from, to) => await db().from("hub_scans").select("id,point_id,created_by,valid,scanned_at,created_at", { count: "exact" })
    .eq("project_id", projectId).eq("business_date", date).eq("shift", shift)
    .order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to), "lượt quét trong ca", 6000);
  const byPoint = new Map<string, PatrolProgressPoint>();
  for (const row of rows) {
    const pointId = String(row.point_id);
    const item = byPoint.get(pointId) ?? { pointId, valid: 0, mine: false, lastAt: "" };
    if (row.valid !== false) item.valid += 1;
    if (row.created_by === user.id) item.mine = true;
    const at = String(row.scanned_at ?? row.created_at ?? "");
    if (at > item.lastAt) item.lastAt = at;
    byPoint.set(pointId, item);
  }
  return { date, shift, points: [...byPoint.values()] };
}

export async function readPatrolScanPageRemote(projectId: string, user: HubUser, before: ScanCursor | null, date = "") {
  requireModule(user, "patrol-field", projectId);
  const own = db().from("hub_scans").select("*")
    .eq("project_id", projectId).eq("created_by", user.id);
  const filtered = date ? own.eq("business_date", date) : own;
  const older = before ? filtered.or(`created_at.lt.${before.createdAt},and(created_at.eq.${before.createdAt},id.lt.${before.id})`) : filtered;
  const countOwn = db().from("hub_scans").select("id", { count: "exact", head: true })
    .eq("project_id", projectId).eq("created_by", user.id);
  const countFiltered = date ? countOwn.eq("business_date", date) : countOwn;
  const [page, counted] = await Promise.all([
    older.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(81),
    countFiltered,
  ]);
  if (page.error || counted.error || typeof counted.count !== "number") throw new Error("Không tải được lịch sử quét.");
  const rows = (page.data || []) as Row[];
  return { scans: rows.slice(0, 80).map(scanFromRow), total: counted.count, hasMore: rows.length > 80 };
}

/** Quản lý xem từng lượt (kèm ảnh) của một điểm trong một ca, để đối chiếu người quét có đứng tại khu vực. */
export async function readPatrolPointScansRemote(projectId: string, user: HubUser, date: string, shift: string, pointId: string) {
  requirePermission(user, projectId, "patrol.read");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[a-z0-9-]{1,40}$/.test(shift) || !/^[A-Za-z0-9_-]{1,128}$/.test(pointId)) throw new Error("Yêu cầu không hợp lệ.");
  const { data, error } = await db().from("hub_scans").select("*")
    .eq("project_id", projectId).eq("business_date", date).eq("shift", shift).eq("point_id", pointId)
    .order("scanned_at", { ascending: false }).limit(50);
  if (error) throw new Error("Không tải được lượt quét của điểm.");
  return { scans: ((data || []) as Row[]).map(scanFromRow) };
}

export async function readDeskRemote(moduleId: string, projectId: string, user: HubUser, feeMonth?: string, scanDate?: string): Promise<DeskData> {
  requireModule(user, moduleId, projectId);
  const allowed = deskFields(moduleId, user, projectId);
  const residentIds = moduleId === "cs-resident" && !hasFullBusinessAccess(user) ? await residentUnitIds(user, projectId) : null;
  const load = (field: keyof DeskData, table: string, ordered = true) => {
    if (!allowed.has(field)) return Promise.resolve([] as Row[]);
    if (field === "tickets" && residentIds && !residentIds.length) return Promise.resolve([] as Row[]);
    let filters: Record<string, string> | undefined;
    if (field === "tickets" && moduleId === "cs-resident" && !hasFullBusinessAccess(user)) filters = { created_by: user.id };
    else if (field === "groups" || field === "settings") filters = { module_id: moduleId };
    return ordered ? rows(table, projectId, filters, field === "tickets" && residentIds ? { unit_id: residentIds } : undefined) : plain(table, projectId, filters);
  };
  const [
    reportRows,
    pointRows,
    scanPack,
    issueRows,
    ticketRows,
    budgetRows,
    proposalRows,
    taskRows,
    unitRows,
    shiftRows,
    routeRows,
    groupRows,
    spendRows,
    opsRows,
    rosterRows,
    settingRows,
    debtPack,
  ] = await Promise.all([
    load("reports", "hub_reports"),
    load("points", "hub_points"),
    allowed.has("scans") ? loadPatrolScans(moduleId, projectId, user.id, scanDate) : Promise.resolve({ rows: [] as Row[], total: 0, date: "", aggregated: false }),
    load("issues", "hub_issues"),
    load("tickets", "hub_tickets"),
    load("budgets", "hub_budgets"),
    load("proposals", "hub_proposals"),
    load("tasks", "hub_tasks"),
    load("units", "hub_units", false),
    load("shifts", "hub_shifts"),
    load("routes", "hub_routes"),
    load("groups", "hub_groups"),
    load("spends", "hub_spends"),
    load("ops", "hub_ops_lines"),
    load("roster", "hub_roster"),
    load("settings", "hub_settings", false),
    allowed.has("debts") ? loadDebtMonth(projectId, feeMonth) : Promise.resolve({ debts: [] as Debt[], debtMonths: [] as DebtMonth[], debtMonth: "" }),
  ]);

  // A shared flag is not permission to cross project boundaries.
  const allTasks = taskRows;

  const reportIds = reportRows.map((row) => String(row.id));
  const ticketIds = ticketRows.map((row) => String(row.id));
  const taskIds = allTasks.map((row) => String(row.id));
  const routeIds = routeRows.map((row) => String(row.id));
  const [sections, messages, comments, stops] = await Promise.all([
    children("hub_report_sections", "report_id", reportIds, "position"),
    children("hub_ticket_messages", "ticket_id", ticketIds, "at"),
    children("hub_task_comments", "task_id", taskIds, "at"),
    children("hub_route_points", "route_id", routeIds, "position"),
  ]);
  const grouped = (items: Row[], column: string) => {
    const index = new Map<string, Row[]>();
    for (const item of items) {
      const key = String(item[column]);
      const bucket = index.get(key);
      if (bucket) bucket.push(item);
      else index.set(key, [item]);
    }
    return index;
  };
  const sectionsByReport = grouped(sections, "report_id");
  const messagesByTicket = grouped(messages, "ticket_id");
  const commentsByTask = grouped(comments, "task_id");
  const stopsByRoute = grouped(stops, "route_id");

  const reports: Report[] = reportRows.map((row) => ({
    ...base(row),
    month: String(row.month),
    status: row.status === "locked" ? "locked" : "draft",
    lockedAt: row.locked_at ? String(row.locked_at) : undefined,
    snapshot: snapshotOf(row.snapshot),
    sections: (sectionsByReport.get(String(row.id)) || [])
      .map(
        (item): ReportSection => ({
          id: String(item.id),
          title: String(item.title),
          note: String(item.note ?? ""),
          done: Boolean(item.done),
        }),
      ),
  }));

  const points: Point[] = pointRows.map((row) => ({
    ...base(row),
    code: String(row.code),
    name: String(row.name),
    zone: String(row.zone ?? ""),
    floor: String(row.floor ?? ""),
    active: Boolean(row.active),
    qrToken: moduleId === "patrol-admin" && hasPermission(user, projectId, "patrol.manage") ? String(row.qr_token ?? "") : "",
  }));

  const scans: Scan[] = scanPack.aggregated ? scanPack.rows.map((row, index) => ({
    id: `summary-${index}`, projectId, createdAt: "", createdBy: "", createdName: "",
    pointId: String(row.point_id), pointCode: "", shift: String(row.shift), businessDate: scanPack.date,
    submissionId: "", note: "", photoKey: "", scanMethod: "qr", manualReason: "",
    count: Number(row.scan_count || 0),
    validCount: row.valid_count === undefined || row.valid_count === null ? Number(row.scan_count || 0) : Number(row.valid_count),
  })) : scanPack.rows.map(scanFromRow);

  const issues: FieldIssue[] = issueRows.map((row) => ({
    ...base(row),
    code: String(row.code),
    title: String(row.title),
    place: String(row.place ?? ""),
    assignee: String(row.assignee ?? ""),
    due: String(row.due ?? ""),
    status: row.status === "done" ? "done" : "open",
    closedAt: row.closed_at ? String(row.closed_at) : undefined,
    pointId: String(row.point_id ?? ""),
    severity: String(row.severity ?? ""),
    photoKey: String(row.photo_key ?? ""),
  }));

  const hideInternal = !hasFullBusinessAccess(user) && user.audiences.includes("resident") && !user.audiences.includes("staff");
  const tickets: Ticket[] = ticketRows.map((row) => ({
    ...base(row),
    unit: String(row.unit),
    category: String(row.category || "Khác"),
    title: String(row.title),
    body: String(row.body ?? ""),
    priority: row.priority === "cao" ? "cao" : "thuong",
    status: (row.status === "doing" || row.status === "done" ? row.status : "new") as Ticket["status"],
    assignee: String(row.assignee ?? ""),
    messages: (messagesByTicket.get(String(row.id)) || [])
      .filter((item) => !(hideInternal && item.internal))
      .map(
        (item): TicketMessage => ({
          at: String(item.at),
          by: String(item.by_id),
          name: String(item.name),
          text: String(item.text),
          internal: Boolean(item.internal),
        }),
      ),
  }));
  const ticketUnitById = new Map(ticketRows.map(row => [String(row.id), String(row.unit_id || "")]));
  const ownTickets = residentIds ? tickets.filter(ticket => ticket.createdBy === user.id && residentIds.includes(ticketUnitById.get(ticket.id) || "")) : tickets;

  const debts = debtPack.debts;

  const budgets: Budget[] = budgetRows.map((row) => ({
    ...base(row),
    code: String(row.code ?? ""),
    name: String(row.name),
    month: String(row.month),
    planned: money(row.planned),
    spent: money(row.spent),
    note: String(row.note ?? ""),
    status: row.status === "approved" ? "approved" : "draft",
  }));

  const proposals: Proposal[] = proposalRows.map((row) => ({
    ...base(row),
    title: String(row.title),
    amount: money(row.amount),
    reason: String(row.reason ?? ""),
    status:
      row.status === "submitted" || row.status === "approved" || row.status === "rejected" ? row.status : "draft",
  }));

  const tasks: TaskItem[] = allTasks.map((row) => ({
    ...base(row),
    title: String(row.title),
    detail: String(row.detail ?? ""),
    assignee: String(row.assignee ?? ""),
    due: String(row.due ?? ""),
    status: (row.status === "doing" || row.status === "done" || row.status === "cancel" ? row.status : "open") as TaskItem["status"],
    comments: (commentsByTask.get(String(row.id)) || [])
      .map(
        (item): TaskNote => ({
          at: String(item.at),
          by: String(item.by_id),
          name: String(item.name),
          text: String(item.text),
        }),
      ),
  }));

  const units: Unit[] = unitRows.map((row) => ({
    id: String(row.id),
    projectId: String(row.project_id),
    code: String(row.code),
    name: String(row.name ?? ""),
  }));

  const shifts: ShiftRow[] = shiftRows.map((row) => ({
    ...base(row),
    code: String(row.code),
    name: String(row.name),
    startLabel: String(row.start_label ?? ""),
    endLabel: String(row.end_label ?? ""),
    note: String(row.note ?? ""),
    roundMinutes: row.round_minutes === null || row.round_minutes === undefined ? null : Number(row.round_minutes),
  }));

  const routes: RouteRow[] = routeRows.map((row) => ({
    ...base(row),
    name: String(row.name),
    zone: String(row.zone ?? ""),
    note: String(row.note ?? ""),
    pointIds: (stopsByRoute.get(String(row.id)) || []).map((stop) => String(stop.point_id)),
  }));

  const settings: SettingRow[] = settingRows.map((row) => ({
    projectId: String(row.project_id),
    moduleId: String(row.module_id),
    key: String(row.key),
    value: String(row.value ?? ""),
  }));

  const groups: GroupRow[] = groupRows.map((row) => ({
    ...base(row),
    moduleId: String(row.module_id),
    name: String(row.name),
    note: String(row.note ?? ""),
  }));

  const spends: Spend[] = spendRows.map((row) => ({
    ...base(row),
    budgetId: row.budget_id ? String(row.budget_id) : null,
    name: String(row.name),
    month: String(row.month),
    amount: money(row.amount),
    note: String(row.note ?? ""),
  }));

  const ops: OpsLine[] = opsRows.map((row) => ({
    ...base(row),
    name: String(row.name),
    month: String(row.month),
    note: String(row.note ?? ""),
  }));

  const roster: RosterRow[] = rosterRows.map((row) => ({
    ...base(row),
    person: String(row.person),
    groupId: row.group_id ? String(row.group_id) : null,
    groupName: String(row.group_name ?? ""),
    note: String(row.note ?? ""),
  }));

  return scopeDesk({
    reports,
    points,
    scans,
    scanTotal: scanPack.total,
    scanDate: scanPack.date,
    issues,
    tickets: ownTickets,
    debts,
    debtMonths: debtPack.debtMonths,
    debtMonth: debtPack.debtMonth,
    budgets,
    proposals,
    tasks,
    units,
    shifts,
    routes,
    settings,
    groups,
    spends,
    ops,
    roster,
  }, moduleId, user, projectId);
}

function snapshotOf(value: unknown): Report["snapshot"] {
  if (!value || typeof value !== "object") return undefined;
  const row = value as Record<string, unknown>;
  return {
    openIssues: Number(row.openIssues ?? 0),
    debtLines: Number(row.debtLines ?? 0),
    budgetLines: Number(row.budgetLines ?? 0),
  };
}

async function children(table: string, column: string, ids: string[], order: string) {
  if (ids.length === 0) return [] as Row[];
  const rows: Row[] = [];
  for (let start = 0; start < ids.length; start += 200) {
    const group = ids.slice(start, start + 200);
    const pageRows = await readPages<Row>(async (from, to) => {
      let query = db().from(table).select("*", { count: "exact" }).in(column, group).order(order, { ascending: true });
      if (table === "hub_route_points") query = query.order("route_id", { ascending: true }).order("point_id", { ascending: true });
      else if (order !== "id") query = query.order("id", { ascending: true });
      const result = await query.range(from, to);
      return { data: result.data as Row[] | null, count: result.count, error: result.error };
    }, "dữ liệu chi tiết");
    rows.push(...pageRows);
    if (rows.length > 5000) throw new DataLimitExceeded("Dữ liệu chi tiết vượt giới hạn 5000 dòng. Cần lọc hoặc chia trang trên giao diện.");
  }
  return rows;
}

export async function listEventsRemote(user: HubUser, projectId: string | string[]): Promise<HubEvent[]> {
  const ids = Array.isArray(projectId) ? projectId : [projectId];
  for (const id of ids) requireProject(user, id);
  if (!ids.length) return [];
  const residentOnly = user.audiences.includes("resident") && !user.audiences.includes("staff") && !hasFullBusinessAccess(user);
  let query = db().from("hub_events").select("*").in("project_id", ids).order("at", { ascending: false }).limit(ids.length > 1 ? 400 : 200);
  if (residentOnly) query = query.eq("actor_id", user.id);
  const { data, error } = await query;
  if (error) throw new Error("Không đọc được nhật ký");
  return ((data || []) as Row[])
    .filter((row) => canOpenModule(user, String(row.module_id), String(row.project_id)))
    .map((row) => ({
      id: String(row.id),
      projectId: String(row.project_id),
      moduleId: String(row.module_id),
      at: String(row.at),
      actorId: String(row.actor_id),
      name: String(row.name),
      title: String(row.title),
      detail: String(row.detail ?? ""),
    }));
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

async function ensureUnit(projectId: string, code: string, name: string) {
  const existing = await db().from("hub_units").select("id, name").eq("project_id", projectId).eq("code", code).maybeSingle();
  if (existing.error) throw new Error("Không lưu được");
  if (existing.data) {
    if (name && !existing.data.name) {
      const { error } = await db().from("hub_units").update({ name }).eq("id", existing.data.id);
      fail(error);
    }
    return String(existing.data.id);
  }
  const id = crypto.randomUUID();
  const { error } = await db().from("hub_units").insert({ id, project_id: projectId, code, name });
  fail(error, "Căn này đã có");
  return id;
}

function stamp(user: HubUser, projectId: string) {
  return {
    id: crypto.randomUUID(),
    project_id: projectId,
    created_at: now(),
    created_by: user.id,
    created_name: user.name,
  };
}

async function one(table: string, id: unknown, projectId: string) {
  const { data, error } = await db().from(table).select("*").eq("id", String(id ?? "")).eq("project_id", projectId).maybeSingle();
  if (error) throw new Error("Không đọc được dữ liệu");
  return (data as Row | null) ?? null;
}

export async function applyWorkRemote(
  user: HubUser,
  moduleId: string,
  projectId: string,
  action: string,
  payload: Record<string, unknown>,
) {
  requireWorkAction(user, moduleId, projectId, action, payload);
  if (!projectId) throw new Error("Chưa chọn tòa");

  if (moduleId === "bmb" && action === "report.create") {
    const month = text(payload.month, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Chọn tháng theo dạng năm-tháng");
    const report = stamp(user, projectId);
    const { error } = await db().from("hub_reports").insert({ ...report, month, status: "draft" });
    fail(error, "Kỳ này đã mở");
    const sections = REPORT_SECTIONS.map((title, position) => ({
      id: crypto.randomUUID(),
      report_id: report.id,
      title,
      note: "",
      done: false,
      position,
    }));
    const inserted = await db().from("hub_report_sections").insert(sections);
    fail(inserted.error);
    await log(user, projectId, moduleId, "Mở kỳ báo cáo", month);
    return { ok: true };
  }

  if (moduleId === "bmb" && action === "report.section") {
    const report = await one("hub_reports", payload.id, projectId);
    if (!report) throw new Error("Không thấy kỳ");
    if (report.status === "locked") throw new Error("Kỳ đã khóa");
    const { data, error } = await db()
      .from("hub_report_sections")
      .update({ done: Boolean(payload.done), note: text(payload.note, 500) })
      .eq("id", String(payload.sectionId ?? ""))
      .eq("report_id", report.id)
      .select("title")
      .maybeSingle();
    fail(error);
    if (!data) throw new Error("Không thấy mục");
    await log(user, projectId, moduleId, "Cập nhật mục báo cáo", `${report.month} · ${data.title}`);
    return { ok: true };
  }

  if (moduleId === "bmb" && action === "report.lock") {
    const report = await one("hub_reports", payload.id, projectId);
    if (!report) throw new Error("Không thấy kỳ");
    const [openIssues, debtLines, budgetLines] = await Promise.all([
      count("hub_issues", projectId, { status: "open" }),
      count("hub_debts", projectId, { removed: false }),
      // Dòng ngân sách đã xóa không tính vào ảnh chụp báo cáo.
      count("hub_budgets", projectId, undefined, { status: "deleted" }),
    ]);
    const { error } = await db()
      .from("hub_reports")
      .update({
        status: "locked",
        locked_at: now(),
        snapshot: { openIssues, debtLines, budgetLines },
      })
      .eq("id", report.id)
      .eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Khóa kỳ báo cáo", String(report.month));
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "patrol.close") {
    const businessDate = text(payload.businessDate, 10);
    const shift = text(payload.shift, 40);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(businessDate) || !/^[a-z0-9-]{1,40}$/.test(shift)) throw new Error("Chọn ngày và ca hợp lệ.");
    const { data, error } = await db().rpc("hub_close_patrol_shift", {
      p_project: projectId, p_date: businessDate, p_shift: shift, p_actor: user.id, p_actor_name: user.name,
    });
    if (error) {
      if (/INVALID_PATROL_DATE/.test(error.message)) throw new Error("Không thể chốt ngày trong tương lai hoặc ngày không hợp lệ.");
      if (/INVALID_PATROL_SHIFT/.test(error.message)) throw new Error("Ca không còn trong dự án này.");
      if (/PATROL_SHIFT_NOT_ENDED/.test(error.message)) throw new Error("Ca chưa hết giờ. Chỉ chốt được sau giờ kết thúc ca.");
      throw new Error("Không chốt được ca. Vui lòng thử lại.");
    }
    if (data === true) await log(user, projectId, moduleId, "Chốt ca tuần tra", `${businessDate} · ${shift}`);
    return { ok: true, alreadyClosed: data !== true };
  }

  if (moduleId === "patrol-admin" && action === "point.create") {
    const code = text(payload.code, 40).toUpperCase();
    const name = text(payload.name, 80);
    if (!code || !name) throw new Error("Cần mã và tên điểm");
    const { error } = await db().from("hub_points").insert({
      ...stamp(user, projectId),
      code,
      name,
      zone: text(payload.zone, 40),
      floor: text(payload.floor, 20),
      active: true,
    });
    fail(error, "Mã điểm đã có, không nhập đè");
    await log(user, projectId, moduleId, "Thêm điểm QR", `${code} · ${name}`);
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "point.toggle") {
    const point = await one("hub_points", payload.id, projectId);
    if (!point) throw new Error("Không thấy điểm");
    const active = !point.active;
    const { error } = await db().from("hub_points").update({ active }).eq("id", point.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, active ? "Mở lại điểm" : "Ngưng điểm", String(point.code));
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "point.rotate") {
    const point = await one("hub_points", payload.id, projectId);
    if (!point) throw new Error("Không thấy điểm");
    const { error } = await db().from("hub_points").update({ qr_token: crypto.randomUUID() }).eq("id", point.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Thay mã QR điểm", String(point.code));
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "alert.seen") {
    const id = text(payload.id, 80);
    const query = db().from("hub_patrol_alerts").update({ seen_at: now(), seen_by: user.id, seen_name: user.name }).eq("project_id", projectId);
    const { error } = await (id === "all" ? query.is("seen_at", null) : query.eq("id", id));
    fail(error);
    return { ok: true };
  }

  if ((moduleId === "patrol-admin" || moduleId === "patrol-field") && action === "issue.create") {
    const code = text(payload.code, 20);
    if (!ISSUE_TYPES.some((item) => item.code === code)) throw new Error("Chọn loại phiếu");
    const title = text(payload.title, 120);
    if (!title) throw new Error("Cần nội dung phiếu");
    const severity = text(payload.severity, 20);
    if (severity && !ISSUE_SEVERITIES.some(item => item.code === severity)) throw new Error("Mức độ không hợp lệ");
    let place = text(payload.place, 80);
    let pointId: string | null = null;
    if (payload.pointId) {
      const point = await one("hub_points", payload.pointId, projectId);
      if (!point) throw new Error("Điểm không thuộc dự án này");
      pointId = String(point.id);
      if (!place) place = [point.code, point.name, point.zone, point.floor].map(value => String(value ?? "").trim()).filter(Boolean).join(" · ").slice(0, 80);
    }
    const photoKey = text(payload.photoKey, 80);
    if (photoKey) {
      if (!photoKeyFor(projectId, photoKey)) throw new Error("Ảnh không thuộc tòa này.");
      const signed = await db().storage.from("field-photos").createSignedUrl(photoKey, 30);
      if (signed.error || !signed.data?.signedUrl) throw new Error("Không thấy ảnh vừa tải.");
    }
    const row = stamp(user, projectId);
    const { error } = await db().from("hub_issues").insert({
      ...row,
      code,
      title,
      place,
      assignee: text(payload.assignee, 80),
      due: text(payload.due, 10),
      status: "open",
      point_id: pointId,
      scan_submission_id: text(payload.scanSubmissionId, 80),
      severity,
      photo_key: photoKey || null,
    });
    fail(error);
    const severityLabel = ISSUE_SEVERITIES.find(item => item.code === severity)?.label;
    await log(user, projectId, moduleId, "Mở phiếu hiện trường", `${code} · ${title}${severityLabel ? ` · ${severityLabel}` : ""}`);
    if (moduleId === "patrol-field") await log(user, projectId, "patrol-admin", "Mở phiếu hiện trường", `${code} · ${title}${severityLabel ? ` · ${severityLabel}` : ""}`);
    // Mức cao và khẩn: báo ngay cho quản lý trên bảng cảnh báo tuần tra.
    if (severity === "cao" || severity === "khan") {
      const alert = await db().from("hub_patrol_alerts").insert({
        project_id: projectId, kind: "issue", ref_id: row.id,
        title: `${severityLabel}: ${title}${place ? ` · ${place}` : ""}`.slice(0, 200),
        detail: { issueId: row.id, severity, place, by: user.name, photoKey: photoKey || "" },
      });
      if (alert.error) throw new Error("Đã lưu phiếu nhưng chưa gửi được cảnh báo cho quản lý. Hãy gọi trực tiếp.");
    }
    return { ok: true, id: row.id };
  }

  if (moduleId === "patrol-admin" && action === "issue.close") {
    const issue = await one("hub_issues", payload.id, projectId);
    if (!issue) throw new Error("Không thấy phiếu");
    const { error } = await db()
      .from("hub_issues")
      .update({ status: "done", closed_at: now() })
      .eq("id", issue.id)
      .eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Đóng phiếu", String(issue.title));
    return { ok: true };
  }

  if (moduleId === "patrol-field" && action === "scan.create") {
    const submissionId = text(payload.submissionId, 80);
    if (!submissionId) throw new Error("Thiếu mã lần gửi");
    const point = await one("hub_points", payload.pointId, projectId);
    if (!point || !point.active) throw new Error("Điểm không còn mở");
    const qrToken = text(payload.qrToken, 80);
    if (qrToken && qrToken !== String(point.qr_token || "")) throw new AccessDenied("Mã QR không khớp điểm này hoặc đã được thay.");
    const scanMethod = qrToken ? "qr" : "manual";
    const manualReason = scanMethod === "manual" ? text(payload.manualReason, 200) : "";
    const photoKey = text(payload.photoKey, 80);
    if (scanMethod === "manual") {
      requirePermission(user, projectId, "field.manual");
      if (manualReason.length < 8) throw new Error("Nêu lý do chọn điểm thủ công, ít nhất 8 ký tự.");
    }
    // Mỗi lượt phải có ảnh chụp tại chỗ: bằng chứng người quét đứng ở khu vực.
    if (!photoKey) throw new Error("Mỗi lượt quét cần chụp ảnh tại điểm bằng camera.");
    const flags: string[] = scanMethod === "manual" ? ["manual"] : [];
    // Giờ quét: lấy giờ trên máy (lượt giữ khi mất mạng vẫn giữ đúng giờ), nhưng không tin giờ ở tương lai.
    const receivedAt = new Date();
    const claimed = Number(payload.scannedAt);
    let scannedAt = Number.isFinite(claimed) && claimed > 0 ? new Date(claimed) : receivedAt;
    if (scannedAt.getTime() > receivedAt.getTime() + MAX_FUTURE_SKEW_MIN * 60000) { flags.push("time_skew"); scannedAt = receivedAt; }
    if (receivedAt.getTime() - scannedAt.getTime() > MAX_SCAN_AGE_HOURS * 3600000) throw new Error("Lượt quét đã quá 24 giờ, không nhận nữa. Báo trưởng ca.");
    if (receivedAt.getTime() - scannedAt.getTime() > LATE_SYNC_MIN * 60000) flags.push("late_sync");
    const shift = text(payload.shift, 40);
    if (!/^[a-z0-9-]{1,40}$/.test(shift)) throw new Error("Ca không hợp lệ");
    const configuredShift = await db().from("hub_shifts").select("id,start_label,end_label").eq("project_id", projectId).eq("code", shift).maybeSingle();
    if (configuredShift.error) throw new Error("Không kiểm tra được ca");
    if (!configuredShift.data) throw new Error("Ca không còn trong dự án này");
    // Ngày nghiệp vụ do máy chủ tính theo giờ Việt Nam và giờ ca, không lấy theo máy người quét.
    const window = resolveShift(scannedAt, { startLabel: String(configuredShift.data.start_label ?? ""), endLabel: String(configuredShift.data.end_label ?? "") });
    let businessDate: string;
    if (window) {
      businessDate = window.businessDate;
      if (!window.inShift) flags.push("out_of_shift");
    } else {
      // Ca chưa đặt giờ: chỉ nhận hôm nay hoặc hôm qua (ca qua nửa đêm).
      businessDate = text(payload.businessDate, 10);
      const today = vnDate(scannedAt);
      if (businessDate !== today && businessDate !== addDays(today, -1)) throw new Error("Ca này chưa đặt giờ: chỉ ghi được cho hôm nay hoặc hôm qua.");
    }
    if (!photoKeyFor(projectId, photoKey)) throw new Error("Ảnh không thuộc tòa này.");
    const signed = await db().storage.from("field-photos").createSignedUrl(photoKey, 30);
    if (signed.error || !signed.data?.signedUrl) throw new Error("Không thấy ảnh vừa tải.");
    // Cùng người quét lại cùng điểm trong 2 phút: không ghi thêm lượt.
    const windowMs = DUPLICATE_WINDOW_MIN * 60000;
    const recent = await db().from("hub_scans").select("id,submission_id").eq("project_id", projectId).eq("created_by", user.id).eq("point_id", point.id)
      .gte("scanned_at", new Date(scannedAt.getTime() - windowMs).toISOString()).lte("scanned_at", new Date(scannedAt.getTime() + windowMs).toISOString()).limit(1);
    if (recent.error) throw new Error("Không kiểm tra được lượt quét trước");
    if ((recent.data || []).length) return { ok: true, duplicate: true, recent: String(recent.data![0].submission_id) !== submissionId };
    const { error } = await db().from("hub_scans").insert({
      ...stamp(user, projectId),
      point_id: point.id,
      point_code: point.code,
      shift,
      business_date: businessDate,
      submission_id: submissionId,
      note: text(payload.note, 240),
      photo_key: photoKey,
      scan_method: scanMethod,
      manual_reason: manualReason,
      scanned_at: scannedAt.toISOString(),
      flags,
    });
    if (error?.code === "23505") return { ok: true, duplicate: true };
    if (error?.code === "P0001" && /PATROL_SHIFT_CLOSED/.test(error.message || "")) throw new Error("Ca này đã chốt. Không thể gửi thêm lượt quét.");
    fail(error);
    await log(user, projectId, moduleId, "Quét điểm", `${point.code} · ${businessDate}${flags.length ? ` · ${flags.map(flag => SCAN_FLAG_LABELS[flag] || flag).join(", ")}` : ""}`);
    return { ok: true, duplicate: false, businessDate, flags };
  }

  if (moduleId === "cs-admin" && action === "sla.save") {
    const { responseHours, resolutionHours } = normalizeTicketSlaInput(payload.responseHours, payload.resolutionHours);
    const { error } = await db().from("hub_settings").upsert([
      { project_id: projectId, module_id: moduleId, key: "first_response_hours", value: responseHours },
      { project_id: projectId, module_id: moduleId, key: "resolution_hours", value: resolutionHours },
    ], { onConflict: "project_id,module_id,key" });
    fail(error);
    await log(user, projectId, moduleId, "Cập nhật thời hạn CSKH", `Phản hồi: ${responseHours || "chưa đặt"} giờ · Xử lý: ${resolutionHours || "chưa đặt"} giờ`);
    return { ok: true };
  }

  if ((moduleId === "cs-admin" || moduleId === "cs-resident") && action === "ticket.create") {
    const title = text(payload.title, 120);
    const unit = text(payload.unit, 40);
    if (!title || !unit) throw new Error("Cần căn và tiêu đề");
    const submissionId = typeof payload.submissionId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.submissionId)
      ? payload.submissionId : null;
    if (payload.submissionId && !submissionId) throw new Error("Mã lần gửi không hợp lệ.");
    const grantedUnit = moduleId === "cs-resident" ? (await residentUnits(user, projectId)).find(item => item.code === unit) : null;
    if (moduleId === "cs-resident" && !grantedUnit) throw new AccessDenied("Tài khoản chưa được cấp căn này.");
    const unitId = grantedUnit?.id || await ensureUnit(projectId, unit, "");
    const record = stamp(user, projectId);
    const { error } = await db().from("hub_tickets").insert({
      ...record,
      unit_id: unitId,
      unit,
      submission_id: submissionId,
      category: ["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"].includes(String(payload.category)) ? String(payload.category) : "Khác",
      title,
      body: text(payload.body, 800),
      priority: moduleId === "cs-resident" ? "thuong" : payload.priority === "cao" ? "cao" : "thuong",
      status: "new",
      assignee: "",
    });
    if (error?.code === "23505" && submissionId) {
      const existing = await db().from("hub_tickets").select("id,unit,title,body,category,priority")
        .eq("project_id", projectId).eq("created_by", user.id).eq("submission_id", submissionId).maybeSingle();
      fail(existing.error);
      if (existing.data) {
        const sameContent = existing.data.unit === unit && existing.data.title === title
          && existing.data.body === text(payload.body, 800)
          && existing.data.category === (["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"].includes(String(payload.category)) ? String(payload.category) : "Khác")
          && existing.data.priority === (moduleId === "cs-resident" ? "thuong" : payload.priority === "cao" ? "cao" : "thuong");
        if (!sameContent) throw new Error("Mã lần gửi đã dùng cho nội dung khác.");
        return { ok: true, duplicate: true, id: existing.data.id };
      }
    }
    fail(error);
    await log(user, projectId, moduleId, "Yêu cầu mới", `${unit} · ${title}`);
    if (moduleId === "cs-resident") await log(user, projectId, "cs-admin", "Yêu cầu mới", `${unit} · ${title}`);
    return { ok: true, duplicate: false, id: record.id };
  }

  if (moduleId === "cs-admin" && action === "ticket.update") {
    const ticket = await one("hub_tickets", payload.id, projectId);
    if (!ticket) throw new Error("Không thấy yêu cầu");
    const status = payload.status === "new" || payload.status === "doing" || payload.status === "done" ? payload.status : ticket.status;
    const { error } = await db()
      .from("hub_tickets")
      .update({ status, assignee: text(payload.assignee, 80) })
      .eq("id", ticket.id)
      .eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Cập nhật yêu cầu", String(ticket.title));
    return { ok: true };
  }

  if ((moduleId === "cs-admin" || moduleId === "cs-resident") && action === "ticket.message") {
    const ticket = await one("hub_tickets", payload.id, projectId);
    if (!ticket) throw new Error("Không thấy yêu cầu");
    if (moduleId === "cs-resident" && !hasFullBusinessAccess(user)) {
      const ids = await residentUnitIds(user, projectId);
      if (ticket.created_by !== user.id || !ids.includes(String(ticket.unit_id || ""))) throw new AccessDenied("Không có quyền với yêu cầu này.");
    }
    const message = text(payload.text, 500);
    if (!message) throw new Error("Nhập nội dung");
    const internal = moduleId === "cs-admin" && Boolean(payload.internal);
    const { error } = await db().from("hub_ticket_messages").insert({
      id: crypto.randomUUID(),
      ticket_id: ticket.id,
      at: now(),
      by_id: user.id,
      name: user.name,
      text: message,
      internal,
    });
    fail(error);
    await log(user, projectId, moduleId, internal ? "Ghi chú nội bộ" : "Trao đổi yêu cầu", String(ticket.title));
    return { ok: true };
  }

  if (moduleId === "finance" && action === "debt.save") {
    const unitCode = text(payload.unitCode, 40);
    const feeMonth = text(payload.feeMonth, 7);
    if (!unitCode || !/^\d{4}-\d{2}$/.test(feeMonth)) throw new Error("Cần mã căn và tháng phí");
    if (await feeMonthLocked(projectId, feeMonth)) throw new Error("Kỳ phí này đã khóa. Không ghi thêm dòng.");
    const receivable = parseMoney(payload.receivable);
    const collected = parseMoney(payload.collected);
    let remaining = parseMoney(payload.remaining);
    if (remaining === null && receivable !== null && collected !== null) remaining = receivable - collected;
    const unitName = text(payload.unitName, 80);
    const unitId = await ensureUnit(projectId, unitCode, unitName);
    const { error } = await db().from("hub_debts").insert({
      ...stamp(user, projectId),
      unit_id: unitId,
      unit_code: unitCode,
      unit_name: unitName,
      fee_month: feeMonth,
      receivable,
      collected,
      remaining,
      detail: text(payload.detail, 160),
      prepaid: Boolean(payload.prepaid),
      removed: false,
    });
    fail(error);
    await log(user, projectId, moduleId, "Nhập dòng công nợ", `${unitCode} · ${feeMonth}`);
    return { ok: true };
  }

  if (moduleId === "finance" && action === "debt.remove") {
    const debt = await one("hub_debts", payload.id, projectId);
    if (!debt) throw new Error("Không thấy dòng");
    if (await feeMonthLocked(projectId, String(debt.fee_month || ""))) throw new Error("Kỳ phí này đã khóa. Không xóa dòng cũ.");
    const { error } = await db().from("hub_debts").update({ removed: true }).eq("id", debt.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Gỡ dòng công nợ", String(debt.unit_code));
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
    const { error } = await db().from("hub_budgets").insert({
      ...stamp(user, projectId),
      code: text(payload.code, 40),
      name,
      month,
      planned,
      spent,
      note,
      status,
    });
    fail(error);
    await log(user, projectId, moduleId, "Ghi ngân sách", `${name} · ${month}`);
    return { ok: true };
  }

  if (moduleId === "finance" && action === "proposal.save") {
    const title = text(payload.title, 120);
    if (!title) throw new Error("Cần tiêu đề tờ trình");
    const status = payload.status === "submitted" ? "submitted" : "draft";
    if (payload.status === "approved" || payload.status === "rejected") throw new Error("Người lập không tự duyệt tờ trình khi tạo.");
    const { error } = await db().from("hub_proposals").insert({
      ...stamp(user, projectId),
      title,
      amount: parseMoney(payload.amount),
      reason: text(payload.reason, 500),
      status,
    });
    fail(error);
    await log(user, projectId, moduleId, "Tạo tờ trình", title);
    return { ok: true };
  }

  if (moduleId === "finance" && action === "proposal.status") {
    const proposal = await one("hub_proposals", payload.id, projectId);
    if (!proposal) throw new Error("Không thấy tờ trình");
    if (["approved", "rejected"].includes(String(proposal.status))) requirePermission(user, projectId, "budget.approve");
    if (payload.status !== "submitted" && payload.status !== "approved" && payload.status !== "rejected" && payload.status !== "draft") {
      throw new Error("Trạng thái không hợp lệ");
    }
    if (payload.status === "approved" || payload.status === "rejected") rejectSelfApproval(user.id, proposal.created_by, "tờ trình này");
    const { error } = await db()
      .from("hub_proposals")
      .update({ status: payload.status })
      .eq("id", proposal.id)
      .eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Đổi trạng thái tờ trình", `${proposal.title} · ${payload.status}`);
    return { ok: true };
  }

  if (moduleId === "tasks" && action === "task.create") {
    const title = text(payload.title, 120);
    if (!title) throw new Error("Cần tên việc");
    const { error } = await db().from("hub_tasks").insert({
      ...stamp(user, projectId),
      title,
      detail: text(payload.detail, 500),
      assignee: text(payload.assignee, 80) || user.name,
      due: text(payload.due, 10),
      status: "open",
    });
    fail(error);
    await log(user, projectId, moduleId, "Giao việc", title);
    return { ok: true };
  }

  if (moduleId === "tasks" && action === "task.status") {
    const task = await one("hub_tasks", payload.id, projectId);
    if (!task) throw new Error("Không thấy việc");
    requireTaskRecord(user, projectId, task);
    if (payload.status !== "open" && payload.status !== "doing" && payload.status !== "done" && payload.status !== "cancel" && payload.status !== "pause") {
      throw new Error("Trạng thái không hợp lệ");
    }
    const { error } = await db().from("hub_tasks").update({ status: payload.status }).eq("id", task.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Cập nhật việc", `${task.title} · ${payload.status}`);
    return { ok: true };
  }

  if (moduleId === "tasks" && action === "task.comment") {
    const task = await one("hub_tasks", payload.id, projectId);
    if (!task) throw new Error("Không thấy việc");
    requireTaskRecord(user, projectId, task);
    const message = text(payload.text, 500);
    if (!message) throw new Error("Nhập nội dung");
    const { error } = await db().from("hub_task_comments").insert({
      id: crypto.randomUUID(),
      task_id: task.id,
      at: now(),
      by_id: user.id,
      name: user.name,
      text: message,
    });
    fail(error);
    await log(user, projectId, moduleId, "Trao đổi việc", String(task.title));
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "shift.save") {
    const name = text(payload.name, 80);
    if (!name) throw new Error("Cần tên ca");
    const folded = name.toLowerCase();
    const code = folded === "ca sáng" || folded === "ca sang" ? "sang" : folded === "ca đêm" || folded === "ca dem" ? "dem" : slug(name);
    const startLabel = text(payload.startLabel, 5);
    const endLabel = text(payload.endLabel, 5);
    if ((startLabel || endLabel) && (!HHMM.test(startLabel) || !HHMM.test(endLabel))) throw new Error("Giờ ca cần dạng HH:MM, ví dụ 06:00 và 18:00.");
    if (startLabel && startLabel === endLabel) throw new Error("Giờ bắt đầu và kết thúc ca phải khác nhau.");
    const roundRaw = text(payload.roundMinutes, 5);
    const roundMinutes = roundRaw ? Number(roundRaw) : null;
    if (roundMinutes !== null && (!Number.isInteger(roundMinutes) || roundMinutes < 15 || roundMinutes > 1440)) throw new Error("Một vòng tuần tra cần từ 15 đến 1440 phút.");
    const fields = {
      start_label: startLabel,
      end_label: endLabel,
      note: text(payload.note, 200),
      round_minutes: roundMinutes,
    };
    if (payload.id) {
      const existing = await one("hub_shifts", payload.id, projectId);
      if (!existing) throw new Error("Không thấy ca");
      const { error } = await db().from("hub_shifts").update(fields).eq("id", existing.id).eq("project_id", projectId);
      fail(error);
      await log(user, projectId, moduleId, "Cập nhật ca", String(existing.name));
      return { ok: true };
    }
    if (code === "sang" || code === "dem") {
      const { error } = await db().from("hub_shifts").update(fields).eq("project_id", projectId).eq("code", code);
      fail(error);
      await log(user, projectId, moduleId, "Cập nhật ca", name);
      return { ok: true };
    }
    const { error } = await db().from("hub_shifts").insert({ ...stamp(user, projectId), code, name, ...fields });
    fail(error, "Ca này đã có");
    await log(user, projectId, moduleId, "Thêm ca", name);
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "shift.remove") {
    const shift = await one("hub_shifts", payload.id, projectId);
    if (!shift) throw new Error("Không thấy ca");
    if (shift.code === "sang" || shift.code === "dem") throw new Error("Hai ca quét này giữ lại");
    const used = await db().from("hub_scans").select("id").eq("project_id", projectId).eq("shift", String(shift.code)).limit(1);
    if (used.error) throw new Error("Không kiểm tra được ca");
    if (used.data?.length) throw new Error("Ca đã có lượt quét, không thể gỡ khỏi lịch sử.");
    const { error } = await db().from("hub_shifts").delete().eq("id", shift.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Gỡ ca", String(shift.name));
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "route.save") {
    const name = text(payload.name, 80);
    if (!name) throw new Error("Cần tên tuyến");
    const zone = text(payload.zone, 80);
    const note = text(payload.note, 200);
    const found = await db().from("hub_routes").select("id").eq("project_id", projectId).eq("name", name).maybeSingle();
    if (found.error) throw new Error("Không lưu được");
    let routeId = found.data ? String(found.data.id) : "";
    if (!routeId) {
      const created = stamp(user, projectId);
      const { error } = await db().from("hub_routes").insert({ ...created, name, zone, note });
      fail(error, "Tuyến này đã có");
      routeId = created.id;
    } else if (zone || note) {
      const { error } = await db().from("hub_routes").update({ zone, note }).eq("id", routeId).eq("project_id", projectId);
      fail(error);
    }
    const pointId = text(payload.pointId, 80);
    if (pointId) {
      const point = await one("hub_points", pointId, projectId);
      if (!point) throw new Error("Điểm không thuộc tòa này");
      const existing = await db().from("hub_route_points").select("position").eq("route_id", routeId);
      if (existing.error) throw new Error("Không lưu được");
      const position = (existing.data?.length ?? 0) + 1;
      const { error } = await db().from("hub_route_points").upsert(
        { route_id: routeId, point_id: point.id, position },
        { onConflict: "route_id,point_id", ignoreDuplicates: true },
      );
      fail(error);
    }
    await log(user, projectId, moduleId, "Ghi tuyến", name);
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "route.remove") {
    const route = await one("hub_routes", payload.id, projectId);
    if (!route) throw new Error("Không thấy tuyến");
    const { error } = await db().from("hub_routes").delete().eq("id", route.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Gỡ tuyến", String(route.name));
    return { ok: true };
  }

  if (moduleId === "patrol-admin" && action === "setting.save") {
    const key = text(payload.key, 60);
    if (!key) throw new Error("Cần tên mục");
    const { error } = await db().from("hub_settings").upsert(
      { project_id: projectId, module_id: moduleId, key, value: text(payload.value, 240) },
      { onConflict: "project_id,module_id,key" },
    );
    fail(error);
    await log(user, projectId, moduleId, "Lưu cài đặt", key);
    return { ok: true };
  }

  if ((moduleId === "cs-admin" || moduleId === "tasks") && action === "group.save") {
    const name = text(payload.name, 80);
    if (!name) throw new Error("Cần tên nhóm");
    const { error } = await db().from("hub_groups").insert({
      ...stamp(user, projectId),
      module_id: moduleId,
      name,
      note: text(payload.note, 200),
    });
    fail(error, "Nhóm này đã có");
    await log(user, projectId, moduleId, "Thêm nhóm", name);
    return { ok: true };
  }

  if ((moduleId === "cs-admin" || moduleId === "tasks") && action === "group.remove") {
    const group = await one("hub_groups", payload.id, projectId);
    if (!group || group.module_id !== moduleId) throw new Error("Không thấy nhóm");
    const { error } = await db().from("hub_groups").delete().eq("id", group.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Gỡ nhóm", String(group.name));
    return { ok: true };
  }

  if (moduleId === "finance" && action === "spend.save") {
    const name = text(payload.name, 80);
    const month = text(payload.month, 7);
    if (!name || !/^\d{4}-\d{2}$/.test(month)) throw new Error("Cần khoản và tháng");
    let budgetId: string | null = null;
    if (payload.budgetId) {
      const budget = await one("hub_budgets", payload.budgetId, projectId);
      if (!budget) throw new Error("Khoản ngân sách không thuộc tòa này");
      budgetId = String(budget.id);
    }
    const { error } = await db().from("hub_spends").insert({
      ...stamp(user, projectId),
      budget_id: budgetId,
      name,
      month,
      amount: parseMoney(payload.amount),
      note: text(payload.note, 240),
    });
    fail(error);
    await log(user, projectId, moduleId, "Ghi chi tiêu", `${name} · ${month}`);
    return { ok: true };
  }

  if (moduleId === "finance" && action === "spend.remove") {
    const spend = await one("hub_spends", payload.id, projectId);
    if (!spend) throw new Error("Không thấy dòng chi");
    const { error } = await db().from("hub_spends").delete().eq("id", spend.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Gỡ chi tiêu", String(spend.name));
    return { ok: true };
  }

  if (moduleId === "finance" && action === "ops.save") {
    const name = text(payload.name, 80);
    const month = text(payload.month, 7);
    if (!name || !/^\d{4}-\d{2}$/.test(month)) throw new Error("Cần khoản và tháng");
    const { error } = await db().from("hub_ops_lines").insert({
      ...stamp(user, projectId),
      name,
      month,
      note: text(payload.note, 300),
    });
    fail(error);
    await log(user, projectId, moduleId, "Ghi báo cáo vận hành", `${name} · ${month}`);
    return { ok: true };
  }

  if (moduleId === "finance" && action === "ops.remove") {
    const line = await one("hub_ops_lines", payload.id, projectId);
    if (!line) throw new Error("Không thấy dòng");
    const { error } = await db().from("hub_ops_lines").delete().eq("id", line.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Gỡ báo cáo vận hành", String(line.name));
    return { ok: true };
  }

  if (moduleId === "tasks" && action === "roster.save") {
    const person = text(payload.person, 80);
    if (!person) throw new Error("Cần tên người");
    const groupName = text(payload.groupName, 80);
    let groupId: string | null = null;
    if (groupName) {
      const found = await db()
        .from("hub_groups")
        .select("id")
        .eq("project_id", projectId)
        .eq("module_id", "tasks")
        .eq("name", groupName)
        .maybeSingle();
      if (found.error) throw new Error("Không lưu được");
      groupId = found.data ? String(found.data.id) : null;
    }
    const { error } = await db().from("hub_roster").insert({
      ...stamp(user, projectId),
      person,
      group_id: groupId,
      group_name: groupName,
      note: text(payload.note, 200),
    });
    fail(error);
    await log(user, projectId, moduleId, "Thêm người", person);
    return { ok: true };
  }

  if (moduleId === "tasks" && action === "roster.remove") {
    const person = await one("hub_roster", payload.id, projectId);
    if (!person) throw new Error("Không thấy người");
    const { error } = await db().from("hub_roster").delete().eq("id", person.id).eq("project_id", projectId);
    fail(error);
    await log(user, projectId, moduleId, "Gỡ người", String(person.person));
    return { ok: true };
  }

  throw new Error("Việc này chưa có trong module");
}

async function count(table: string, projectId: string, match?: Record<string, string | boolean>, exclude?: Record<string, string>) {
  let query = db().from(table).select("id", { count: "exact", head: true }).eq("project_id", projectId);
  if (match) {
    for (const [key, value] of Object.entries(match)) query = query.eq(key, value);
  }
  if (exclude) {
    for (const [key, value] of Object.entries(exclude)) query = query.neq(key, value);
  }
  const { count: total, error } = await query;
  if (error) throw new Error("Không đọc được dữ liệu");
  return total ?? 0;
}
