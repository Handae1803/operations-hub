import { isSystemAdmin, hasFullBusinessAccess } from "./role-levels";
import { knownUsers } from "./managed-accounts";
import { bulkApprovalNote } from "./approval";
import { reviewBudgetImport, type BudgetImportIssue } from "./budget-import";
import { reviewSpendImport, type SpendImportIssue } from "./spend-import";
import { reviewDebtImport, type DebtImportIssue, type DebtImportRow } from "./debt-import";
import { lockedDebtKeys, normalizeFeeMonth } from "./debt-lock";
import { createHash } from "crypto";
import { fastCodeOf, isOfficialFastCode } from "./fast-code-map";
import { catalogChildren, catalogDescendants, catalogTopGroup, isBudgetableRow, isGroupRow } from "./budget-catalog";
import { FINANCE_ATTACHMENT_BUCKET, FINANCE_ATTACHMENT_LIMIT, financeAttachmentType, financeAttachmentUrl, readFinanceAttachmentLines, spendAttachmentId, type FinanceAttachment } from "./finance-attachment";
import fs from "fs";
import path from "path";
import { supabaseAdmin } from "./db";
import { readPages } from "./paged-query";
import { AsyncLocalStorage } from "node:async_hooks";
import { AccessDenied, canApprovePlan, hasCode, hasPermission, projectsFor, requirePermission } from "./permissions";
import type { HubUser } from "./types";

const financeContext = new AsyncLocalStorage<{ actor: HubUser; permission: string; code?: string; plan?: boolean }>();
function financeActor() {
  const context = financeContext.getStore();
  if (!context) throw new AccessDenied();
  return context.actor;
}
function financeProjects() {
  const context = financeContext.getStore();
  if (!context) throw new AccessDenied();
  return projectsFor(context.actor).filter(project => hasPermission(context.actor, project.id, "finance.read") && hasPermission(context.actor, project.id, context.permission) && (!context.code || hasCode(context.actor, project.id, context.code)) && (!context.plan || canApprovePlan(context.actor, project.id))).map(project => project.id);
}
function allowFinanceProject(projectId: string) {
  if (!financeProjects().includes(projectId)) throw new AccessDenied();
}

const CALL_PERMISSIONS: Record<string, string> = {
  login: "finance.read", invalidateFinanceCache: "finance.read", ensureBudgetPlanFormat: "finance.configure",
  getAllPlansData: "budget.read", getPlans: "budget.read", getActuals: "spend.read", listDebtDbProjects: "debt.read", getDebtData: "debt.read", getDebtUnits: "debt.read", getDebtUnit: "debt.read",
  getAuditLog: "finance.audit", getUsers: "finance.read", saveUser: "finance.read", deleteUser: "finance.read",
  createBudgetPlan: "budget.write", updatePlanStatus: "budget.approve", approveAllPlans: "budget.approve", softDeletePlan: "budget.read",
  saveActual: "spend.write", updateActualStatus: "spend.approve", approveAllActuals: "spend.approve", softDeleteActual: "spend.delete",
  getOperationsReportData: "finance.read", getOperationsReportConfig: "finance.read", saveOperationsReportConfig: "finance.configure",
  getVendorLibrary: "finance.read", getProposalPdfSerifFont: "finance.read", pullDebtFromPms: "debt.write", pullDebtFromPmsAll: "debt.write", savePmsDebtCredentials: "finance.configure",
  previewBudgetImport: "budget.write", commitBudgetImport: "budget.write",
  previewSpendImport: "spend.write", commitSpendImport: "spend.write",
  previewDebtImport: "debt.write", commitDebtImport: "debt.write",
  listDebtLocks: "debt.read", lockDebtMonth: "debt.delete", unlockDebtMonth: "debt.delete",
  rollbackImportBatch: "finance.read",
  recordBudgetMinutes: "budget.read",
};

const CALL_CODES: Record<string, string> = {
  getDebtData: "F1", getDebtUnits: "F1", getDebtUnit: "F1", listDebtDbProjects: "F1", listDebtLocks: "F1", previewDebtImport: "F2", commitDebtImport: "F2", pullDebtFromPms: "F2", pullDebtFromPmsAll: "F2",
  lockDebtMonth: "F7", unlockDebtMonth: "F7",
  getAllPlansData: "F6", getPlans: "F6", getActuals: "F6", recordBudgetMinutes: "F6", getAuditLog: "F6", getOperationsReportData: "F6", getOperationsReportConfig: "F6",
  createBudgetPlan: "F3", previewBudgetImport: "F3", commitBudgetImport: "F3", previewSpendImport: "F3", commitSpendImport: "F3", saveActual: "F3", saveOperationsReportConfig: "F3", rollbackImportBatch: "F3",
  updatePlanStatus: "F4", approveAllPlans: "F4", updateActualStatus: "F4", approveAllActuals: "F4",
  softDeleteActual: "F7", getUsers: "F5", saveUser: "F5", deleteUser: "F5",
};

const LABELS: Record<string, string> = {
  sunrise: "Sunrise Tower",
  lakeview: "Lakeview Jardin",
  central: "Central Plaza",
  harbor: "Harbor Point",
  maplecourt: "Maplecourt",
  greenhome: "Green Home",
};

const IDS: Record<string, string> = {
  sunrise: "hub-debt-sunrise-00000001",
  lakeview: "hub-debt-lakeview-0000001",
  central: "hub-debt-central-plaza-00001",
  harbor: "hub-debt-harbor-haiphong-001",
  maplecourt: "hub-debt-maplecourt-0000001",
  greenhome: "hub-debt-greenhome-000001",
};

const BY_LABEL = Object.fromEntries(Object.entries(LABELS).map(([id, label]) => [label.toLowerCase(), id]));
const BY_DB = Object.fromEntries(Object.entries(IDS).map(([id, db]) => [db, id]));

type Row = Record<string, unknown>;

function db() {
  const client = supabaseAdmin();
  if (!client) throw new Error("Chưa nối database");
  return client;
}

function num(value: unknown) {
  if (value == null || value === "") return 0;
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function projectIdOf(label: string) {
  const key = String(label || "").trim().toLowerCase();
  return BY_LABEL[key] || "";
}

function resolveFinanceProject(label: string) {
  const direct = projectIdOf(label);
  if (direct) return direct;
  const key = String(label || "").trim().toLowerCase();
  if (key === "nam phúc" || key === "lakeview") return "lakeview";
  if (key === "maple court") return "maplecourt";
  return "";
}

function databases() {
  return Object.entries(IDS).filter(([id]) => financeProjects().includes(id)).map(([id, dbId]) => ({
    id: dbId,
    label: LABELS[id],
    name: LABELS[id],
    fileName: LABELS[id],
    spreadsheetId: dbId,
    pmsProjectId: "",
  }));
}

// Gộp nhóm hạng mục chỉ khác hoa/thường hoặc "&"/"and" (dữ liệu nhập từ nhiều sheet), giữ cách viết gặp đầu tiên.
const GROUP_NAMES = new Map<string, string>();
function canonicalGroup(name: string) {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) return clean;
  const key = clean.toLocaleLowerCase("vi").replace(/\s*&\s*/g, " and ");
  if (!GROUP_NAMES.has(key)) GROUP_NAMES.set(key, clean);
  return GROUP_NAMES.get(key)!;
}

function classifyPlan(note: string, cat?: Row) {
  const result = classifyPlanRaw(note, cat);
  return { ...result, l2: canonicalGroup(result.l2) };
}

function classifyPlanRaw(note: string, cat?: Row) {
  if (cat) {
    return {
      l1: String(cat.kind || ""),
      l2: String(cat.group_name || ""),
      fund: String(cat.fund || ""),
      fast: String(cat.fast_code || ""),
    };
  }
  const parts = note.split("|").map((part) => part.trim()).filter(Boolean);
  const head = (parts[0] || "").toUpperCase();
  if (head.includes("DOANH THU")) return { l1: "DOANH THU", l2: parts[1] || "", fund: "", fast: "" };
  if (head.includes("CHI PH")) return { l1: "CHI PHÍ", l2: parts[1] || "", fund: "", fast: "" };
  return { l1: "", l2: "", fund: "", fast: "" };
}

// The 2026 sheet import appended this boilerplate to every budget note; it adds nothing on screen.
const IMPORT_NOTE = "Số năm trên sheet ngân sách đang dùng.";
function displayNote(value: unknown) {
  return String(value || "").replace(IMPORT_NOTE, "").replace(/\s*·\s*$/, "").trim();
}

// B1-04/B1-05: who reviewed a budget line and why; a draft whose latest review was "Trả lại" shows as returned
// until its creator edits it again (the database keeps "draft", so the approval flow is unchanged).
function applyPlanTrail(plan: Record<string, unknown>, events: FinanceTrailEntry[]) {
  let review: FinanceTrailEntry | null = null;
  let edit: FinanceTrailEntry | null = null;
  for (const event of events) {
    if (event.title === "Duyệt ngân sách" || event.title === "Trả lại ngân sách") review = event;
    else edit = event;
  }
  if (edit && (edit.title === "Tạo ngân sách" || edit.title === "Sửa ngân sách")) {
    const note = edit.parts.slice(2).join(EVENT_SEP).trim();
    if (note) plan.RequestNote = note;
  }
  if (!review) return;
  plan.ReviewedBy = review.name;
  plan.ReviewedAt = review.at;
  plan.ReviewNote = review.reason;
  if (plan.Status === "Approved" && review.title === "Duyệt ngân sách") plan.ApprovedBy = review.name;
  const editedLater = edit && edit.at > review.at;
  if (plan.Status === "Pending" && review.title === "Trả lại ngân sách" && !editedLater) plan.Status = "Rejected";
}

function planFrom(row: Row, catalog: Map<string, Row>, trail?: Map<string, FinanceTrailEntry[]>) {
  const note = displayNote(row.note);
  const cat = catalog.get(String(row.code || "").trim().toUpperCase());
  const kind = classifyPlan(note, cat);
  const months = Array.from({ length: 12 }, (_, index) => num(row[`t${index + 1}`]));
  const monthSum = months.reduce((sum, item) => sum + item, 0);
  const sheetAnnual = num(row.planned);
  const annual = monthSum > 0 ? monthSum : sheetAnnual;
  const carry = num(row.carry);
  const plan: Record<string, unknown> = {
    PlanID: String(row.id),
    FiscalYear: Number(String(row.month || "2026").slice(0, 4)) || 2026,
    Project: String(row.sheet_project || LABELS[String(row.project_id)] || row.project_id),
    Code: String(row.code || ""),
    // Lines created on the Hub used to store the code as their name; show the catalog name instead.
    Name: String((row.name && String(row.name) !== String(row.code) ? row.name : "") || cat?.name || row.code || ""),
    NameEn: String(cat?.name_en || ""),
    ParentCode: String(cat?.parent_code || ""),
    IsGroup: cat?.is_group === true,
    SortOrder: num(cat?.sort_order),
    Fund: kind.fund,
    L1: kind.l1,
    L2: kind.l2,
    FastCode: fastCodeOf(row.code, kind.fast),
    AnnualTotal: sheetAnnual || annual,
    CarryOverAmount: carry,
    TotalBudget: annual + carry,
    BudgetType: String(row.budget_type || "Monthly"),
    Note: displayNote(row.note),
    Description: String(row.name || ""),
    Status: row.status === "approved" ? "Approved" : row.status === "deleted" ? "Deleted" : "Pending",
    RequestedBy: String(row.created_name || ""),
    ApprovedBy: row.status === "approved" ? "Duyệt khi nhập file (chưa ghi người)" : "",
    Timestamp: String(row.created_at || ""),
    // Người gửi (id): người tạo hoặc sửa gần nhất. Giao diện ẩn Duyệt / Trả lại với dòng của chính mình.
    SubmittedBy: String(row.created_by || ""),
  };
  if (trail) {
    const events = trail.get(String(row.id)) || [];
    const lastEdit = events.filter((event) => event.title === "Tạo ngân sách" || event.title === "Sửa ngân sách").at(-1);
    if (lastEdit?.actorId) plan.SubmittedBy = lastEdit.actorId;
    applyPlanTrail(plan, events);
  }
  months.forEach((amount, index) => {
    plan[`T${index + 1}`] = amount;
  });
  return plan;
}

async function catalogMap() {
  const data = await readPages<Row>(async (from, to) => {
    const result = await db().from("hub_catalog").select("*", { count: "exact" }).order("code").range(from, to);
    return { data: result.data as Row[] | null, count: result.count, error: result.error };
  }, "danh mục tài chính");
  return new Map(data.map((row) => [String(row.code || "").trim().toUpperCase(), row]));
}

