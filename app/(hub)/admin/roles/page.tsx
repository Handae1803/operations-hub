import { getSession, isAdmin } from "@/lib/auth";
import { configuredCredentials, publicUser } from "@/lib/credentials";
import { managedCredentials } from "@/lib/managed-accounts";
import { roleAssignments, withRoleAssignments } from "@/lib/role-assignments";
import { roleLevelOf } from "@/lib/role-levels";
import { RoleManager } from "@/components/RoleManager";
import { supabaseAdmin } from "@/lib/db";
import { redirect } from "next/navigation";
import "@/app/roles.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vai trò · Demo Property" };
export default async function RolesPage() {
  const actor = await getSession();
  if (!actor) redirect("/login");
  if (!isAdmin(actor)) redirect("/");
  const [configured, managed] = await Promise.all([withRoleAssignments(configuredCredentials()), managedCredentials()]);
  const all = [...configured, ...managed];
  const seen = new Set<string>();
  const accounts = all.filter(user => { if (seen.has(user.id) || seen.has(user.account)) return false; seen.add(user.id); seen.add(user.account); return true; });
  const assigned = new Map((await roleAssignments(accounts.map(user => user.id))).map(row => [row.user_id, row]));
  const db = supabaseAdmin();
  if (!db) throw new Error("Chưa nối cơ sở dữ liệu vai trò.");
  const { data, error } = await db.from("hub_role_audit").select("id,user_id,previous_role,role_level,actor_id,at").order("at", { ascending: false }).limit(50);
  if (error) throw new Error("Không tải được lịch sử vai trò.");
  const names = new Map(accounts.map(user => [user.id, user.name]));
  return <main className="page role-page"><header><p className="overview-eyebrow">Hệ thống</p><h1>Vai trò</h1><p className="lede">Xác định cấp vai trò trong công ty. Quyền nghiệp vụ và phạm vi dự án được quản lý riêng.</p></header><RoleManager actorId={actor.id} accounts={accounts.map(user => ({ ...publicUser(user), active: user.active, level: roleLevelOf(user), assigned: !!assigned.get(user.id), version: assigned.get(user.id)?.version ?? null }))} audit={(data || []).map(row => ({ id: String(row.id), name: names.get(row.user_id) || row.user_id, previous: row.previous_role || "Theo cấu hình cũ", level: row.role_level, actor: names.get(row.actor_id) || row.actor_id, at: row.at }))} /></main>;
}
