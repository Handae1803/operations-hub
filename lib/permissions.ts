import { financeCodesFromPermissions, FINANCE_CODES, knownCode, TASK_CODES, TASK_MANAGER_CODES, taskCodesFromPermissions } from "./codes";
import { PROJECTS } from "./projects";
import type { HubUser } from "./types";
import { hasFullBusinessAccess, isSystemAdmin } from "./role-levels";

export class AccessDenied extends Error {
  readonly status = 403;
  constructor(message = "Bạn không có quyền thực hiện thao tác trong dự án này.") {
    super(message);
    this.name = "AccessDenied";
  }
}

export const MODULE_READ: Record<string, string> = {
  bmb: "report.read", incidents: "incident.read", onoff: "field.read", "patrol-admin": "patrol.read", "patrol-field": "field.read",
  "cs-admin": "ticket.read", "cs-resident": "resident.read", finance: "finance.read", tasks: "task.read", totrinh: "totrinh.read",
};
export const WORK_PERMISSIONS: Record<string, Record<string, string>> = {
  bmb: { "report.create": "report.write", "report.section": "report.write", "report.lock": "report.lock" },
  "patrol-admin": {
    "point.create": "patrol.manage", "point.toggle": "patrol.manage", "point.rotate": "patrol.manage", "alert.seen": "patrol.read", "issue.create": "issue.write", "issue.close": "issue.close",
    "shift.save": "patrol.manage", "shift.remove": "patrol.manage", "route.save": "patrol.manage", "route.remove": "patrol.manage", "setting.save": "patrol.manage", "patrol.close": "patrol.manage",
  },
  "patrol-field": { "scan.create": "field.submit", "issue.create": "issue.write" },
  "cs-admin": { "ticket.create": "ticket.write", "ticket.update": "ticket.assign", "ticket.message": "ticket.reply", "sla.save": "ticket.manage", "group.save": "ticket.manage", "group.remove": "ticket.manage" },
  "cs-resident": { "ticket.create": "resident.submit", "ticket.message": "resident.reply" },
  finance: {
    "debt.save": "debt.write", "debt.remove": "debt.delete", "budget.save": "budget.write",
    "proposal.save": "proposal.write", "proposal.status": "budget.approve", "spend.save": "spend.write",
    "spend.remove": "spend.delete", "ops.save": "finance.configure", "ops.remove": "finance.configure",
  },
  tasks: { "task.create": "task.create", "task.status": "task.update", "task.comment": "task.reply", "group.save": "task.manage", "group.remove": "task.manage", "roster.save": "task.manage", "roster.remove": "task.manage" },
};
const FINANCE_READ = ["finance.read", "debt.read", "budget.read", "spend.read", "finance.audit"];
// Kế toán / duyệt / kiểm tra tài chính cũng nhận và giao việc như nhân viên nội bộ.
const TASK_WORK = ["task.read", "task.create", "task.update", "task.reply"];
export const ROLES: Record<string, { name: string; permissions: string[] }> = {
  manager: { name: "Quản lý dự án", permissions: ["report.read", "report.write", "report.lock", "incident.read", "incident.write", "incident.manage", "patrol.read", "patrol.manage", "field.read", "field.submit", "field.manual", "issue.write", "issue.close", "ticket.read", "ticket.write", "ticket.assign", "ticket.reply", "ticket.manage", "task.read", "task.create", "task.update", "task.reply", "task.manage", "onoff.propose", "onoff.approve.site", "onoff.timer", "onoff.close", "totrinh.read", "totrinh.write", "totrinh.manage"] },
  "dept-head": { name: "Trưởng phòng phụ trách dự án", permissions: ["report.read", "incident.read", "patrol.read", "field.read", "onoff.approve.dept", "totrinh.read"] },
  guard: { name: "Nhân viên hiện trường", permissions: ["incident.read", "incident.write", "field.read", "field.submit", "issue.write"] },
  "patrol-scanner": { name: "Bảo vệ chỉ quét tuần tra", permissions: ["patrol.scan", "issue.write"] },
  "shift-lead": { name: "Trưởng ca hiện trường", permissions: ["incident.read", "incident.write", "field.read", "field.submit", "field.manual", "issue.write", "patrol.read"] },
  resident: { name: "Cư dân", permissions: ["resident.read", "resident.submit", "resident.reply"] },
  "finance-editor": { name: "Kế toán", permissions: [...FINANCE_READ, "debt.write", "budget.write", "proposal.write", "spend.write", "finance.configure", "totrinh.read", "totrinh.write", ...TASK_WORK] },
  "finance-approver": { name: "Duyệt tài chính", permissions: [...FINANCE_READ, "budget.approve", "spend.approve", "totrinh.read", ...TASK_WORK] },
  auditor: { name: "Kiểm tra tài chính", permissions: [...FINANCE_READ, ...TASK_WORK] },
  staff: { name: "Nhân viên nội bộ", permissions: ["incident.read", "incident.write", "task.read", "task.create", "task.update", "task.reply"] },
};
export const PERMISSIONS = [...new Set([
  ...Object.values(ROLES).flatMap(role => role.permissions),
  ...Object.values(WORK_PERMISSIONS).flatMap(actions => Object.values(actions)), "finance.export", "task.export", "budget.delete", "incident.approve", "onoff.approve.division",
])].sort();