async function plansPayload() {
  const [data, catalog, trail] = await Promise.all([
    readPages<Row>(async (from, to) => {
      const result = await db().from("hub_budgets").select("*", { count: "exact" }).in("project_id", financeProjects()).order("code").order("id").range(from, to);
      return { data: result.data as Row[] | null, count: result.count, error: result.error };
    }, "danh sách ngân sách"),
    catalogMap(),
    financeTrail(PLAN_TRAIL),
  ]);
  const plans = data.map((row) => planFrom(row, catalog, trail));
  const projects = [...new Set(plans.map((plan) => String(plan.Project)))].sort((a, b) => a.localeCompare(b, "vi"));
  const children = catalogChildren(catalog);
  const catalogRows = [...catalog.values()].sort((a, b) => num(a.sort_order) - num(b.sort_order) || String(a.code).localeCompare(String(b.code))).map((row) => ({
    CatalogCode: String(row.code),
    Code: String(row.code),
    Name: String(row.name || ""),
    L1: String(row.kind || ""),
    L2: String(row.group_name || ""),
    FastCode: fastCodeOf(row.code, row.fast_code),
    Fund: String(row.fund || ""),
    NameEn: String(row.name_en || ""),
    ParentCode: String(row.parent_code || ""),
    IsGroup: row.is_group === true,
    SortOrder: num(row.sort_order),
    Budgetable: isBudgetableRow(row, children),
    TopCode: catalogTopGroup(row.code, catalog),
  }));
  return {
    success: true,
    plans,
    projects,
    catalog: catalogRows,
    projectCatalog: databases(),
  };
}

// B1-03/B1-04/B1-16: overspend explanation, review trail and resubmission links for each expense request.
function spendTrail(events: FinanceTrailEntry[], resubmittedAs: string) {
  const out: Record<string, unknown> = {};
  for (const event of events) {
    if (event.title === "Giải trình vượt NS") {
      out.OverspendType = event.parts[2] || "";
      out.OverspendReason = event.parts.slice(3).join(EVENT_SEP);
    } else if (event.title === "Duyệt chi" || event.title === "Trả lại chi") {
      out.ReviewedBy = event.name;
      out.ReviewedAt = event.at;
      out.ReviewNote = event.reason;
    } else if (event.title === "Gửi lại chi") {
      const match = /^thay cho (.+)$/.exec(event.parts[1] || "");
      if (match) out.ResubmitOf = match[1];
    }
  }
  if (resubmittedAs) out.ResubmittedAs = resubmittedAs;
  return out;
}

async function actualsPayload() {
  const [data, trail] = await Promise.all([
    readPages<Row>(async (from, to) => {
      const result = await db().from("hub_spends").select("*", { count: "exact" }).in("project_id", financeProjects()).neq("status", "Deleted").order("created_at", { ascending: false }).order("id").range(from, to);
      return { data: result.data as Row[] | null, count: result.count, error: result.error };
    }, "danh sách chi tiêu"),
    financeTrail(SPEND_TRAIL),
  ]);
  const replaced = new Map<string, string>();
  trail.forEach((events, id) => events.forEach((event) => {
    const match = event.title === "Gửi lại chi" ? /^thay cho (.+)$/.exec(event.parts[1] || "") : null;
    if (match) replaced.set(match[1], id);
  }));
  return {
    success: true,
    data: data.map((row) => ({
      ActualID: String(row.id),
      Date: String(row.month || ""),
      Month: String(row.month || "").slice(5, 7),
      Code: String(row.code || row.name || ""),
      Project: String(row.sheet_project || LABELS[String(row.project_id)] || ""),
      FiscalYear: Number(String(row.month || "").slice(0, 4)) || new Date().getFullYear(),
      Amount: num(row.amount),
      RequestedBy: String(row.created_name || ""),
      CreatedBy: String(row.created_by || ""),
      Status: String(row.status || "Pending"),
      Note: String(row.note || ""),
      Description: String(row.detail || row.name || ""),
      Attachments: (Array.isArray(row.attachments) ? row.attachments as FinanceAttachment[] : []).map((file) => `${file.name} | ${financeAttachmentUrl(file.key)}`).join("\n"),
      CreatedAt: String(row.created_at || ""),
      ...spendTrail(trail.get(String(row.id)) || [], replaced.get(String(row.id)) || ""),
    })),
  };
}

function splitEven(total: number, count: number) {
  const rounded = Math.round(total);
  if (count <= 0) return [];
  const base = Math.floor(rounded / count);
  const rest = rounded - base * count;
  return Array.from({ length: count }, (_, index) => (index === count - 1 ? base + rest : base));
}

