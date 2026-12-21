import { supabaseAdmin } from "./db";
import { hasPermission } from "./permissions";
import { hubToday, type TaskAttention } from "./task-reminders";
import { residentUnitIds } from "./resident-units";
import type { HubUser } from "./types";

type Count = number | null;
type TaskSignal = { id: string; title: string; assignee: string; due: string; kind: "overdue" | "soon"; days: number };
type IncidentSignal = { id: string; reportNo: string; title: string };
export type DashboardInsights = {
  readAt: string;
  tasks: { scope: string; open: number; done: number; cancel: number; total: number; overdue: number; soon: number; top: TaskSignal[] } | null;
  incidents: { pending: Count; returned: Count; capaOverdue: Count; pendingTop: IncidentSignal | null; returnedTop: IncidentSignal | null; capaOverdueTop: IncidentSignal | null } | null;
  tickets: { scope: "Dự án" | "Của tôi"; moduleId: "cs-admin" | "cs-resident"; open: Count; high: Count } | null;
  field: { scope: "Dự án" | "Của tôi"; moduleId: "patrol-admin" | "patrol-field"; open: Count; overdue: Count; alerts?: Count } | null;
  finance: { year: string; remaining: number | null; receivable: number | null; collected: number | null; debtors: number | null; aged: number | null; latestMonth: string; latestRemaining: number | null; previousRemaining: number | null; trend: { month: string; remaining: number | null }[] } | null;
  financeAvailable: boolean;
  report: { month: string; status: string; done: number | null; total: number | null } | null;
  reportAvailable: boolean;
  reportLoadFailed: boolean;
};

type CountQuery = PromiseLike<{ count: number | null; error: unknown }>;
async function count(query: CountQuery): Promise<Count> {
  try { const result = await query; return result.error ? null : result.count; } catch { return null; }
}
function number(value: unknown): number | null { if (value === null || value === undefined || value === "") return null; const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : null; }

