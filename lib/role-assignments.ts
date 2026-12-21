import { supabaseAdmin } from "./db";
import { validRoleLevel, type RoleLevel } from "./role-levels";
import type { HubUser } from "./types";

export type RoleAssignment = { user_id: string; role_level: RoleLevel; version: string; updated_at: string; updated_by: string };
export async function roleAssignments(ids: string[]): Promise<RoleAssignment[]> {
  if (!ids.length) return [];
  const db = supabaseAdmin();
  if (!db) throw new Error("Chưa nối cơ sở dữ liệu vai trò.");
  const result: RoleAssignment[] = [];
  const unique = [...new Set(ids)];
  for (let index = 0; index < unique.length; index += 200) {
    const batch = unique.slice(index, index + 200);
    const { data, error } = await db.from("hub_role_assignments").select("user_id,role_level,version,updated_at,updated_by").in("user_id", batch).limit(batch.length);
    if (error) throw new Error("Không kiểm tra được vai trò. Vui lòng thử lại.");
    if ((data || []).some(row => !validRoleLevel(row.role_level))) throw new Error("Cấp vai trò không hợp lệ.");
    result.push(...(data || []) as RoleAssignment[]);
  }
  return result;
}

/** Role assignments are separate from project grants and never rewrite them. */
export async function withRoleAssignments<T extends HubUser>(users: T[]): Promise<Array<T & { roleVersion?: string }>> {
  if (!users.length) return [];
  if (!supabaseAdmin() && process.env.NODE_ENV !== "production") return users;
  return applyRoleAssignments(users, await roleAssignments(users.map(user => user.id)));
}

/** Same merge as withRoleAssignments, for callers that fetched the assignment rows in parallel. */
export function applyRoleAssignments<T extends HubUser>(users: T[], rows: RoleAssignment[]): Array<T & { roleVersion?: string }> {
  const assignments = new Map(rows.map(row => [row.user_id, row]));
  return users.map(user => {
    const row = assignments.get(user.id);
    const level = row?.role_level ?? user.roleLevel;
    if (!level) return user;
    const audiences = user.audiences.filter(audience => audience !== "*");
    return { ...user, roleLevel: level, ...(row ? { roleVersion: row.version } : {}), audiences: level === "ADMIN" ? ["*"] : audiences };
  });
}