function allocation(input: Record<string, unknown>) {
  const mode = String(input.mode || "");
  const slots: { year: number; month: number; quarter: number }[] = [];
  if (mode === "Scheduled") {
    const year = Number(input.year);
    const months = [...new Set((Array.isArray(input.months) ? input.months : []).map((item) => Number(item)).filter((item) => item >= 1 && item <= 12))].sort((a, b) => a - b);
    if (!year || !months.length) return { ok: false as const, error: "Chọn năm và tháng" };
    months.forEach((month) => slots.push({ year, month, quarter: Math.ceil(month / 3) }));
  } else if (mode === "Monthly" || mode === "Yearly") {
    const a = /^(\d{4})-(\d{2})$/.exec(String(input.start || ""));
    const b = /^(\d{4})-(\d{2})$/.exec(String(input.end || ""));
    if (!a || !b) return { ok: false as const, error: "Chọn kỳ bắt đầu và kết thúc" };
    let year = Number(a[1]);
    let month = Number(a[2]);
    const endKey = Number(b[1]) * 12 + Number(b[2]);
    if (year * 12 + month > endKey) return { ok: false as const, error: "Tháng kết thúc phải sau hoặc trùng tháng bắt đầu" };
    while (year * 12 + month <= endKey) {
      slots.push({ year, month, quarter: Math.ceil(month / 3) });
      if (slots.length > 36) return { ok: false as const, error: "Khoảng tối đa 36 tháng" };
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  } else if (mode === "Quarterly") {
    const a = /^(\d{4})-Q([1-4])$/i.exec(String(input.startQuarter || ""));
    const b = /^(\d{4})-Q([1-4])$/i.exec(String(input.endQuarter || ""));
    if (!a || !b) return { ok: false as const, error: "Chọn kỳ bắt đầu và kỳ kết thúc" };
    let year = Number(a[1]);
    let quarter = Number(a[2]);
    const end = Number(b[1]) * 4 + (Number(b[2]) - 1);
    if (year * 4 + quarter - 1 > end) return { ok: false as const, error: "Kỳ kết thúc phải sau hoặc trùng kỳ bắt đầu" };
    while (year * 4 + quarter - 1 <= end) {
      for (let step = 0; step < 3; step += 1) slots.push({ year, month: (quarter - 1) * 3 + 1 + step, quarter });
      if (slots.length > 36) return { ok: false as const, error: "Khoảng tối đa 36 tháng" };
      quarter += 1;
      if (quarter > 4) {
        quarter = 1;
        year += 1;
      }
    }
  } else if (mode === "Interval") {
    const year = Number(input.year);
    const step = Math.round(Number(input.step));
    const from = Math.round(Number(input.fromMonth));
    const to = Math.round(Number(input.toMonth));
    if (!year || step < 2 || step > 11 || from < 1 || from > 12 || to < from || to > 12) {
      return { ok: false as const, error: "Chọn nhịp từ 2 đến 11 tháng và kỳ bắt đầu, kỳ kết thúc" };
    }
    for (let month = from; month <= to; month += step) slots.push({ year, month, quarter: Math.ceil(month / 3) });
  } else {
    return { ok: false as const, error: "Chọn kiểu ngân sách" };
  }
  if (!slots.length) return { ok: false as const, error: "Không có tháng để phân bổ" };
  const source = String(input.moneySource || "month");
  const monthly = Math.round(num(input.monthly));
  const period = Math.round(num(input.periodTotal));
  const quarterAmount = Math.round(num(input.quarterAmount));
  const amounts = slots.map(() => 0);
  if (source === "quarter") {
    if (quarterAmount <= 0) return { ok: false as const, error: "Nhập số tiền mỗi quý" };
    const groups = new Map<string, number[]>();
    slots.forEach((slot, index) => {
      const key = `${slot.year}-Q${slot.quarter}`;
      groups.set(key, [...(groups.get(key) || []), index]);
    });
    groups.forEach((indexes) => {
      const parts = splitEven(quarterAmount, indexes.length);
      indexes.forEach((index, part) => {
        amounts[index] = parts[part];
      });
    });
  } else if (source === "period") {
    if (period <= 0) return { ok: false as const, error: "Nhập tổng kỳ" };
    splitEven(period, slots.length).forEach((amount, index) => {
      amounts[index] = amount;
    });
  } else {
    if (monthly <= 0) return { ok: false as const, error: "Nhập số tiền mỗi tháng" };
    amounts.fill(monthly);
  }
  return { ok: true as const, slots: slots.map((slot, index) => ({ ...slot, amount: amounts[index] })) };
}

const VENDORS: Record<string, string> = {
  echarts: "https://cdnjs.cloudflare.com/ajax/libs/echarts/5.5.0/echarts.min.js",
  ExcelJS: "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js",
  XLSX: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
  html2pdf: "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js",
  html2canvas: "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js",
  jspdf: "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
  PDFLib: "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js",
};

async function vendorLibrary(name: string) {
  const url = VENDORS[name];
  if (!url) throw new Error("Thư viện " + name + " chưa gắn");
  const response = await fetch(url);
  if (!response.ok) throw new Error("Không tải được thư viện " + name);
  return response.text();
}

export async function m3Call(name: string, args: unknown[], actor: HubUser) {
  const permission = CALL_PERMISSIONS[name];
  if (!permission) throw new AccessDenied("Chức năng tài chính chưa được cấp quyền.");
  if (["getUsers", "saveUser", "deleteUser"].includes(name) && !isSystemAdmin(actor)) throw new AccessDenied();
  const code = CALL_CODES[name];
  const plan = name === "updatePlanStatus" || name === "approveAllPlans";
  if (plan) {
    const holders = projectsFor(actor).filter((project) => hasPermission(actor, project.id, "budget.approve") && hasCode(actor, project.id, "F4"));
    if (holders.length && holders.every((project) => !canApprovePlan(actor, project.id))) {
      throw new AccessDenied("Mã F4 của quản lý dự án chỉ duyệt chi tiêu, không duyệt kế hoạch.");
    }
  }
  return financeContext.run({ actor, permission, code, plan }, async () => {
    if (!financeProjects().length) throw new AccessDenied();
    return dispatchFinance(name, args, actor);
  });
}

async function dispatchFinance(name: string, args: unknown[], actor: HubUser) {
  if (name === "invalidateFinanceCache" || name === "ensureBudgetPlanFormat") return { success: true };
  if (name === "login") {
    const admin = isSystemAdmin(actor);
    return {
      success: true,
      role: admin ? "Admin" : "Monitor",
      account: actor?.name || "Hub",
      projects: financeProjects().map(id => LABELS[id]),
      debtViewerOnly: false,
      pmsProjectIds: [],
    };
  }
  if (name === "getAllPlansData" || name === "getPlans") return plansPayload();
  if (name === "getActuals") return actualsPayload();
  if (name === "listDebtDbProjects") return { success: true, projects: databases() };
  if (name === "getDebtData") return debtOverview(args[0]);
  if (name === "getDebtUnits") return debtUnits(args[0]);
  if (name === "getDebtUnit") return debtUnit(args[0]);
  if (name === "getAuditLog") return auditLog(args[0], args[2]);
  if (name === "getUsers") return users();
  if (name === "saveUser" || name === "deleteUser") return { success: false, error: "Tài khoản Hub được quản lý qua cấu hình bảo mật, không sửa bằng màn tài khoản Apps Script cũ." };
  if (name === "previewBudgetImport") return previewBudgetImport(args[0], args[1]);
  if (name === "commitBudgetImport") return commitBudgetImport(args[0], args[1]);
  if (name === "importPlansFromAoa") return { success: false, error: "File ngân sách phải xem trước. Chưa ghi dòng nào." };
  if (name === "previewSpendImport") return previewSpendImport(args[0], args[1]);
  if (name === "commitSpendImport") return commitSpendImport(args[0], args[1]);
  if (name === "rollbackImportBatch") return rollbackImportBatch(String(args[0] || ""));
  if (name === "previewDebtImport") return previewDebtImport(args[0], args[1]);
  if (name === "commitDebtImport") return commitDebtImport(args[0], args[1]);
  if (name === "listDebtLocks") return listDebtLocks(args[0]);
  if (name === "lockDebtMonth") return setDebtLock(args[0], args[1], true);
  if (name === "unlockDebtMonth") return setDebtLock(args[0], args[1], false);
  if (name === "importDebtToDb") return { success: false, error: "File công nợ phải xem trước. Dòng đã có trong sổ không bị ghi đè." };
  if (name === "importActualsFromAoa") return { success: false, error: "File chi tiêu phải xem trước. Chưa ghi dòng nào." };
  if (name === "createBudgetPlan") return createPlan(args[0], actor.name);
  if (name === "updatePlanStatus") return updatePlan(String(args[0] || ""), String(args[1] || ""), args[3]);
  if (name === "approveAllPlans") return approvePlans(args[1]);
  if (name === "softDeletePlan") return removePlan(String(args[0] || ""));
  if (name === "saveActual") return saveActual(args[0], actor.name);
  if (name === "updateActualStatus") return updateActual(String(args[0] || ""), String(args[1] || ""), args[3]);
  if (name === "recordBudgetMinutes") return recordBudgetMinutes(args[1]);
  if (name === "approveAllActuals") return approveActuals(args[1]);
  if (name === "softDeleteActual") return removeActual(String(args[0] || ""), actor.name);
  if (name === "getOperationsReportData") return operations(String(args[0] || ""), args[1]);
  if (name === "getOperationsReportConfig") return readOpsConfig(actor.account, String(args[1] || ""));
  if (name === "saveOperationsReportConfig") return writeOpsConfig(actor.account, String(args[1] || ""), args[2], args[3]);
  if (name === "pullDebtFromPms" || name === "pullDebtFromPmsAll" || name === "savePmsDebtCredentials") {
    return { success: false, error: "Kéo số từ PMS vẫn để trên Apps Script. Web không lưu mật khẩu PMS." };
  }
  if (name === "getVendorLibrary") return vendorLibrary(String(args[0] || ""));
  if (name === "getProposalPdfSerifFont") return proposalPdfSerifFont(String(args[0] || ""));
  return { success: false, error: `${name} chưa ghi được từ web này.` };
}

function proposalPdfSerifFont(style: string) {
  const files: Record<string, string> = {
    normal: "DejaVuSerif-normal.ttf",
    bold: "DejaVuSerif-bold.ttf",
    italic: "DejaVuSerif-italic.ttf",
    bolditalic: "DejaVuSerif-bolditalic.ttf",
  };
  const file = files[style];
  if (!file) return { success: false, error: "Phông chữ không hợp lệ." };
  const bytes = fs.readFileSync(path.join(process.cwd(), "public", "fonts", "pdf", file));
  if (bytes.length < 100000 || bytes.subarray(0, 4).toString("hex") !== "00010000") {
    return { success: false, error: "Không tải được phông chữ PDF Unicode." };
  }
  return bytes.toString("base64");
}

async function debtOverview(raw: unknown) {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const project = BY_DB[String(body.dbKey || body.spreadsheetId || "")];
  if (!project) return { success: false, error: "Chọn database công nợ của dự án" };
  allowFinanceProject(project);
  const year = body.year == null || body.year === "" || body.year === "all" || body.year === "allYears" ? "all" : String(body.year);
  const meta = { years: [] as unknown, year: year === "all" ? "all" : Number(year), name: LABELS[project], spreadsheetId: IDS[project], dbKey: IDS[project] };
  // Cached overview (migration 20261201030000): same KPI + prepaid, recomputed only after the
  // debt tables change. Falls back to the direct aggregation if that function is not deployed.
  const [cached, yoy] = await Promise.all([
    db().rpc("hub_m3_debt_overview_cached", { p_project: project, p_year: year }),
    previousYearDebt(project, year),
  ]);
  // The KPI payload always carries kpi:true; anything else means the cache function is unavailable.
  if (!cached.error && cached.data && typeof cached.data === "object" && (cached.data as Record<string, unknown>).kpi === true) {
    const overview = cached.data as Record<string, unknown>;
    const prepaid = overview.prepaid == null ? null : Number(overview.prepaid);
    return { success: true, overview: true, ...overview, cached: overview.cached === true, prepaid, yoy, meta: { ...meta, years: overview.years || [] } };
  }
  const [summary, prepaidResult] = await Promise.all([
    db().rpc("hub_m3_debt_overview_kpi", { p_project: project, p_year: year }),
    db().rpc("hub_m3_prepaid_total", { p_project: project, p_year: year }),
  ]);
  const { data, error } = summary;
  if (error) return { success: false, error: error.message };
  if (prepaidResult.error) return { success: false, error: "Không tính được tiền trả trước." };
  const overview = (data || {}) as Record<string, unknown>;
  const prepaid = prepaidResult.data == null ? null : Number(prepaidResult.data);
  return {
    success: true,
    overview: true,
    cached: false,
    ...overview,
    prepaid,
    yoy,
    meta: { ...meta, years: overview.years || [] },
  };
}

/**
 * UX-09: the "So với năm trước" strip compared against an empty client-side array (the overview never
 * sent the previous year), so every delta equalled this year's total. Totals for year − 1, or null
 * when that year has no debt rows (the strip then says there is nothing to compare).
 */
async function previousYearDebt(project: string, year: string) {
  if (!/^\d{4}$/.test(year)) return null;
  const prev = String(Number(year) - 1);
  const cached = await db().rpc("hub_m3_debt_overview_cached", { p_project: project, p_year: prev });
  let data = !cached.error && cached.data && typeof cached.data === "object" && (cached.data as Record<string, unknown>).kpi === true ? cached.data as Record<string, unknown> : null;
  if (!data) {
    const direct = await db().rpc("hub_m3_debt_overview_kpi", { p_project: project, p_year: prev });
    data = direct.error || !direct.data ? null : direct.data as Record<string, unknown>;
  }
  if (!data || !Number(data.rowCount)) return null;
  const receivable = data.receivable == null ? null : Number(data.receivable);
  const collected = data.collected == null ? null : Number(data.collected);
  const remaining = data.remaining == null ? null : Number(data.remaining);
  return { year: prev, receivable, collected, remaining, rate: receivable && collected != null ? collected / receivable : null };
}

function debtRequest(raw: unknown) {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const project = BY_DB[String(body.dbKey || body.spreadsheetId || "")];
  const year = body.year == null || body.year === "" || body.year === "all" || body.year === "allYears" ? "all" : String(body.year);
  return { body, project, year };
}

async function debtUnits(raw: unknown) {
  const { project, year } = debtRequest(raw);
  if (!project) return { success: false, error: "Chọn database công nợ của dự án" };
  allowFinanceProject(project);
  const { data, error } = await db().rpc("hub_m3_debt_units", { p_project: project, p_year: year });
  if (error) return { success: false, error: error.message };
  return { success: true, units: Array.isArray(data) ? data : [] };
}

async function debtUnit(raw: unknown) {
  const { body, project, year } = debtRequest(raw);
  const unit = String(body.unit || "").trim();
  if (!project) return { success: false, error: "Chọn database công nợ của dự án" };
  if (!unit) return { success: false, error: "Thiếu mã căn" };
  allowFinanceProject(project);
  const { data, error } = await db().rpc("hub_m3_debt_unit", { p_project: project, p_year: year, p_unit: unit });
  if (error) return { success: false, error: error.message };
  return { success: true, ...(data && typeof data === "object" ? data as Record<string, unknown> : {}) };
}

async function recordEvent(projectId: string, title: string, detail: string, name: string) {
  if (!projectId) return;
  await db().from("hub_events").insert({
    id: crypto.randomUUID(),
    project_id: projectId,
    module_id: "finance",
    at: new Date().toISOString(),
    actor_id: financeActor().id,
    name: financeActor().name,
    title,
    detail,
  });
}

// Batch 1 (until hub_spends / hub_budgets get review columns): the review trail lives in hub_events with a
// fixed detail format "<id> · …". financeTrail() is the only reader; keep the format in step with it.
const EVENT_SEP = " · ";
const SPEND_TRAIL = ["Duyệt chi", "Trả lại chi", "Gửi lại chi", "Giải trình vượt NS"];
const PLAN_TRAIL = ["Duyệt ngân sách", "Trả lại ngân sách", "Gửi lại ngân sách", "Tạo ngân sách", "Sửa ngân sách"];
const OVERSPEND_TYPES = ["month", "year", "freeze_year", "other"];

function eventText(value: unknown, max = 500) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

async function recordEvents(rows: { projectId: string; title: string; detail: string }[]) {
  const list = rows.filter((row) => row.projectId);
  if (!list.length) return;
  const at = new Date().toISOString();
  const actor = financeActor();
  await db().from("hub_events").insert(list.map((row) => ({
    id: crypto.randomUUID(),
    project_id: row.projectId,
    module_id: "finance",
    at,
    actor_id: actor.id,
    name: actor.name,
    title: row.title,
    detail: row.detail,
  })));
}

export type FinanceTrailEntry = { title: string; name: string; at: string; detail: string; target: string; reason: string; parts: string[]; actorId?: string };

/** Parse one finance event detail "<id> · part · part [· Lý do: …]". Exported for tests. */
export function parseFinanceEvent(row: Row): FinanceTrailEntry {
  const detail = String(row.detail || "");
  const title = String(row.title || "");
  const marker = title === "Tạo ngân sách" || title === "Sửa ngân sách" ? -1 : detail.indexOf(EVENT_SEP + "Lý do: ");
  const head = marker >= 0 ? detail.slice(0, marker) : detail;
  const reason = marker >= 0 ? detail.slice(marker + EVENT_SEP.length + "Lý do: ".length) : "";
  const parts = head.split(EVENT_SEP);
  return { title: String(row.title || ""), name: String(row.name || ""), at: String(row.at || ""), detail, target: parts[0] || "", reason, parts, actorId: String(row.actor_id || "") };
}

/** Review events for the caller's projects, oldest first, grouped by the record id they start with.
 *  With ids, only those records' events are read (every one of them, however old the trail is);
 *  without, the lists read the whole trail (newest first, up to 20000 events; index hub_events_finance_trail_idx). */
async function financeTrail(titles: string[], ids?: string[]) {
  const byId = new Map<string, FinanceTrailEntry[]>();
  try {
    const rows: Row[] = [];
    if (ids) {
      // Record ids are uuids or ACT-…; anything else cannot be in a PostgREST filter safely and has no events.
      const wanted = [...new Set(ids.map(String).filter((id) => /^[\w-]{1,80}$/.test(id)))];
      const chunks: string[][] = [];
      for (let i = 0; i < wanted.length; i += 40) chunks.push(wanted.slice(i, i + 40));
      const reads = await Promise.all(chunks.map((chunk) => db().from("hub_events").select("project_id, at, actor_id, name, title, detail").in("project_id", financeProjects()).eq("module_id", "finance").in("title", titles).or(chunk.map((id) => `detail.like.${id}*`).join(",")).order("at", { ascending: true }).range(0, 999)));
      const keep = new Set(wanted);
      for (const { data, error } of reads) {
        if (error) return byId;
        rows.push(...((data || []) as Row[]).filter((row) => keep.has(parseFinanceEvent(row).target)));
      }
    }
    for (let from = 0; !ids && from < 20000; from += 1000) {
      const { data, error } = await db().from("hub_events").select("project_id, at, actor_id, name, title, detail").in("project_id", financeProjects()).eq("module_id", "finance").in("title", titles).order("at", { ascending: false }).range(from, from + 999);
      if (error) return byId;
      const chunk = (data || []) as Row[];
      rows.push(...chunk);
      if (chunk.length < 1000) break;
    }
    rows.sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
    for (const row of rows) {
      const entry = parseFinanceEvent(row);
      if (!entry.target) continue;
      byId.set(entry.target, [...(byId.get(entry.target) || []), entry]);
    }
  } catch {
    // The trail is extra context; plans and expenses still load without it.
  }
  return byId;
}

function reviewReason(status: string, raw: unknown) {
  const reason = eventText(raw);
  if (status === "Rejected" && reason.length < 5) return { error: "Nhập lý do trả lại (ít nhất 5 ký tự) để người lập biết cần sửa gì." };
  return { reason };
}

function reviewIds(raw: unknown) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) return { error: "Danh sách chọn không hợp lệ." };
  const ids = [...new Set(raw.map((item) => String(item || "").trim()).filter(Boolean))];
  if (!ids.length) return { error: "Chưa chọn dòng nào để duyệt." };
  if (ids.length > 200) return { error: "Mỗi lần duyệt tối đa 200 dòng." };
  return { ids };
}

async function auditLog(limitRaw: unknown, entityId: unknown) {
  const limit = Math.min(Math.max(Number(limitRaw) || 200, 1), 200);
  let query = db().from("hub_events").select("*").in("project_id", financeProjects()).eq("module_id", "finance").order("at", { ascending: false }).limit(limit);
  const code = String(entityId || "").trim().replace(/[%_]/g, "");
  if (code) query = query.ilike("detail", `%${code}%`);
  const { data, error } = await query;
  if (error) return { success: false, error: error.message };
  return {
    success: true,
    data: ((data || []) as Row[]).map((row) => ({
      Timestamp: row.at,
      User: row.name,
      Entity: row.module_id,
      Action: row.title,
      Detail: row.detail,
      EntityId: row.id,
      FiscalYear: new Date().getFullYear(),
    })),
  };
}

function roleOf(audiences: string[]) {
  if (audiences.includes("*")) return "Admin";
  if (audiences.includes("finance")) return "Monitor";
  if (audiences.includes("resident")) return "Resident";
  return "Project Manager";
}

function audiencesForRole(role: string) {
  const key = role.trim().toLowerCase();
  if (key === "admin") return ["*"];
  if (key === "monitor" || key.includes("finance")) return ["finance"];
  if (key === "resident" || key.includes("debt")) return ["resident"];
  return ["staff"];
}

async function users() {
  return (await knownUsers()).map(user => ({
    username: user.name, role: roleOf(user.audiences), email: "",
    projects: user.audiences.includes("*") ? "Tất cả" : projectsFor(user).map(project => project.name).join(", "),
    detail: "Quyền Hub theo dự án", password: "",
  }));
}

function importOptions(raw: unknown) {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    sheet: String(body.sheet || "Nhập NS"),
    projectLabel: String(body.project || ""),
    columns: body.columns,
    headerRow: body.headerRow,
    resolveProject: resolveFinanceProject,
    projectLabelOf: (id: string) => LABELS[id] || id,
  };
}

function sameBudgetYear(month: unknown, year: number) {
  const value = String(month || "");
  return value === String(year) || value.startsWith(`${year}-`);
}

