import { redirect } from "next/navigation";
import { getSession, isAdmin } from "@/lib/auth";
import { configuredCredentials, demoUsers } from "@/lib/credentials";
import { managedCredentials, MANAGED_ROLES } from "@/lib/managed-accounts";
import { PROJECTS } from "@/lib/projects";
import { ROLES } from "@/lib/permissions";
import { AccountManager } from "@/components/AccountManager";
import { supabaseAdmin } from "@/lib/db";
import { withRoleAssignments } from "@/lib/role-assignments";
import { roleLevelOf, hasFullBusinessAccess } from "@/lib/role-levels";
import { roleLabel } from "@/lib/labels";
import type { HubUser } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tài khoản · Demo Property" };

export default async function AccountsPage() {
  const actor = await getSession();
  if (!actor) redirect("/login");
  if (!isAdmin(actor)) redirect("/");
  const configured = await withRoleAssignments(configuredCredentials());
  const managed = await managedCredentials();
  const demos = demoUsers();
  const db = supabaseAdmin();
  const auditResult = db ? await db.from("hub_account_audit").select("id,account,at,actor_id,changed_fields,before_state,after_state").order("at", { ascending: false }).limit(50) : { data: [], error: null };
  if (auditResult.error) throw new Error("Không tải được lịch sử thay đổi tài khoản.");
  const taken = new Set([...configured, ...managed].flatMap(row => [row.id, row.account]));
  const describe = (row: HubUser & { active?: boolean }, source: "web" | "config" | "demo") => ({
    active: row.active !== false,
    source,
    role: roleLevelOf(row) ? roleLabel(row) : ROLES[row.grants[0]?.role]?.name || "Chưa cấp nhóm quyền",
    projectName: hasFullBusinessAccess(row) || PROJECTS.every(project => row.grants.some(grant => grant.projectId === project.id)) ? "Tất cả dự án" : PROJECTS.find(project => project.id === row.grants[0]?.projectId)?.name || "Chưa cấp dự án",
  });
  const rows = [
    ...configured.map(row => ({ id: row.id, account: row.account, name: row.name, ...describe(row, "config") })),
    ...managed.map(row => ({ id: row.id, account: row.account, name: row.name, ...describe(row, "web") })),
    ...demos.filter(row => !taken.has(row.id) && !taken.has(row.account)).map(row => ({ id: row.id, account: row.account, name: row.name, ...describe(row, "demo") })),
  ];
  const names = new Map([...configured, ...managed, ...demos].map(row => [row.id, row.name]));
  const audit = (auditResult.data || []).map(row => ({ id: String(row.id), account: String(row.account), at: String(row.at), actor: names.get(String(row.actor_id)) || String(row.actor_id), fields: Array.isArray(row.changed_fields) ? row.changed_fields.map(String) : [], before: row.before_state as { grants?: { projectId: string; role: string }[] } | null, after: row.after_state as { grants?: { projectId: string; role: string }[] } | null }));
  return <main className="page"><h1>Tài khoản</h1><p className="lede">Tạo tài khoản, khóa quyền đăng nhập và đặt lại mật khẩu.</p><AccountManager rows={rows} projects={PROJECTS.map(row => ({ id: row.id, name: row.name }))} roles={MANAGED_ROLES.map(id => ({ id, name: ROLES[id].name }))} audit={audit} actorId={actor.id} /></main>;
}
