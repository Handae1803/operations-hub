import { supabaseAdmin } from "./db";
import { configuredCredentials, demoUsers, publicUser, type Credential } from "./credentials";
import { PROJECTS } from "./projects";
import { PERMISSIONS, ROLES } from "./permissions";
import type { Audience, HubUser } from "./types";
import { applyRoleAssignments, roleAssignments, withRoleAssignments } from "./role-assignments";

type ManagedRow = { id: string; account: string; name: string; password_hash: string; active: boolean; audiences: string[]; grants: unknown; updated_at: string };
export type ManagedCredential = Credential & { updatedAt: string };
/** Sign-in name: a short name (nguyenvana) or a work email (name@example.com). Lowercase only. */
export const ACCOUNT_PATTERN = /^[a-z0-9][a-z0-9._@+_-]{2,99}$/;

function credentialOf(row: ManagedRow): ManagedCredential {
  if (!row.id.startsWith("managed-") || !ACCOUNT_PATTERN.test(row.account) || !row.name || !Array.isArray(row.audiences) || !Array.isArray(row.grants)) throw new Error("Tài khoản trong cơ sở dữ liệu không hợp lệ.");
  return { id: row.id, account: row.account, name: row.name, passwordHash: row.password_hash, active: row.active, audiences: row.audiences as Audience[], grants: row.grants as HubUser["grants"], updatedAt: row.updated_at };
}

export async function managedCredential(key: "id" | "account", value: string): Promise<ManagedCredential | null> {
  const db = supabaseAdmin();
  if (!db) return null;
  const query = db.from("hub_managed_accounts").select("id,account,name,password_hash,active,audiences,grants,updated_at").eq(key, value).maybeSingle();
  // By id (every signed-in request) the role row can be read at the same time as the account.
  if (key === "id") {
    const [{ data, error }, roles] = await Promise.all([query, roleAssignments([value])]);
    if (error) throw new Error("Không kiểm tra được tài khoản.");
    return data ? applyRoleAssignments([credentialOf(data as ManagedRow)], roles)[0] : null;
  }
  const { data, error } = await query;
  if (error) throw new Error("Không kiểm tra được tài khoản.");
  return data ? (await withRoleAssignments([credentialOf(data as ManagedRow)]))[0] : null;
}

export async function managedCredentials(): Promise<ManagedCredential[]> {
  const db = supabaseAdmin();
  if (!db) return [];
  const { data, error } = await db.from("hub_managed_accounts").select("id,account,name,password_hash,active,audiences,grants,updated_at").order("name").limit(1001);
  if (error) throw new Error("Không tải được danh sách tài khoản.");
  if ((data || []).length > 1000) throw new Error("Danh sách tài khoản quá lớn để hiển thị đầy đủ.");
  return withRoleAssignments((data || []).map(row => credentialOf(row as ManagedRow)));
}

export async function knownUsers(): Promise<HubUser[]> {
  const configured = await withRoleAssignments(configuredCredentials());
  const managed = await managedCredentials();
  const ids = new Set(configured.map(row => row.id));
  const accounts = new Set(configured.map(row => row.account));
  const visible = [...configured, ...managed.filter(row => !ids.has(row.id) && !accounts.has(row.account))].filter(row => row.active).map(publicUser);
  const known = new Set(visible.map(row => row.id));
  return [...visible, ...await withRoleAssignments(demoUsers().filter(row => !known.has(row.id)))];
}

export const MANAGED_ROLES = ["manager", "dept-head", "guard", "patrol-scanner", "shift-lead", "resident", "finance-editor", "finance-approver", "auditor", "staff"] as const;
export function roleAudience(role: string): Audience[] {
  if (!Object.hasOwn(ROLES, role)) throw new Error("Vai trò không hợp lệ.");
  if (role === "guard" || role === "patrol-scanner" || role === "shift-lead") return ["guard"];
  if (role === "resident") return ["resident"];
  if (role.startsWith("finance-") || role === "auditor") return ["finance"];
  return ["staff"];
}
export function validManagedProject(projectId: string): boolean { return PROJECTS.some(row => row.id === projectId); }

export function changedGrants(existing: HubUser["grants"], projectId: string, role: string, allow: unknown, deny: unknown): HubUser["grants"] {
  if (!validManagedProject(projectId)) throw new Error("Dự án không hợp lệ.");
  if (role && !MANAGED_ROLES.some(item => item === role)) throw new Error("Vai trò không hợp lệ.");
  const parse = (items: unknown): string[] => {
    if (!Array.isArray(items) || items.length > PERMISSIONS.length || items.some(item => typeof item !== "string" || !PERMISSIONS.includes(item))) throw new Error("Danh sách quyền không hợp lệ.");
    return [...new Set(items)];
  };
  const allowed = parse(allow);
  const denied = parse(deny);
  if (allowed.some(item => denied.includes(item))) throw new Error("Một quyền không thể vừa cho phép vừa từ chối.");
  const other = existing.filter(grant => grant.projectId !== projectId);
  if (!role) return other;
  const prior = existing.find(grant => grant.projectId === projectId);
  return [...other, { projectId, role, allow: allowed, deny: denied, ...(prior?.role === role && prior.codes ? { codes: prior.codes } : {}) }];
}

export function audiencesForGrants(grants: HubUser["grants"]): Audience[] {
  return [...new Set(grants.flatMap(grant => roleAudience(grant.role)))];
}