// B1-09: import rows are matched against the code catalog and the official FAST list. A FAST code is accepted
// only while the project has no detailed codes under it; an unknown code or (for expenses) a code without an
// approved budget is an error. Codes are never guessed or rewritten.
type CatalogCheckRow = { row: number; projectId: string; code: string; years: number[]; amount?: number; parent?: string };
async function catalogImportIssues(sheet: string, rows: CatalogCheckRow[], spend: boolean) {
  const issues: (BudgetImportIssue | SpendImportIssue)[] = [];
  const warnings: (BudgetImportIssue | SpendImportIssue)[] = [];
  const fast: Record<string, string> = {};
  if (!rows.length) return { issues, warnings, fast };
  let catalog: Map<string, Row>;
  try { catalog = await catalogMap(); }
  catch { return { issues: [{ sheet, row: 0, column: "File", value: "", fix: "Chưa đối chiếu được danh mục mã. Chưa ghi." }], warnings, fast }; }
  const projects = [...new Set(rows.map((row) => row.projectId))];
  const codes = [...new Set(rows.map((row) => row.code))];
  projects.forEach(allowFinanceProject);
  let budgets: Row[];
  try {
    budgets = await readPages<Row>(async (from, to) => {
      const result = await db().from("hub_budgets").select("*", { count: "exact" }).in("project_id", projects).neq("status", "deleted").order("id").range(from, to);
      return { data: result.data as Row[] | null, count: result.count, error: result.error };
    }, "ngân sách của dự án");
  } catch { return { issues: [{ sheet, row: 0, column: "File", value: "", fix: "Chưa đối chiếu được ngân sách hiện có. Chưa ghi." }], warnings, fast }; }
  const upper = (value: unknown) => String(value ?? "").trim().toUpperCase();
  const catalogFast = (code: string) => upper(catalog.get(upper(code))?.fast_code);
  const groupKids = catalogChildren(catalog);
  const parents = new Set<string>();
  catalog.forEach((row) => { const parent = upper(row.fast_code); if (parent && parent !== upper(row.code)) parents.add(parent); });
  // Detailed codes of this project (already budgeted or in the same file) that roll up to a FAST code.
  const projectKids = (projectId: string, key: string) => {
    const found = new Set<string>();
    budgets.forEach((item) => { const code = String(item.code || ""); if (item.project_id === projectId && upper(code) !== key && catalogFast(code) === key) found.add(code); });
    rows.forEach((item) => { if (item.projectId === projectId && upper(item.code) !== key && catalogFast(item.code) === key) found.add(item.code); });
    return [...found].sort();
  };
  let spent: Row[] = [];
  if (spend) {
    const result = await db().from("hub_spends").select("project_id, code, month, amount, status").in("project_id", projects).in("code", codes).in("status", ["Approved", "Pending"]);
    if (!result.error) spent = (result.data || []) as Row[];
  }
  for (const row of rows) {
    const key = upper(row.code);
    fast[row.code] = fastCodeOf(row.code, catalog.get(key)?.fast_code);
    if (parents.has(key) || isOfficialFastCode(key)) {
      // A FAST code is fine when the project budgets directly on it; once detailed codes exist, money goes to them.
      const kids = projectKids(row.projectId, key);
      if (kids.length) {
        issues.push({ sheet, row: row.row, column: "Mã NS", value: row.code, fix: `Mã ${row.code} là mã FAST. Chọn một mã chi tiết thuộc ${row.code}: ${kids.slice(0, 8).join(", ")}${kids.length > 8 ? "…" : ""}` });
        continue;
      }
    }
    const cat = catalog.get(key);
    if (isGroupRow(cat) && !isBudgetableRow(cat, groupKids)) {
      const kids = catalogDescendants(key, groupKids).filter((code) => isBudgetableRow(catalog.get(upper(code)), groupKids));
      issues.push({ sheet, row: row.row, column: "Mã NS", value: row.code, fix: `Mã ${row.code} là mã mẹ, không nhận số tiền. Chọn một mã con: ${kids.slice(0, 8).join(", ")}${kids.length > 8 ? "…" : ""}` });
      continue;
    }
    // "Mã mẹ" may be the immediate parent or any group above it (ERF5.1 → ERF5 or ERF).
    const ancestors: string[] = [];
    for (let at = upper(cat?.parent_code); at && ancestors.length < 10 && !ancestors.includes(at); at = upper(catalog.get(at)?.parent_code)) ancestors.push(at);
    if (isGroupRow(cat)) ancestors.unshift(key);
    const expectedParent = ancestors[0] || "";
    if (row.parent && cat && !ancestors.includes(upper(row.parent))) {
      issues.push({ sheet, row: row.row, column: "Mã mẹ", value: row.parent, fix: `Mã ${row.code} thuộc mã mẹ ${expectedParent || "(không có)"} trong danh mục. Sửa cột Mã mẹ hoặc để trống.` });
      continue;
    }
    const own = budgets.filter((item) => item.project_id === row.projectId && item.code === row.code);
    if (!catalog.has(key) && !own.length && !isOfficialFastCode(key)) {
      issues.push({ sheet, row: row.row, column: "Mã NS", value: row.code, fix: `Mã ${row.code} không có trong danh mục. Dùng đúng mã ngân sách đang có trên Hub.` });
      continue;
    }
    if (!spend) continue;
    for (const year of row.years) {
      const approved = own.find((item) => item.status === "approved" && sameBudgetYear(item.month, year));
      if (!approved) {
        issues.push({ sheet, row: row.row, column: "Mã NS", value: row.code, fix: `Mã ${row.code} chưa có ngân sách đã duyệt năm ${year}.` });
        continue;
      }
      const months = Array.from({ length: 12 }, (_, index) => num(approved[`t${index + 1}`]));
      const annual = months.reduce((sum, item) => sum + item, 0) || num(approved.planned);
      const used = spent.filter((item) => item.project_id === row.projectId && item.code === row.code && String(item.month || "").startsWith(`${year}-`)).reduce((sum, item) => sum + num(item.amount), 0);
      const fileUsed = rows.filter((item) => item.projectId === row.projectId && item.code === row.code && item.years.includes(year) && item.row <= row.row).reduce((sum, item) => sum + (item.amount || 0), 0);
      if (used + fileUsed > annual) warnings.push({ sheet, row: row.row, column: "Số tiền", value: String(row.amount || ""), fix: `Vượt ngân sách năm ${Math.round(used + fileUsed - annual).toLocaleString("vi-VN")} đ (đã tính yêu cầu chờ duyệt). Vẫn ghi được, cần giải trình khi duyệt.` });
    }
  }
  return { issues, warnings, fast };
}

function budgetCatalogRows(ready: ReturnType<typeof reviewBudgetImport>["ready"]): CatalogCheckRow[] {
  return ready.map((row) => ({ row: row.row, projectId: row.projectId, code: row.code, years: row.years.map((item) => item.year), parent: row.parent }));
}

function spendCatalogRows(ready: ReturnType<typeof reviewSpendImport>["ready"]): CatalogCheckRow[] {
  return ready.map((row) => ({ row: row.row, projectId: row.projectId, code: row.code, years: [Number(row.date.slice(0, 4))], amount: row.amount, parent: row.parent }));
}

async function previewBudgetImport(aoa: unknown, raw: unknown) {
  const reviewed = reviewBudgetImport(aoa, importOptions(raw));
  const locked = await approvedImportIssues(reviewed.ready);
  const catalogChecked = await catalogImportIssues("Nhập NS", budgetCatalogRows(reviewed.ready), false);
  const errors = [...reviewed.errors, ...locked, ...catalogChecked.issues];
  return {
    success: true,
    dryRun: true,
    version: reviewed.version,
    skipped: reviewed.skipped,
    ready: reviewed.ready.length,
    fileAmount: reviewed.fileAmount,
    monthAmount: reviewed.monthAmount,
    canCommit: errors.length === 0 && reviewed.ready.length > 0,
    fingerprint: reviewed.fingerprint,
    errors,
    warnings: catalogChecked.warnings,
    rows: reviewed.ready.map((row) => ({
      row: row.row,
      project: row.projectLabel,
      code: row.code,
      fastCode: catalogChecked.fast[row.code] || "",
      kind: row.kind,
      amount: row.amount,
      monthAmount: row.years.reduce((sum, year) => sum + year.months.reduce((inner: number, month) => inner + (month || 0), 0), 0),
      years: row.years.map((item) => item.year).join(", "),
    })),
  };
}

async function approvedImportIssues(ready: ReturnType<typeof reviewBudgetImport>["ready"]) {
  const issues: BudgetImportIssue[] = [];
  if (!ready.length) return issues;
  const codes = [...new Set(ready.map((row) => row.code))];
  const projects = [...new Set(ready.map((row) => row.projectId))];
  projects.forEach(allowFinanceProject);
  const { data, error } = await db().from("hub_budgets").select("project_id, code, month, status").in("project_id", projects).in("code", codes).neq("status", "deleted");
  if (error) return [{ sheet: "Nhập NS", row: 0, column: "File", value: "", fix: "Chưa đối chiếu được dòng đã duyệt. Chưa ghi." }];
  const rows = (data || []) as Row[];
  ready.forEach((row) => {
    row.years.forEach((year) => {
      const current = rows.find((item) => item.project_id === row.projectId && item.code === row.code && sameBudgetYear(item.month, year.year));
      if (current?.status === "approved") {
        issues.push({
          sheet: "Nhập NS",
          row: row.row,
          column: "Mã NS",
          value: row.code,
          fix: `Năm ${year.year} đã duyệt. File không ghi đè. Tạo mã khác hoặc nhờ người có quyền điều chỉnh.`,
        });
      }
    });
  });
  return issues;
}

async function commitBudgetImport(aoa: unknown, raw: unknown) {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (body.confirm !== true) return { success: false, error: "Chưa xác nhận. Chưa ghi dòng nào." };
  const reviewed = reviewBudgetImport(aoa, importOptions(raw));
  if (reviewed.errors.length || !reviewed.ready.length) return { success: false, error: "File còn lỗi hoặc không có dòng để ghi. Chưa ghi dòng nào.", errors: reviewed.errors };
  if (body.fingerprint !== reviewed.fingerprint) return { success: false, error: "Bản xem trước không còn khớp file. Mở lại file trước khi ghi." };
  const locked = await approvedImportIssues(reviewed.ready);
  if (locked.length) return { success: false, error: "Có dòng đã duyệt. Chưa ghi dòng nào.", errors: locked };
  const catalogChecked = await catalogImportIssues("Nhập NS", budgetCatalogRows(reviewed.ready), false);
  if (catalogChecked.issues.length) return { success: false, error: "Có mã không đúng danh mục. Chưa ghi dòng nào.", errors: catalogChecked.issues };
  const codes = [...new Set(reviewed.ready.map((row) => row.code))];
  const projects = [...new Set(reviewed.ready.map((row) => row.projectId))];
  const { data, error } = await db().from("hub_budgets").select("*").in("project_id", projects).in("code", codes).neq("status", "deleted");
  if (error) return { success: false, error: error.message };
  const existing = (data || []) as Row[];
  const inserted: string[] = [];
  const backups: { id: string; projectId: string; fields: Record<string, unknown> }[] = [];
  const actor = financeActor();
  try {
    for (const row of reviewed.ready) {
      for (const year of row.years) {
        const current = existing.find((item) => item.project_id === row.projectId && item.code === row.code && sameBudgetYear(item.month, year.year) && item.status === "draft");
        const months = year.months.map((amount, index) => (amount == null ? current?.[`t${index + 1}`] ?? null : amount));
        const planned = months.reduce<number>((sum, amount) => sum + (amount == null || amount === "" ? 0 : Number(amount)), 0);
        const fields: Record<string, unknown> = {
          name: row.name,
          planned,
          budget_type: row.kind,
          sheet_project: LABELS[row.projectId],
          note: row.note || "Nhập từ mẫu hub-budget-1",
          status: "draft",
        };
        months.forEach((amount, index) => {
          fields[`t${index + 1}`] = amount;
        });
        if (current) {
          backups.push({
            id: String(current.id),
            projectId: row.projectId,
            fields: {
              name: current.name,
              planned: current.planned,
              budget_type: current.budget_type,
              sheet_project: current.sheet_project,
              note: current.note,
              status: current.status,
              ...Object.fromEntries(months.map((_, index) => [`t${index + 1}`, current[`t${index + 1}`]])),
            },
          });
          const { error: updateError } = await db().from("hub_budgets").update(fields).eq("id", current.id).eq("project_id", row.projectId).eq("status", "draft");
          if (updateError) throw new Error(updateError.message);
        } else {
          const id = crypto.randomUUID();
          const { error: insertError } = await db().from("hub_budgets").insert({
            id,
            project_id: row.projectId,
            code: row.code,
            month: String(year.year),
            created_at: new Date().toISOString(),
            created_by: actor.id,
            created_name: actor.name,
            ...fields,
          });
          if (insertError) throw new Error(insertError.message);
          inserted.push(id);
        }
      }
    }
  } catch (error) {
    if (inserted.length) await db().from("hub_budgets").delete().in("id", inserted);
    for (const backup of backups) await db().from("hub_budgets").update(backup.fields).eq("id", backup.id);
    return { success: false, error: error instanceof Error ? error.message : "Không ghi được. Đã trả lại các dòng vừa chạm." };
  }
  let batchId = "";
  try {
    batchId = await rememberImport("budget", reviewed.fingerprint, `${reviewed.ready.length} dòng ngân sách`, inserted, backups, importSource(reviewed.version, aoa, reviewed.ready));
  } catch (error) {
    if (inserted.length) await db().from("hub_budgets").delete().in("id", inserted);
    for (const backup of backups) await db().from("hub_budgets").update(backup.fields).eq("id", backup.id);
    return { success: false, error: error instanceof Error ? error.message : "Không lưu được lần nhập. Đã trả lại các dòng vừa chạm." };
  }
  await Promise.all(projects.map((id) => recordEvent(id, "Nhập ngân sách", `${reviewed.ready.filter((row) => row.projectId === id).length} dòng từ mẫu hub-budget-1`, actor.name)));
  // A returned draft overwritten by the file counts as edited, so it goes back to the approval queue.
  await recordEvents(backups.map((backup) => ({ projectId: backup.projectId, title: "Sửa ngân sách", detail: [backup.id, String(existing.find((item) => String(item.id) === backup.id)?.code || ""), "Nhập từ file"].join(EVENT_SEP) })));
  return { success: true, written: reviewed.ready.length, batchId, message: `Đã ghi ${reviewed.ready.length} dòng ở trạng thái chờ duyệt.` };
}