export async function dashboardInsights(user: HubUser, projectId: string, enabled: Set<string>, attention: TaskAttention): Promise<DashboardInsights> {
  const today = hubToday();
  const year = today.slice(0, 4);
  const db = supabaseAdmin();
  const result: DashboardInsights = {
    readAt: new Date().toISOString(),
    tasks: attention.visible ? {
      scope: hasPermission(user, projectId, "task.manage") ? "Toàn dự án" : "Của tôi",
      open: attention.open, done: attention.done, cancel: attention.cancel, total: attention.total,
      overdue: attention.items.filter(item => item.kind === "overdue").length,
      soon: attention.items.filter(item => item.kind === "soon").length,
      top: attention.items.slice(0, 3).map(({ id, title, assignee, due, kind, days }) => ({ id, title, assignee, due, kind, days })),
    } : null,
    incidents: null, tickets: null, field: null, finance: null,
    financeAvailable: enabled.has("finance") && hasPermission(user, projectId, "debt.read"),
    report: null, reportAvailable: enabled.has("bmb") && hasPermission(user, projectId, "report.read"), reportLoadFailed: false,
  };
  if (!db) return result;
  const jobs: Promise<void>[] = [];
  if (enabled.has("incidents") && hasPermission(user, projectId, "incident.read")) jobs.push((async () => {
    const [pending, returned, capaOverdue] = await Promise.all([
      count(db.from("hub_incidents").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("status", "pending")),
      count(db.from("hub_incidents").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("status", "changes_requested")),
      count(db.from("hub_incident_actions").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("status", "open").lt("due_date", today)),
    ]);
    const top = async (status: string): Promise<IncidentSignal | null> => {
      const { data, error } = await db.from("hub_incidents").select("id,report_no,title").eq("project_id", projectId).eq("status", status).order("updated_at", { ascending: false }).limit(1);
      if (error || !data?.[0]) return null;
      return { id: String(data[0].id), reportNo: String(data[0].report_no), title: String(data[0].title || "") };
    };
    const overdueTop = async (): Promise<IncidentSignal | null> => {
      const action = await db.from("hub_incident_actions").select("incident_id").eq("project_id", projectId).eq("status", "open").lt("due_date", today).order("due_date", { ascending: true }).limit(1);
      const id = action.error ? "" : String(action.data?.[0]?.incident_id || "");
      if (!id) return null;
      const report = await db.from("hub_incidents").select("id,report_no,title").eq("project_id", projectId).eq("id", id).maybeSingle();
      return report.error || !report.data ? null : { id: String(report.data.id), reportNo: String(report.data.report_no), title: String(report.data.title || "") };
    };
    const [pendingTop, returnedTop, capaOverdueTop] = await Promise.all([pending ? top("pending") : null, returned ? top("changes_requested") : null, capaOverdue ? overdueTop() : null]);
    result.incidents = { pending, returned, capaOverdue, pendingTop, returnedTop, capaOverdueTop };
  })());
  const ticketAdmin = enabled.has("cs-admin") && hasPermission(user, projectId, "ticket.read");
  const ticketOwn = !ticketAdmin && enabled.has("cs-resident") && hasPermission(user, projectId, "resident.read");
  if (ticketAdmin || ticketOwn) jobs.push((async () => {
    const owner = ticketOwn ? user.id : null;
    const unitIds = ticketOwn ? await residentUnitIds(user, projectId) : null;
    if (unitIds && !unitIds.length) { result.tickets = { scope: "Của tôi", moduleId: "cs-resident", open: 0, high: 0 }; return; }
    const [open, high] = await Promise.all([
      count((owner && unitIds ? db.from("hub_tickets").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("created_by", owner).in("unit_id", unitIds) : db.from("hub_tickets").select("id", { count: "exact", head: true }).eq("project_id", projectId)).in("status", ["new", "doing"])),
      count((owner && unitIds ? db.from("hub_tickets").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("created_by", owner).in("unit_id", unitIds) : db.from("hub_tickets").select("id", { count: "exact", head: true }).eq("project_id", projectId)).eq("priority", "cao").in("status", ["new", "doing"])),
    ]);
    result.tickets = { scope: ticketOwn ? "Của tôi" : "Dự án", moduleId: ticketOwn ? "cs-resident" : "cs-admin", open, high };
  })());
  const fieldAdmin = enabled.has("patrol-admin") && hasPermission(user, projectId, "patrol.read");
  const fieldOwn = !fieldAdmin && enabled.has("patrol-field") && hasPermission(user, projectId, "field.read");
  if (fieldAdmin || fieldOwn) jobs.push((async () => {
    const owner = fieldOwn ? user.id : null;
    const [open, overdue, alerts] = await Promise.all([
      count((owner ? db.from("hub_issues").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("created_by", owner) : db.from("hub_issues").select("id", { count: "exact", head: true }).eq("project_id", projectId)).eq("status", "open")),
      count((owner ? db.from("hub_issues").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("created_by", owner) : db.from("hub_issues").select("id", { count: "exact", head: true }).eq("project_id", projectId)).eq("status", "open").lt("due", today).neq("due", "")),
      fieldAdmin ? count(db.from("hub_patrol_alerts").select("id", { count: "exact", head: true }).eq("project_id", projectId).is("seen_at", null)) : Promise.resolve(0),
    ]);
    result.field = { scope: fieldOwn ? "Của tôi" : "Dự án", moduleId: fieldOwn ? "patrol-field" : "patrol-admin", open, overdue, alerts };
  })());
  if (result.financeAvailable) jobs.push((async () => {
    try {
      const { data, error } = await db.rpc("hub_m3_debt_overview_kpi", { p_project: projectId, p_year: year });
      if (error || !data || typeof data !== "object") return;
      const raw = data as Record<string, unknown>;
      const monthMap = raw.monthMap && typeof raw.monthMap === "object" ? raw.monthMap as Record<string, { rem?: unknown }> : {};
      const months = Object.keys(monthMap).filter(month => /^\d{4}-\d{2}$/.test(month)).sort();
      const latestMonth = months.at(-1) || "";
      const previousMonth = months.at(-2) || "";
      const aging = Array.isArray(raw.aging) ? raw.aging as Array<{ key?: string; remaining?: unknown }> : [];
      result.finance = { year, remaining: number(raw.remaining), receivable: number(raw.receivable), collected: number(raw.collected), debtors: number(raw.debtors), aged: number(aging.find(item => item.key === "m4")?.remaining), latestMonth, latestRemaining: latestMonth ? number(monthMap[latestMonth]?.rem) : null, previousRemaining: previousMonth ? number(monthMap[previousMonth]?.rem) : null, trend: months.slice(-6).map(month => ({ month, remaining: number(monthMap[month]?.rem) })) };
    } catch { /* Show unavailable rather than a false zero. */ }
  })());
  if (result.reportAvailable) jobs.push((async () => {
    try {
      const { data, error } = await db.from("hub_reports").select("id,month,status").eq("project_id", projectId).order("month", { ascending: false }).limit(1);
      if (error) { result.reportLoadFailed = true; return; }
      if (!data?.length) return;
      const row = data[0];
      const sections = await db.from("hub_report_sections").select("done").eq("report_id", row.id).limit(50);
      result.report = { month: String(row.month), status: String(row.status), done: sections.error ? null : (sections.data || []).filter(item => item.done).length, total: sections.error ? null : (sections.data || []).length };
    } catch { result.reportLoadFailed = true; }
  })());
  await Promise.all(jobs);
  result.readAt = new Date().toISOString();
  return result;
}
