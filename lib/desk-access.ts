import { hasFullBusinessAccess } from "./role-levels";
import { hasPermission } from "./permissions";
import type { HubUser } from "./types";
import type { DeskData } from "./work-shared";

// The response sent to a Client Component must not include unrelated modules.
export const DESK_FIELDS: Record<string, Array<keyof DeskData>> = {
  bmb: ["reports"],
  "patrol-admin": ["points", "scans", "issues", "units", "shifts", "routes", "settings", "scanTotal", "scanDate"],
  "patrol-field": ["points", "scans", "issues", "shifts", "routes", "scanTotal", "scanDate"],
  "cs-admin": ["tickets", "units", "groups", "settings"], "cs-resident": ["tickets"],
  finance: ["debts", "debtMonths", "debtMonth", "budgets", "proposals", "spends", "ops", "units"],
  tasks: ["tasks", "groups", "roster"],
};

export function deskFields(moduleId: string, user: HubUser, projectId: string) {
  const fields = new Set(DESK_FIELDS[moduleId] ?? []);
  if (moduleId === "finance") {
    if (!hasPermission(user, projectId, "debt.read")) for (const key of ["debts", "debtMonths", "debtMonth"] as const) fields.delete(key);
    if (!hasPermission(user, projectId, "budget.read")) for (const key of ["budgets", "proposals"] as const) fields.delete(key);
    if (!hasPermission(user, projectId, "spend.read")) fields.delete("spends");
  }
  return fields;
}

export function scopeDesk(data: DeskData, moduleId: string, user: HubUser, projectId: string): DeskData {
  const allowed = deskFields(moduleId, user, projectId);
  const result = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, allowed.has(key as keyof DeskData) ? value : key === "debtMonth" || key === "scanDate" ? "" : key === "scanTotal" ? 0 : []])) as DeskData;
  if (moduleId === "cs-resident" && !hasFullBusinessAccess(user)) {
    result.tickets = result.tickets.filter(ticket => ticket.createdBy === user.id).map(ticket => ({ ...ticket, messages: ticket.messages.filter(message => !message.internal) }));
  }
  if (moduleId === "patrol-field") {
    result.points = result.points.map(point => ({ ...point, qrToken: "" }));
    if (!hasFullBusinessAccess(user)) result.scans = result.scans.filter(scan => scan.createdBy === user.id);
  }
  if (moduleId === "patrol-admin" && !hasPermission(user, projectId, "patrol.manage")) {
    result.points = result.points.map(point => ({ ...point, qrToken: "" }));
  }
  if (moduleId === "tasks" && !hasPermission(user, projectId, "task.manage")) {
    result.tasks = result.tasks.filter(task => task.createdBy === user.id || task.assignee.split(",").map(name => name.trim()).includes(user.name));
  }
  result.groups = result.groups.filter(group => group.moduleId === moduleId);
  result.settings = result.settings.filter(setting => setting.moduleId === moduleId);
  return result;
}