function spendImportOptions(raw: unknown) {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    sheet: String(body.sheet || "Nhập chi tiêu"),
    projectLabel: String(body.project || ""),
    columns: body.columns,
    headerRow: body.headerRow,
    resolveProject: resolveFinanceProject,
    projectLabelOf: (id: string) => LABELS[id] || id,
  };
}

async function existingSpendIssues(ready: ReturnType<typeof reviewSpendImport>["ready"]) {
  const issues: SpendImportIssue[] = [];
  if (!ready.length) return issues;
  const codes = [...new Set(ready.map((row) => row.code))];
  const projects = [...new Set(ready.map((row) => row.projectId))];
  projects.forEach(allowFinanceProject);
  const { data, error } = await db().from("hub_spends").select("project_id, code, month, amount, note, status").in("project_id", projects).in("code", codes).neq("status", "Deleted");
  if (error) return [{ sheet: "Nhập chi tiêu", row: 0, column: "File", value: "", fix: "Chưa đối chiếu được khoản chi đã có. Chưa ghi." }];
  const rows = (data || []) as Row[];
  ready.forEach((row) => {
    const hit = rows.find((item) => item.project_id === row.projectId && item.code === row.code && String(item.month || "") === row.date && Number(item.amount) === row.amount && String(item.note || "") === row.note);
    if (hit) {
      issues.push({
        sheet: "Nhập chi tiêu",
        row: row.row,
        column: "Số tiền",
        value: String(row.amount),
        fix: "Khoản này đã có trong sổ. Gửi lại cùng dòng sẽ không tạo thêm.",
      });
    }
  });
  return issues;
}

async function previewSpendImport(aoa: unknown, raw: unknown) {
  const reviewed = reviewSpendImport(aoa, spendImportOptions(raw));
  const duplicates = await existingSpendIssues(reviewed.ready);
  const catalogChecked = await catalogImportIssues("Nhập chi tiêu", spendCatalogRows(reviewed.ready), true);
  const errors = [...reviewed.errors, ...duplicates, ...catalogChecked.issues];
  return {
    success: true,
    dryRun: true,
    version: reviewed.version,
    skipped: reviewed.skipped,
    ready: reviewed.ready.length,
    fileAmount: reviewed.fileAmount,
    monthAmount: reviewed.fileAmount,
    canCommit: errors.length === 0 && reviewed.ready.length > 0,
    fingerprint: reviewed.fingerprint,
    errors,
    warnings: catalogChecked.warnings,
    rows: reviewed.ready.map((row) => ({
      row: row.row,
      project: row.projectLabel,
      code: row.code,
      fastCode: catalogChecked.fast[row.code] || "",
      amount: row.amount,
      years: row.date,
    })),
  };
}

async function commitSpendImport(aoa: unknown, raw: unknown) {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (body.confirm !== true) return { success: false, error: "Chưa xác nhận. Chưa ghi dòng nào." };
  const reviewed = reviewSpendImport(aoa, spendImportOptions(raw));
  if (reviewed.errors.length || !reviewed.ready.length) return { success: false, error: "File còn lỗi hoặc không có dòng để ghi. Chưa ghi dòng nào.", errors: reviewed.errors };
  if (body.fingerprint !== reviewed.fingerprint) return { success: false, error: "Bản xem trước không còn khớp file. Mở lại file trước khi ghi." };
  const duplicates = await existingSpendIssues(reviewed.ready);
  if (duplicates.length) return { success: false, error: "Có khoản đã có trong sổ. Chưa ghi dòng nào.", errors: duplicates };
  const catalogChecked = await catalogImportIssues("Nhập chi tiêu", spendCatalogRows(reviewed.ready), true);
  if (catalogChecked.issues.length) return { success: false, error: "Có mã không đúng danh mục hoặc chưa có ngân sách đã duyệt. Chưa ghi dòng nào.", errors: catalogChecked.issues };
  const actor = financeActor();
  const inserted: string[] = [];
  try {
    for (const row of reviewed.ready) {
      const id = crypto.randomUUID();
      const { error } = await db().from("hub_spends").insert({
        id,
        project_id: row.projectId,
        name: row.code,
        code: row.code,
        month: row.date,
        amount: row.amount,
        note: row.note,
        detail: row.note,
        status: "Pending",
        sheet_project: LABELS[row.projectId],
        created_at: new Date().toISOString(),
        created_by: actor.id,
        created_name: actor.name,
      });
      if (error) throw new Error(error.message);
      inserted.push(id);
    }
  } catch (error) {
    if (inserted.length) await db().from("hub_spends").delete().in("id", inserted);
    return { success: false, error: error instanceof Error ? error.message : "Không ghi được. Đã xóa các dòng vừa thêm." };
  }
  const projects = [...new Set(reviewed.ready.map((row) => row.projectId))];
  let batchId = "";
  try {
    batchId = await rememberImport("spend", reviewed.fingerprint, `${reviewed.ready.length} khoản chi`, inserted, [], importSource(reviewed.version, aoa, reviewed.ready));
  } catch (error) {
    if (inserted.length) await db().from("hub_spends").delete().in("id", inserted);
    return { success: false, error: error instanceof Error ? error.message : "Không lưu được lần nhập. Đã xóa các dòng vừa thêm." };
  }
  await Promise.all(projects.map((id) => recordEvent(id, "Nhập chi tiêu", `${reviewed.ready.filter((row) => row.projectId === id).length} dòng từ mẫu hub-spend-1`, actor.name)));
  return { success: true, written: reviewed.ready.length, batchId, message: `Đã ghi ${reviewed.ready.length} khoản chi ở trạng thái chờ duyệt.` };
}

function debtImportOptions(raw: unknown) {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    sheet: String(body.sheet || "Công nợ"),
    projectLabel: String(body.project || ""),
    columns: body.columns,
    headerRow: body.headerRow,
    resolveProject: resolveFinanceProject,
    projectLabelOf: (id: string) => LABELS[id] || id,
  };
}

function sameMoney(left: unknown, right: unknown) {
  const empty = (value: unknown) => value == null || value === "";
  if (empty(left) || empty(right)) return empty(left) && empty(right);
  return Number(left) === Number(right);
}

function debtProject(raw: unknown) {
  const project = BY_DB[String(raw || "")];
  if (!project) return "";
  allowFinanceProject(project);
  return project;
}

async function listDebtLocks(raw: unknown) {
  const project = debtProject(raw);
  if (!project) return { success: false, error: "Chọn database công nợ của dự án" };
  const { data, error } = await db().from("hub_debt_locks").select("fee_month").eq("project_id", project).order("fee_month");
  if (error) return { success: false, error: "Chưa đọc được kỳ đã khóa." };
  return { success: true, months: ((data || []) as Row[]).map((row) => String(row.fee_month)) };
}

async function setDebtLock(raw: unknown, monthRaw: unknown, lock: boolean) {
  const project = debtProject(raw);
  if (!project) return { success: false, error: "Chọn database công nợ của dự án" };
  const month = normalizeFeeMonth(monthRaw);
  if (!month) return { success: false, error: "Chọn một tháng phí." };
  const actor = financeActor();
  if (lock) {
    const { error } = await db().from("hub_debt_locks").insert({
      id: `${project}:${month}`,
      project_id: project,
      fee_month: month,
      created_at: new Date().toISOString(),
      created_by: actor.id,
      created_name: actor.name,
    });
    if (error && !/duplicate|unique/i.test(error.message)) return { success: false, error: "Chưa khóa được kỳ." };
    await recordEvent(project, "Khóa kỳ công nợ", month, actor.name);
    return { success: true, locked: true, month };
  }
  const { data, error } = await db().from("hub_debt_locks").delete().eq("project_id", project).eq("fee_month", month).select("id");
  if (error) return { success: false, error: "Chưa mở được kỳ." };
  if (!data?.length) return { success: false, error: "Kỳ này chưa khóa." };
  await recordEvent(project, "Mở khóa kỳ công nợ", month, actor.name);
  return { success: true, locked: false, month };
}

async function lockedDebtIssues(ready: DebtImportRow[]) {
  const issues: DebtImportIssue[] = [];
  if (!ready.length) return issues;
  let keys: Set<string>;
  try {
    keys = await lockedDebtKeys(ready.map((row) => ({ projectId: row.projectId, feeMonth: row.feeMonth })));
  } catch (error) {
    return [{ sheet: "Công nợ", row: 0, column: "Kỳ phí", value: "", fix: error instanceof Error ? error.message : "Chưa đối chiếu được kỳ khóa." }];
  }
  ready.forEach((row) => {
    if (!keys.has(`${row.projectId}|${row.feeMonth}`)) return;
    issues.push({
      sheet: "Công nợ",
      row: row.row,
      column: "Kỳ phí",
      value: row.feeMonth,
      fix: `Kỳ ${row.feeMonth} đã khóa. Không ghi thêm dòng và không xóa dòng cũ.`,
    });
  });
  return issues;
}

async function existingDebtIssues(ready: DebtImportRow[]) {
  const issues: DebtImportIssue[] = [];
  if (!ready.length) return issues;
  const units = [...new Set(ready.map((row) => row.unitCode))];
  const projects = [...new Set(ready.map((row) => row.projectId))];
  projects.forEach(allowFinanceProject);
  const { data, error } = await db().from("hub_debts").select("project_id, unit_code, fee_month").in("project_id", projects).in("unit_code", units).eq("removed", false);
  if (error) return [{ sheet: "Công nợ", row: 0, column: "File", value: "", fix: "Chưa đối chiếu được sổ công nợ. Chưa ghi." }];
  const rows = (data || []) as Row[];
  ready.forEach((row) => {
    const hit = rows.find((item) => item.project_id === row.projectId && item.unit_code === row.unitCode && item.fee_month === row.feeMonth);
    if (hit) {
      issues.push({
        sheet: "Công nợ",
        row: row.row,
        column: "Mã căn",
        value: row.unitCode,
        fix: `Kỳ ${row.feeMonth} đã có trong sổ. File không ghi đè.`,
      });
    }
  });
  return issues;
}

async function previewDebtImport(aoa: unknown, raw: unknown) {
  const reviewed = reviewDebtImport(aoa, debtImportOptions(raw));
  const duplicates = await existingDebtIssues(reviewed.ready);
  const locked = await lockedDebtIssues(reviewed.ready);
  const errors = [...reviewed.errors, ...duplicates, ...locked];
  return {
    success: true,
    dryRun: true,
    version: reviewed.version,
    skipped: reviewed.skipped,
    ready: reviewed.ready.length,
    fileAmount: reviewed.ready.every((row) => row.receivable != null) ? reviewed.fileAmount : null,
    monthAmount: reviewed.ready.every((row) => row.remaining != null) ? reviewed.ready.reduce((sum, row) => sum + Number(row.remaining), 0) : null,
    canCommit: errors.length === 0 && reviewed.ready.length > 0,
    fingerprint: reviewed.fingerprint,
    errors,
    rows: reviewed.ready.slice(0, 40).map((row) => ({
      row: row.row,
      project: row.projectLabel,
      code: row.unitCode,
      amount: row.receivable,
      years: row.feeMonth,
    })),
  };
}