export function canAccessProject(user: HubUser, projectId: string): boolean {
  if (!PROJECTS.some(project => project.id === projectId)) return false;
  return hasFullBusinessAccess(user) || user.grants.some(grant => grant.projectId === projectId && Object.hasOwn(ROLES, grant.role));
}
export function hasPermission(user: HubUser, projectId: string, permission: string): boolean {
  if (!PERMISSIONS.includes(permission) || !canAccessProject(user, projectId)) return false;
  if (hasFullBusinessAccess(user)) return true;
  const grants = user.grants.filter(grant => grant.projectId === projectId);
  if (grants.some(grant => grant.deny?.includes(permission))) return false;
  return grants.some(grant => grant.allow?.includes(permission) || ROLES[grant.role]?.permissions.includes(permission));
}
export function requireProject(user: HubUser, projectId: string): void {
  if (!canAccessProject(user, projectId)) throw new AccessDenied();
}
export function requirePermission(user: HubUser, projectId: string, permission: string): void {
  if (!hasPermission(user, projectId, permission)) throw new AccessDenied();
}
// Tài khoản chỉ quét tuần tra (patrol.scan) mở được màn quét và gửi lượt, không mở được phân hệ hiện trường khác.
const PATROL_FIELD_SCAN: Record<string, true> = { "field.read": true, "field.submit": true };
export function canScanPatrol(user: HubUser, projectId: string, permission: "field.read" | "field.submit"): boolean {
  return hasPermission(user, projectId, permission) || hasPermission(user, projectId, "patrol.scan");
}
export function isPatrolScanOnly(user: HubUser, projectId: string): boolean {
  return hasPermission(user, projectId, "patrol.scan") && !hasPermission(user, projectId, "field.read");
}
export function canOpenModule(user: HubUser, moduleId: string, projectId: string): boolean {
  if (moduleId === "patrol-field") return canScanPatrol(user, projectId, "field.read");
  const permission = MODULE_READ[moduleId];
  return permission ? hasPermission(user, projectId, permission) : isSystemAdmin(user) && canAccessProject(user, projectId);
}
export function requireModule(user: HubUser, moduleId: string, projectId: string): void {
  if (!canOpenModule(user, moduleId, projectId)) throw new AccessDenied();
}
export function requireWorkAction(user: HubUser, moduleId: string, projectId: string, action: string, payload: Record<string, unknown>): void {
  requireModule(user, moduleId, projectId);
  const permission = action === "proposal.status" && !["approved", "rejected"].includes(String(payload.status))
    ? "proposal.write" : WORK_PERMISSIONS[moduleId]?.[action];
  if (!permission) throw new AccessDenied("Thao tác chưa được cấp quyền.");
  if (moduleId === "patrol-field" && PATROL_FIELD_SCAN[permission]) {
    if (!canScanPatrol(user, projectId, permission as "field.read" | "field.submit")) throw new AccessDenied();
  } else requirePermission(user, projectId, permission);
  const approving = /^(approved|rejected)$/i.test(String(payload.status || ""));
  if (["budget.save", "spend.save", "proposal.save"].includes(action) && approving) {
    requirePermission(user, projectId, action === "spend.save" ? "spend.approve" : "budget.approve");
  }
  const financeCode: Record<string, string> = {
    "debt.save": "F2", "debt.remove": "F7", "budget.save": "F3", "proposal.save": "F3", "spend.save": "F3", "spend.remove": "F7",
  };
  let code = financeCode[action];
  if (action === "proposal.status") code = approving ? "F4" : "F3";
  if ((action === "budget.save" || action === "proposal.save") && approving) code = "F4";
  if (action === "spend.save" && approving) code = "F4";
  if (code) {
    if (!hasCode(user, projectId, code)) throw new AccessDenied(`Bạn không có mã ${code}.`);
    if (code === "F4" && action !== "spend.save" && !canApprovePlan(user, projectId)) {
      throw new AccessDenied("Mã F4 của quản lý dự án chỉ duyệt chi tiêu, không duyệt kế hoạch.");
    }
  }
}
export function requireTaskRecord(user: HubUser, projectId: string, row: { createdBy?: string; created_by?: unknown; assignee?: unknown }): void {
  requireProject(user, projectId);
  if (hasPermission(user, projectId, "task.manage")) return;
  const assignees = String(row.assignee || "").split(",").map(name => name.trim());
  if ((row.createdBy ?? row.created_by) !== user.id && !assignees.includes(user.name)) throw new AccessDenied("Bạn không được giao hoặc tạo công việc này.");
}
export function codesFor(user: HubUser, projectId: string): string[] {
  if (!canAccessProject(user, projectId)) return [];
  if (hasFullBusinessAccess(user)) return [...FINANCE_CODES.map((item) => item.code), ...TASK_MANAGER_CODES];
  const grants = user.grants.filter((grant) => grant.projectId === projectId);
  if (grants.some((grant) => Array.isArray(grant.codes))) {
    return [...new Set(grants.flatMap((grant) => grant.codes || []).map((code) => code.toUpperCase()).filter(knownCode))];
  }
  const has = (permission: string) => hasPermission(user, projectId, permission);
  return [...financeCodesFromPermissions(has), ...taskCodesFromPermissions(has)];
}
export function hasCode(user: HubUser, projectId: string, code: string): boolean {
  return codesFor(user, projectId).includes(code.toUpperCase());
}
export function canApprovePlan(user: HubUser, projectId: string): boolean {
  if (!hasCode(user, projectId, "F4")) return false;
  if (hasFullBusinessAccess(user) || user.audiences.includes("finance")) return true;
  return user.grants.some((grant) => grant.projectId === projectId && grant.role === "finance-approver");
}
export function projectsFor(user: HubUser) { return PROJECTS.filter(project => canAccessProject(user, project.id)); }
export function selectProject(user: HubUser, requested?: string) {
  const allowed = projectsFor(user);
  return allowed.find(project => project.id === requested) ?? allowed[0] ?? null;
}