async function commitDebtImport(aoa: unknown, raw: unknown) {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (body.confirm !== true) return { success: false, error: "Chưa xác nhận. Chưa ghi dòng nào." };
  const reviewed = reviewDebtImport(aoa, debtImportOptions(raw));
  if (reviewed.errors.length || !reviewed.ready.length) return { success: false, error: "File còn lỗi hoặc không có dòng để ghi. Chưa ghi dòng nào.", errors: reviewed.errors };
  if (body.fingerprint !== reviewed.fingerprint) return { success: false, error: "Bản xem trước không còn khớp file. Mở lại file trước khi ghi." };
  const duplicates = await existingDebtIssues(reviewed.ready);
  if (duplicates.length) return { success: false, error: "Có căn đã có kỳ phí này. Chưa ghi dòng nào.", errors: duplicates };
  const locked = await lockedDebtIssues(reviewed.ready);
  if (locked.length) return { success: false, error: "Có kỳ phí đã khóa. Chưa ghi dòng nào.", errors: locked };
  const actor = financeActor();
  const inserted: string[] = [];
  const backups: { id: string; projectId: string; fields: Record<string, unknown> }[] = [];
  try {
    for (const row of reviewed.ready) {
      const id = crypto.randomUUID();
      const { error } = await db().from("hub_debts").insert({
        id,
        project_id: row.projectId,
        unit_code: row.unitCode,
        unit_name: row.unitCode,
        fee_month: row.feeMonth,
        receivable: row.receivable,
        collected: row.collected,
        remaining: row.remaining,
        detail: "",
        prepaid: false,
        removed: false,
        source: "hub-debt-1",
        source_file: reviewed.fingerprint.slice(0, 16),
        created_at: new Date().toISOString(),
        created_by: actor.id,
        created_name: actor.name,
      });
      if (error) throw new Error(error.message);
      inserted.push(id);
      backups.push({
        id,
        projectId: row.projectId,
        fields: { receivable: row.receivable, collected: row.collected, remaining: row.remaining, unit_code: row.unitCode, fee_month: row.feeMonth },
      });
    }
  } catch (error) {
    if (inserted.length) await db().from("hub_debts").delete().in("id", inserted);
    return { success: false, error: error instanceof Error ? error.message : "Không ghi được. Đã xóa các dòng vừa thêm." };
  }
  const projects = [...new Set(reviewed.ready.map((row) => row.projectId))];
  let batchId = "";
  try {
    batchId = await rememberImport("debt", reviewed.fingerprint, `${reviewed.ready.length} dòng công nợ`, inserted, backups, importSource(reviewed.version, aoa, reviewed.ready));
  } catch (error) {
    if (inserted.length) await db().from("hub_debts").delete().in("id", inserted);
    return { success: false, error: error instanceof Error ? error.message : "Không lưu được lần nhập. Đã xóa các dòng vừa thêm." };
  }
  await Promise.all(projects.map((id) => recordEvent(id, "Nhập công nợ", `${reviewed.ready.filter((row) => row.projectId === id).length} dòng từ mẫu hub-debt-1`, actor.name)));
  return { success: true, written: reviewed.ready.length, batchId, message: `Đã ghi ${reviewed.ready.length} dòng công nợ mới. Dòng cũ không bị đổi.` };
}

async function rollbackDebtBatch(batch: Row, inserted: string[], backups: { id: string; projectId: string; fields: Record<string, unknown> }[], permission: string) {
  const actor = financeActor();
  const { data, error } = inserted.length
    ? await db().from("hub_debts").select("id, project_id, unit_code, fee_month, receivable, collected, remaining, removed").in("id", inserted)
    : { data: [], error: null };
  if (error) return { success: false, error: error.message };
  const rows = (data || []) as Row[];
  if (rows.length !== inserted.length || rows.some((row) => row.removed === true)) return { success: false, error: "Một dòng công nợ không còn nguyên. Chưa hoàn tác." };
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const changed = backups.some((item) => {
    const row = byId.get(item.id);
    return !row || row.unit_code !== item.fields.unit_code || row.fee_month !== item.fields.fee_month || !sameMoney(row.receivable, item.fields.receivable) || !sameMoney(row.collected, item.fields.collected) || !sameMoney(row.remaining, item.fields.remaining);
  });
  if (changed) return { success: false, error: "Số công nợ đã đổi sau khi nhập. Chưa hoàn tác." };
  rows.forEach((row) => {
    allowFinanceProject(String(row.project_id));
    requirePermission(actor, String(row.project_id), permission);
  });
  if (inserted.length) {
    const { error: deleteError } = await db().from("hub_debts").delete().in("id", inserted).eq("removed", false);
    if (deleteError) return { success: false, error: deleteError.message };
  }
  const { error: markError } = await db().from("hub_import_batches").update({ status: "rolled_back" }).eq("id", batch.id).eq("status", "open");
  if (markError) return { success: false, error: markError.message };
  if (rows[0]?.project_id) await recordEvent(String(rows[0].project_id), "Hoàn tác nhập công nợ", String(batch.summary || ""), actor.name);
  return { success: true, message: `Đã hoàn tác ${inserted.length} dòng công nợ.` };
}

function importSource(version: string, aoa: unknown, rows: unknown) {
  const grid = Array.isArray(aoa) ? aoa.slice(0, 2000) : [];
  const packed = { version, rows, grid };
  if (JSON.stringify(packed).length > 400000) return { version, rows, gridOmitted: true };
  return packed;
}

async function rememberImport(kind: "budget" | "spend" | "debt", fingerprint: string, summary: string, inserted: string[], backups: { id: string; projectId: string; fields: Record<string, unknown> }[], source: unknown) {
  const actor = financeActor();
  const id = crypto.randomUUID();
  const { error } = await db().from("hub_import_batches").insert({
    id,
    kind,
    status: "open",
    fingerprint,
    summary,
    inserted,
    backups,
    source,
    created_at: new Date().toISOString(),
    created_by: actor.id,
    created_name: actor.name,
  });
  if (error) throw new Error(error.message);
  return id;
}

async function rollbackImportBatch(id: string) {
  if (!id) return { success: false, error: "Thiếu lần nhập." };
  const actor = financeActor();
  const { data, error } = await db().from("hub_import_batches").select("*").eq("id", id).maybeSingle();
  if (error) return { success: false, error: error.message };
  const batch = data as Row | null;
  if (!batch) return { success: false, error: "Không thấy lần nhập." };
  if (!hasFullBusinessAccess(actor) && batch.created_by !== actor.id) return { success: false, error: "Chỉ người nhập hoặc quản trị được hoàn tác." };
  if (batch.status === "rolled_back") return { success: false, error: "Lần nhập này đã hoàn tác." };
  if (batch.status !== "open") return { success: false, error: "Lần nhập này không còn mở." };
  const kind = String(batch.kind);
  const permission = kind === "budget" ? "budget.write" : kind === "debt" ? "debt.write" : "spend.write";
  const inserted = Array.isArray(batch.inserted) ? (batch.inserted as string[]) : [];
  const backups = Array.isArray(batch.backups) ? (batch.backups as { id: string; projectId: string; fields: Record<string, unknown> }[]) : [];
  if (kind === "spend") return rollbackSpendBatch(batch, inserted, permission);
  if (kind === "budget") return rollbackBudgetBatch(batch, inserted, backups, permission);
  if (kind === "debt") return rollbackDebtBatch(batch, inserted, backups, permission);
  return { success: false, error: "Loại lần nhập không hoàn tác được." };
}

async function rollbackSpendBatch(batch: Row, inserted: string[], permission: string) {
  const actor = financeActor();
  const { data, error } = inserted.length
    ? await db().from("hub_spends").select("id, status, project_id").in("id", inserted)
    : { data: [], error: null };
  if (error) return { success: false, error: error.message };
  const rows = (data || []) as Row[];
  if (rows.length !== inserted.length) return { success: false, error: "Một khoản không còn nguyên. Chưa hoàn tác." };
  if (rows.some((row) => row.status !== "Pending")) return { success: false, error: "Có khoản đã duyệt hoặc đã đổi. Chưa hoàn tác." };
  rows.forEach((row) => {
    allowFinanceProject(String(row.project_id));
    requirePermission(actor, String(row.project_id), permission);
  });
  if (inserted.length) {
    const { error: deleteError } = await db().from("hub_spends").delete().in("id", inserted).eq("status", "Pending");
    if (deleteError) return { success: false, error: deleteError.message };
  }
  const { error: markError } = await db().from("hub_import_batches").update({ status: "rolled_back" }).eq("id", batch.id).eq("status", "open");
  if (markError) return { success: false, error: markError.message };
  if (rows[0]?.project_id) await recordEvent(String(rows[0].project_id), "Hoàn tác nhập chi tiêu", String(batch.summary || ""), actor.name);
  return { success: true, message: `Đã hoàn tác ${inserted.length} khoản chi.` };
}

async function rollbackBudgetBatch(batch: Row, inserted: string[], backups: { id: string; projectId: string; fields: Record<string, unknown> }[], permission: string) {
  const actor = financeActor();
  const ids = [...inserted, ...backups.map((item) => item.id)];
  const { data, error } = ids.length
    ? await db().from("hub_budgets").select("id, status, project_id").in("id", ids)
    : { data: [], error: null };
  if (error) return { success: false, error: error.message };
  const rows = (data || []) as Row[];
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  if (inserted.some((id) => !byId.has(id))) return { success: false, error: "Một dòng ngân sách không còn nguyên. Chưa hoàn tác." };
  if (backups.some((item) => !byId.has(item.id))) return { success: false, error: "Một dòng ngân sách đã sửa không còn. Chưa hoàn tác." };
  if (rows.some((row) => row.status !== "draft")) return { success: false, error: "Có dòng đã duyệt hoặc đã đổi. Chưa hoàn tác." };
  rows.forEach((row) => {
    allowFinanceProject(String(row.project_id));
    requirePermission(actor, String(row.project_id), permission);
  });
  if (inserted.length) {
    const { error: deleteError } = await db().from("hub_budgets").delete().in("id", inserted).eq("status", "draft");
    if (deleteError) return { success: false, error: deleteError.message };
  }
  for (const backup of backups) {
    const { error: updateError } = await db().from("hub_budgets").update(backup.fields).eq("id", backup.id).eq("status", "draft");
    if (updateError) return { success: false, error: updateError.message };
  }
  const { error: markError } = await db().from("hub_import_batches").update({ status: "rolled_back" }).eq("id", batch.id).eq("status", "open");
  if (markError) return { success: false, error: markError.message };
  if (rows[0]?.project_id) await recordEvent(String(rows[0].project_id), "Hoàn tác nhập ngân sách", String(batch.summary || ""), actor.name);
  return { success: true, message: `Đã hoàn tác ${ids.length} dòng ngân sách.` };
}

async function createPlan(raw: unknown, actor: string) {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const code = String(input.code || "").trim();
  const project = projectIdOf(String(input.project || ""));
  if (!code || !project) return { success: false, error: "Chọn dự án và mã ngân sách" };
  allowFinanceProject(project);
  // Catalog and the code's existing rows are independent reads: fetch them together.
  const [catalog, existingRead] = await Promise.all([
    catalogMap(),
    db().from("hub_budgets").select("*").in("project_id", financeProjects()).eq("project_id", project).eq("code", code),
  ]);
  const catRow = catalog.get(code.toUpperCase());
  if (!catRow && !isOfficialFastCode(code)) return { success: false, error: `Mã ${code} không có trong danh mục ngân sách.` };
  if (isGroupRow(catRow) && !isBudgetableRow(catRow, catalogChildren(catalog))) return { success: false, error: `Mã ${code} là mã mẹ, không nhận số tiền. Chọn một mã con.` };
  const built = allocation(input);
  if (!built.ok) return built;
  const years = [...new Set(built.slots.map((slot) => slot.year))];
  const { data: existing, error: readError } = existingRead;
  if (readError) return { success: false, error: readError.message };
  const rows = (existing || []) as Row[];
  // B1-08: the request description is kept in the event trail, not in note (note drives classification).
  const description = String(input.description ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 300);
  const trail: { projectId: string; title: string; detail: string }[] = [];
  for (const year of years) {
    const current = rows.find((row) => String(row.month || "").startsWith(String(year)) && row.status !== "deleted");
    if (current?.status === "approved") requirePermission(financeActor(), project, "budget.approve");
    // A cycle replaces the year: only the hit months keep money, the others go back to 0.
    const replaceMonths = String(input.mode || "") === "Interval";
    const months = Array.from({ length: 12 }, (_, index) => (replaceMonths ? 0 : num(current?.[`t${index + 1}`])));
    built.slots.forEach((slot) => {
      if (slot.year === year) months[slot.month - 1] = slot.amount;
    });
    const planned = months.reduce((sum, item) => sum + item, 0);
    const storedType = replaceMonths ? "Every" + Math.round(Number(input.step)) : String(input.mode || "Monthly");
    const fields: Record<string, unknown> = {
      name: String((current?.name && String(current.name) !== code ? current.name : "") || catRow?.name || code),
      planned,
      budget_type: storedType,
      sheet_project: LABELS[project],
      note: String(input.note || current?.note || "Tạo trên Hub"),
      // Ghi đè số đã duyệt cũng về chờ duyệt — BQT phải duyệt lại trước khi vào sổ chính thức.
      status: "draft",
    };
    months.forEach((amount, index) => {
      fields[`t${index + 1}`] = amount;
    });
    const newId = crypto.randomUUID();
    const { error } = current
      ? await db().from("hub_budgets").update(fields).in("project_id", financeProjects()).eq("id", current.id)
      : await db().from("hub_budgets").insert({
          id: newId,
          project_id: project,
          code,
          month: String(year),
          created_at: new Date().toISOString(),
          created_by: financeActor().id,
          created_name: actor || "Hub",
          ...fields,
        });
    if (error) return { success: false, error: error.message };
    trail.push({ projectId: project, title: current ? "Sửa ngân sách" : "Tạo ngân sách", detail: [current ? String(current.id) : newId, code, description].filter(Boolean).join(EVENT_SEP) });
  }
  // Return only this code's rows (not the whole budget book): the grid merges them locally.
  // The trail is read after this save's "Sửa ngân sách" is written, so a returned line shows Pending again.
  await recordEvents(trail);
  const [savedRead, planTrail] = await Promise.all([
    db().from("hub_budgets").select("*").in("project_id", financeProjects()).eq("project_id", project).eq("code", code).neq("status", "deleted"),
    financeTrail(PLAN_TRAIL, [...rows.map((row) => String(row.id)), ...trail.map((item) => item.detail.split(EVENT_SEP)[0])]),
  ]);
  if (savedRead.error) return { success: true, message: "Đã ghi ngân sách", plans: [], years, project: LABELS[project] };
  const saved = ((savedRead.data || []) as Row[]).map((row) => planFrom(row, catalog, planTrail));
  return { success: true, message: "Đã ghi ngân sách", plans: saved, years, project: LABELS[project] };
}

/** Người gửi một dòng ngân sách: người tạo hoặc sửa gần nhất (theo nhật ký), không có thì người tạo dòng. */
async function planSubmitters(rows: { id: string; createdBy: string }[]) {
  const trail = await financeTrail(PLAN_TRAIL, rows.map((row) => row.id));
  const byId = new Map<string, string>();
  for (const row of rows) {
    const edits = (trail.get(row.id) || []).filter((event) => event.title === "Tạo ngân sách" || event.title === "Sửa ngân sách");
    byId.set(row.id, edits.at(-1)?.actorId || row.createdBy);
  }
  return byId;
}
/** Không ai tự duyệt dòng ngân sách mình gửi; chỉ quản trị toàn quyền được miễn. */
function selfApproval(submitter: string) {
  const actor = financeActor();
  return Boolean(submitter) && submitter === actor.id && !hasFullBusinessAccess(actor);
}

// A draft whose latest review was "Trả lại" and that was not edited afterwards waits for its creator, not for approval.
async function returnedPlanIds(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const trail = await financeTrail(PLAN_TRAIL, ids);
  const returned = new Set<string>();
  for (const id of ids) {
    const probe: Record<string, unknown> = { Status: "Pending" };
    applyPlanTrail(probe, trail.get(id) || []);
    if (probe.Status === "Rejected") returned.add(id);
  }
  return returned;
}

async function updatePlan(id: string, status: string, reasonRaw?: unknown) {
  if (status !== "Approved" && status !== "Rejected") return { success: false, error: "Trạng thái duyệt không hợp lệ." };
  const checked = reviewReason(status, reasonRaw);
  if ("error" in checked) return { success: false, error: checked.error };
  const { data: current, error: readError } = await db().from("hub_budgets").select("project_id, code, created_by, status").in("project_id", financeProjects()).eq("id", id).maybeSingle();
  if (readError) return { success: false, error: readError.message };
  const row = current as Row | null;
  if (!row) return { success: false, error: "Không thấy ngân sách" };
  // Only a line waiting for approval can be approved or returned; an approved line is changed by editing it.
  if (row.status !== "draft") return { success: false, error: row.status === "approved" ? "Dòng này đã duyệt. Muốn đổi số, sửa dòng để gửi duyệt lại." : "Dòng này không còn chờ duyệt." };
  if (status === "Approved" && (await returnedPlanIds([id])).has(id)) return { success: false, error: "Dòng này đã bị trả lại. Người lập cần sửa và gửi lại trước khi duyệt." };
  if (status === "Approved" && selfApproval((await planSubmitters([{ id, createdBy: String(row.created_by || "") }])).get(id) || "")) return { success: false, error: "Bạn là người gửi dòng này nên không tự duyệt được. Người duyệt khác cần duyệt." };
  const next = status === "Approved" ? "approved" : "draft";
  const { data: changed, error } = await db().from("hub_budgets").update({ status: next }).in("project_id", financeProjects()).eq("id", id).eq("status", "draft").select("id");
  if (error) return { success: false, error: error.message };
  if (!changed?.length) return { success: false, error: "Dòng này vừa được người khác xử lý. Tải lại để xem trạng thái mới." };
  const title = status === "Approved" ? "Duyệt ngân sách" : status === "Rejected" ? "Trả lại ngân sách" : "Ngân sách " + status;
  const detail = [id, String(row.code || "")].join(EVENT_SEP) + (checked.reason ? EVENT_SEP + "Lý do: " + checked.reason : "");
  await recordEvent(String(row.project_id), title, detail, "");
  return { success: true };
}

async function approvePlans(raw: unknown) {
  const options = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const project = projectIdOf(String(options.project || ""));
  // B1-06: with ids, approve exactly the lines the reviewer ticked (never other years or projects).
  const picked = reviewIds(options.ids);
  if (picked && "error" in picked) return { success: false, error: picked.error };
  // Explicit ids already pin the rows; a bad project label must not block them.
  if (options.project && !project && !picked) throw new AccessDenied();
  if (project && !picked) allowFinanceProject(project);
  else if (project && picked) {
    try { allowFinanceProject(project); } catch { /* ids still go through financeProjects() */ }
  }
  const year = String(options.fiscalYear || "");
  // Returned lines (latest review "Trả lại", not edited since) stay with their creator and are never approved here.
  let candidates = picked?.ids || null;
  if (!candidates) {
    let pending = db().from("hub_budgets").select("id").in("project_id", financeProjects()).eq("status", "draft");
    if (project) pending = pending.eq("project_id", project);
    if (year && options.allYears !== true) pending = pending.like("month", `${year}%`);
    const { data: draftRows, error: draftError } = await pending;
    if (draftError) return { success: false, error: draftError.message };
    candidates = ((draftRows || []) as Row[]).map((row) => String(row.id));
  }
  const returned = await returnedPlanIds(candidates);
  // Dòng chính người duyệt gửi thì bỏ qua (không tự duyệt).
  const owners = candidates.length ? await db().from("hub_budgets").select("id, created_by").in("project_id", financeProjects()).in("id", candidates) : { data: [], error: null };
  if (owners.error) return { success: false, error: owners.error.message };
  const submitters = await planSubmitters(((owners.data || []) as Row[]).map((row) => ({ id: String(row.id), createdBy: String(row.created_by || "") })));
  const own = new Set(candidates.filter((id) => selfApproval(submitters.get(id) || "")));
  const ownNote = own.size ? ` ${own.size} dòng do chính bạn gửi, cần người duyệt khác.` : "";
  const approvable = candidates.filter((id) => !returned.has(id) && !own.has(id));
  if (!approvable.length) {
    if (own.size) return { success: true, approved: 0, skipped: own.size + returned.size, notPending: picked ? picked.ids : undefined, returned: [...returned], message: "Không duyệt dòng nào." + ownNote };
    if (picked) return { success: true, approved: 0, skipped: picked.ids.length, notPending: picked.ids, returned: [...returned], message: returned.size ? `Không duyệt dòng nào: ${returned.size} dòng đã bị trả lại, chờ người lập sửa và gửi lại.` : "Không có dòng nào còn chờ duyệt." };
    return { success: true, approved: 0, skipped: returned.size, message: bulkApprovalNote(0, returned.size, "plan") };
  }
  let query = db().from("hub_budgets").update({ status: "approved" }).in("project_id", financeProjects()).eq("status", "draft").in("id", approvable).select("id, project_id, code");
  if (project && !picked) query = query.eq("project_id", project);
  const { data, error } = await query;
  if (error) return { success: false, error: error.message };
  const rows = (data || []) as Row[];
  await recordEvents(rows.map((row) => ({ projectId: String(row.project_id), title: "Duyệt ngân sách", detail: [String(row.id), String(row.code || "")].join(EVENT_SEP) })));
  if (picked) {
    const done = new Set(rows.map((row) => String(row.id)));
    const notPending = picked.ids.filter((id) => !done.has(id));
    const returnedNote = returned.size ? ` ${returned.size} dòng đã bị trả lại, chờ người lập sửa và gửi lại.` : "";
    const otherNote = notPending.length - returned.size - own.size > 0 ? ` ${notPending.length - returned.size - own.size} dòng không còn chờ duyệt.` : "";
    return { success: true, approved: rows.length, skipped: notPending.length, notPending, returned: [...returned], message: `Đã duyệt ${rows.length} dòng ngân sách đã chọn.` + returnedNote + otherNote + ownNote };
  }
  return { success: true, approved: rows.length, skipped: returned.size + own.size, message: bulkApprovalNote(rows.length, returned.size, "plan") + ownNote };
}

// Xóa dòng ngân sách: mã F7 (budget.delete) xóa mọi dòng; người lập (F3) chỉ xóa dòng chưa duyệt do chính mình gửi.
async function removePlan(id: string) {
  const { data, error: readError } = await db().from("hub_budgets").select("project_id, code, created_by, status").in("project_id", financeProjects()).eq("id", id).maybeSingle();
  if (readError) return { success: false, error: readError.message };
  const row = data as Row | null;
  if (!row || row.status === "deleted") return { success: false, error: "Không thấy dòng ngân sách này." };
  const actor = financeActor();
  const project = String(row.project_id);
  const canDeleteAny = hasPermission(actor, project, "budget.delete") && hasCode(actor, project, "F7");
  if (!canDeleteAny) {
    if (!hasPermission(actor, project, "budget.write") || !hasCode(actor, project, "F3")) throw new AccessDenied("Bạn không có quyền xóa ngân sách.");
    if (row.status !== "draft") return { success: false, error: "Dòng này đã duyệt, chỉ người có quyền xóa ngân sách mới xóa được." };
    const submitter = (await planSubmitters([{ id, createdBy: String(row.created_by || "") }])).get(id) || "";
    if (submitter !== actor.id) return { success: false, error: "Bạn chỉ xóa được dòng chưa duyệt do chính mình gửi." };
  }
  const { data: changed, error } = await db().from("hub_budgets").update({ status: "deleted" }).in("project_id", financeProjects()).eq("id", id).eq("status", String(row.status)).select("id");
  if (error) return { success: false, error: error.message };
  if (!changed?.length) return { success: false, error: "Dòng này vừa được người khác xử lý. Tải lại để xem trạng thái mới." };
  await recordEvent(project, "Xóa ngân sách", [id, String(row.code || "")].join(EVENT_SEP), "");
  return { success: true };
}

async function saveActual(raw: unknown, actor: string) {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const project = projectIdOf(String(input.project || ""));
  if (!project) return { success: false, error: "Chọn dự án của dòng ngân sách" };
  allowFinanceProject(project);
  const id = String(input.id || "");
  if (!spendAttachmentId(id)) return { success: false, error: "Mã yêu cầu chi không hợp lệ." };
  // B1-07: "Tính vào ngân sách tháng" wins; the document date only fills it when the month is missing.
  const monthInput = String(input.month || "").trim();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthInput) ? monthInput : String(input.date || input.month || "").slice(0, 7);
  const note = String(input.note || "");
  const overspendReason = eventText(input.overspendReason);
  const rawType = String(input.overspendType || "").replace(/^over_/, "");
  const overspendType = OVERSPEND_TYPES.includes(rawType) ? rawType : overspendReason ? "other" : "";
  const amount = num(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { success: false, error: "Số tiền phải lớn hơn 0." };
  const existing = await db().from("hub_spends").select("project_id, created_by, status, code, month, amount, detail, note, attachments").eq("id", id).maybeSingle();
  if (existing.error) return { success: false, error: existing.error.message };
  if (existing.data) {
    if (existing.data.project_id !== project || existing.data.created_by !== financeActor().id) throw new AccessDenied();
    let requestedKeys: string[];
    try { requestedKeys = readFinanceAttachmentLines(input.attachments, project, financeActor().id, id).map((file) => file.key); }
    catch { return { success: false, error: "Chứng từ của yêu cầu đã lưu không khớp. Tải lại danh sách để kiểm tra." }; }
    const savedKeys = (Array.isArray(existing.data.attachments) ? existing.data.attachments as FinanceAttachment[] : []).map((file) => file.key);
    // Older rows stored the overspend explanation in note; accept either when the same request is resent.
    const sameNote = existing.data.note === note || (!note && existing.data.note === String(input.overspendReason || ""));
    if (existing.data.status === "Pending" && existing.data.code === String(input.code || "") && existing.data.month === month && num(existing.data.amount) === amount && existing.data.detail === String(input.description || "") && sameNote && JSON.stringify(savedKeys) === JSON.stringify(requestedKeys)) return { success: true, existing: true };
    return { success: false, error: "Yêu cầu này đã được lưu với nội dung khác. Tải lại danh sách để kiểm tra." };
  }
  // B1-16: "Sửa và gửi lại" creates a new request linked to the creator's own returned one.
  const resubmitOf = String(input.resubmitOf || "").trim();
  if (resubmitOf) {
    if (!spendAttachmentId(resubmitOf) || resubmitOf === id) return { success: false, error: "Yêu cầu gốc không hợp lệ." };
    const original = await db().from("hub_spends").select("project_id, created_by, status").in("project_id", financeProjects()).eq("id", resubmitOf).maybeSingle();
    if (original.error) return { success: false, error: original.error.message };
    const source = original.data as Row | null;
    if (!source || source.project_id !== project || source.created_by !== financeActor().id) throw new AccessDenied();
    if (source.status !== "Rejected") return { success: false, error: "Chỉ gửi lại được yêu cầu đã bị trả lại." };
  }
  // The code must be a budget code that takes money, and going over the month's approved budget needs an explanation.
  const spendCode = String(input.code || "").trim();
  const spendCatalog = await catalogMap();
  const spendCat = spendCatalog.get(spendCode.toUpperCase());
  if (!spendCode || (!spendCat && !isOfficialFastCode(spendCode))) return { success: false, error: `Mã ${spendCode || "(trống)"} không có trong danh mục ngân sách.` };
  if (isGroupRow(spendCat) && !isBudgetableRow(spendCat, catalogChildren(spendCatalog))) return { success: false, error: `Mã ${spendCode} là mã mẹ, chọn một mã con.` };
  const monthMatch = /^(\d{4})-(\d{2})$/.exec(month);
  if (!monthMatch) return { success: false, error: "Chọn tháng tính vào ngân sách (MM/YYYY)." };
  if (!overspendReason) {
    const monthNo = Number(monthMatch[2]);
    const [{ data: planRows, error: planError }, { data: spendRows, error: spendError }] = await Promise.all([
      db().from("hub_budgets").select("*").eq("project_id", project).eq("code", spendCode).eq("status", "approved").like("month", `${monthMatch[1]}%`),
      db().from("hub_spends").select("id, amount").eq("project_id", project).eq("code", spendCode).eq("month", month).in("status", ["Approved", "Pending"]),
    ]);
    if (planError || spendError) return { success: false, error: "Chưa kiểm tra được ngân sách còn lại. Thử lại sau." };
    const monthBudget = ((planRows || []) as Row[]).reduce((sum, row) => sum + num(row[`t${monthNo}`]), 0);
    const used = ((spendRows || []) as Row[]).filter((row) => String(row.id) !== id).reduce((sum, row) => sum + num(row.amount), 0);
    if (used + amount > monthBudget) {
      return { success: false, needsReason: true, error: monthBudget > 0
        ? `Vượt ngân sách tháng ${monthMatch[2]}/${monthMatch[1]} của mã ${spendCode} (còn ${Math.max(0, monthBudget - used).toLocaleString("vi-VN")} đ). Nhập giải trình vượt ngân sách.`
        : `Mã ${spendCode} chưa có ngân sách đã duyệt cho tháng ${monthMatch[2]}/${monthMatch[1]}. Nhập giải trình nếu vẫn cần chi.` };
    }
  }
  let attachments: FinanceAttachment[];
  try {
    const lines = readFinanceAttachmentLines(input.attachments, project, financeActor().id, id);
    attachments = await Promise.all(lines.map(async ({ name, key }) => {
      const { data, error } = await db().storage.from(FINANCE_ATTACHMENT_BUCKET).info(key);
      if (error || !data || !data.size || data.size > FINANCE_ATTACHMENT_LIMIT || !financeAttachmentType(name, data.contentType || "")) {
        throw new Error("Chứng từ chưa tải xong hoặc không đúng định dạng: " + name);
      }
      return { name, key, mime: data.contentType || "", size: data.size };
    }));
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : "Chứng từ không hợp lệ." }; }
  const { error } = await db().from("hub_spends").insert({
    id,
    project_id: project,
    name: String(input.description || input.code || "Chi tiêu"),
    code: String(input.code || ""),
    month: month || String(new Date().getFullYear()),
    amount,
    note,
    detail: String(input.description || ""),
    attachments,
    status: "Pending",
    sheet_project: LABELS[project],
    created_at: new Date().toISOString(),
    created_by: financeActor().id,
    created_name: actor || "Hub",
  });
  if (error) return { success: false, error: error.message };
  const code = eventText(input.code, 80);
  const trail: { projectId: string; title: string; detail: string }[] = [];
  if (overspendReason || overspendType) trail.push({ projectId: project, title: "Giải trình vượt NS", detail: [id, code, overspendType, overspendReason].join(EVENT_SEP) });
  if (resubmitOf) trail.push({ projectId: project, title: "Gửi lại chi", detail: [id, "thay cho " + resubmitOf].join(EVENT_SEP) });
  await recordEvents(trail);
  return { success: true };
}

function spendEventDetail(row: Row, reason = "") {
  return [String(row.id), String(row.code || ""), String(Math.round(num(row.amount)))].join(EVENT_SEP) + (reason ? EVENT_SEP + "Lý do: " + reason : "");
}

async function updateActual(id: string, status: string, reasonRaw?: unknown) {
  if (status !== "Approved" && status !== "Rejected") return { success: false, error: "Trạng thái duyệt không hợp lệ." };
  const checked = reviewReason(status, reasonRaw);
  if ("error" in checked) return { success: false, error: checked.error };
  const { data: current, error: readError } = await db().from("hub_spends").select("status").in("project_id", financeProjects()).eq("id", id).maybeSingle();
  if (readError) return { success: false, error: readError.message };
  if (!current) return { success: false, error: "Không thấy yêu cầu chi" };
  // Only a request waiting for approval can be approved or returned. A returned one comes back through "Sửa và gửi lại".
  if ((current as Row).status !== "Pending") {
    const now = String((current as Row).status || "");
    return { success: false, error: now === "Approved" ? "Yêu cầu này đã duyệt, không đổi được nữa." : now === "Rejected" ? "Yêu cầu này đã bị trả lại. Người lập cần sửa và gửi lại." : "Yêu cầu này không còn chờ duyệt." };
  }
  const { data, error } = await db().from("hub_spends").update({ status }).in("project_id", financeProjects()).eq("id", id).eq("status", "Pending").select("id, project_id, code, amount");
  if (error) return { success: false, error: error.message };
  if (!data?.length) return { success: false, error: "Yêu cầu này vừa được người khác xử lý. Tải lại để xem trạng thái mới." };
  // B1-04: every single review leaves a trail entry (who, when, why) in the finance log.
  if (status === "Approved" || status === "Rejected") {
    await recordEvents(((data || []) as Row[]).map((row) => ({ projectId: String(row.project_id), title: status === "Approved" ? "Duyệt chi" : "Trả lại chi", detail: spendEventDetail(row, checked.reason) })));
  }
  return { success: true };
}

async function approveActuals(raw: unknown) {
  const options = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const project = projectIdOf(String(options.project || ""));
  const picked = reviewIds(options.ids);
  if (picked && "error" in picked) return { success: false, error: picked.error };
  let query = db().from("hub_spends").update({ status: "Approved" }).in("project_id", financeProjects()).eq("status", "Pending").select("id, project_id, code, amount");
  if (options.project && !project) throw new AccessDenied();
  if (project) { allowFinanceProject(project); query = query.eq("project_id", project); }
  const year = Number(options.fiscalYear);
  if (picked) query = query.in("id", picked.ids);
  else if (year) query = query.like("month", `${year}-%`);
  const { data, error } = await query;
  if (error) return { success: false, error: error.message };
  const rows = (data || []) as Row[];
  await recordEvents(rows.map((row) => ({ projectId: String(row.project_id), title: "Duyệt chi", detail: spendEventDetail(row) })));
  if (picked) {
    const done = new Set(rows.map((row) => String(row.id)));
    const notPending = picked.ids.filter((id) => !done.has(id));
    return { success: true, approved: rows.length, skipped: notPending.length, notPending, message: `Đã duyệt ${rows.length} yêu cầu chi đã chọn.` + (notPending.length ? ` ${notPending.length} yêu cầu không còn chờ duyệt.` : "") };
  }
  return { success: true, approved: rows.length, skipped: 0, message: bulkApprovalNote(rows.length, 0, "spend") };
}

// B1-17: exporting a budget proposal leaves one line in the finance log (no budget data changes).
async function recordBudgetMinutes(raw: unknown) {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const project = resolveFinanceProject(String(input.project || ""));
  if (!project) return { success: false, error: "Chọn một dự án trước khi xuất tờ trình." };
  allowFinanceProject(project);
  const scope = input.scope === "pending" ? "Chỉ phần chờ duyệt" : "Toàn bộ năm";
  const detail = [eventText(input.docNo, 80) || "(chưa có số)", "Năm " + (Number(input.year) || ""), scope].join(EVENT_SEP);
  await recordEvent(project, "Xuất tờ trình ngân sách", detail, "");
  return { success: true };
}

async function removeActual(id: string, actor: string) {
  const { data, error } = await db().from("hub_spends").update({ status: "Deleted" }).in("project_id", financeProjects()).eq("id", id).select("project_id, code").maybeSingle();
  if (error) return { success: false, error: error.message };
  const row = data as Row | null;
  if (!row) return { success: false, error: "Không thấy yêu cầu chi" };
  await recordEvent(String(row.project_id), "Xóa chi tiêu", String(row.code || id), actor);
  return { success: true };
}

function opsStorageKey(account: string) {
  return "ops:" + createHash("sha256").update(account.trim().toLowerCase()).digest("base64url").slice(0, 24);
}

async function readOpsConfig(account: string, project: string) {
  const projectId = projectIdOf(project);
  if (!projectId) return { success: false, error: "Chọn dự án" };
  allowFinanceProject(projectId);
  const { data, error } = await db().from("hub_settings").select("value").in("project_id", financeProjects()).eq("project_id", projectId).eq("module_id", "finance").eq("key", opsStorageKey(account)).maybeSingle();
  if (error) return { success: false, error: error.message };
  let stored: { config?: unknown; version?: number; savedAt?: string; savedBy?: string } | null = null;
  if (data) {
    try {
      stored = JSON.parse(String((data as Row).value || "null"));
    } catch {
      stored = null;
    }
  }
  return { success: true, found: !!stored, config: stored?.config || null, version: Number(stored?.version || 0), savedAt: String(stored?.savedAt || ""), savedBy: String(stored?.savedBy || "") };
}

async function writeOpsConfig(account: string, project: string, raw: unknown, expectedVersion: unknown) {
  const projectId = projectIdOf(project);
  if (!projectId) return { success: false, error: "Chọn dự án" };
  allowFinanceProject(projectId);
  const config = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const periodMode = String(config.periodMode || "eight");
  const startMonth = Number(config.startMonth || 1);
  const quarter = Number(config.quarter || 1);
  if (!["eight", "quarter", "year", "ytd"].includes(periodMode) || startMonth < 1 || startMonth > 5 || quarter < 1 || quarter > 4) {
    return { success: false, error: "Kỳ báo cáo không hợp lệ" };
  }
  const saved = { periodMode, startMonth, quarter, mapping: config.mapping || {}, feeMapping: config.feeMapping || {} };
  const current = await readOpsConfig(account, project);
  if (!current.success) return current;
  const version = Number(current.version || 0);
  if (Number(expectedVersion) !== version) {
    return { success: false, code: "CONFIG_CONFLICT", error: "Cấu hình đã thay đổi trên thiết bị khác", config: current.config, version, savedAt: current.savedAt, savedBy: current.savedBy };
  }
  const savedAt = new Date().toISOString();
  const savedBy = financeActor().name.trim();
  const value = JSON.stringify({ version: version + 1, config: saved, savedAt, savedBy });
  if (value.length > 8000) return { success: false, error: "Cấu hình báo cáo quá lớn" };
  const { error } = await db().from("hub_settings").upsert({
    project_id: projectId,
    module_id: "finance",
    key: opsStorageKey(account),
    value,
  });
  if (error) return { success: false, error: error.message };
  return { success: true, config: saved, version: version + 1, savedAt, savedBy };
}

async function operations(project: string, year: unknown) {
  const projectId = projectIdOf(project);
  if (!projectId) return { success: false, error: "Chọn dự án" };
  allowFinanceProject(projectId);
  for (const permission of ["budget.read", "spend.read", "debt.read"]) requirePermission(financeActor(), projectId, permission);
  const fy = Number(year) || new Date().getFullYear();
  const [plans, actuals, debtResult] = await Promise.all([
    plansPayload(),
    actualsPayload(),
    db().rpc("hub_m3_ops_debt_open", { p_project: projectId, p_year: String(fy) }),
  ]);
  if (debtResult.error) return { success: false, error: debtResult.error.message };
  const wanted = project.trim().toLowerCase();
  const debt = Array.isArray(debtResult.data) ? debtResult.data : [];
  const debtScope = await debtHeaderScope(projectId, String(fy));
  return {
    success: true,
    project,
    year: fy,
    plans: plans.plans.filter((plan) => String(plan.Project).toLowerCase() === wanted && Number(plan.FiscalYear) === fy),
    actuals: actuals.data.filter((row) => String(row.Project).toLowerCase() === wanted && Number(row.FiscalYear) === fy),
    catalog: plans.catalog,
    debt,
    debtScope,
    debtMeta: { year: fy, rows: debt.length, source: "database" },
    warning: debt.length ? "" : debtScope === "overdue-only" ? "Năm này chỉ có danh sách quá hạn, chưa có số phải thu." : "Năm này chưa có dòng phí có số phải thu.",
    loadedAt: new Date().toISOString(),
  };
}

async function debtHeaderScope(projectId: string, year: string) {
  const base = () => db().from("hub_debts").select("id", { count: "exact", head: true }).eq("project_id", projectId).like("fee_month", `${year}-%`).eq("removed", false).eq("prepaid", false);
  const [receivable, overdue] = await Promise.all([
    base().not("receivable", "is", null),
    base().is("receivable", null).not("remaining", "is", null),
  ]);
  if (receivable.error) throw new Error(receivable.error.message);
  if (overdue.error) throw new Error(overdue.error.message);
  if ((overdue.count || 0) > 0 && (receivable.count || 0) === 0) return "overdue-only";
  return "";
}
