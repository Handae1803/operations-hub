import { redirect } from "next/navigation";
import { getSession, isAdmin } from "@/lib/auth";
import { knownUsers, managedCredentials } from "@/lib/managed-accounts";
import { PermissionMatrix } from "@/components/PermissionMatrix";
import { PermissionEditor } from "@/components/PermissionEditor";
import { roleLevelOf } from "@/lib/role-levels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Phân quyền · Demo Property" };
export default async function PermissionsPage({ searchParams }: { searchParams: Promise<{ user?: string; project?: string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/");
  const [users, managed] = await Promise.all([knownUsers(), managedCredentials()]);
  const query = await searchParams;
  return <main className="page"><h1>Phân quyền</h1><p className="lede">Xem quyền hiệu lực và chỉnh nhóm quyền, dự án, quyền ngoại lệ cho tài khoản tạo trên web. Cấp ADMIN/R3/R2/R1 được quản lý riêng tại mục Vai trò.</p><PermissionEditor accounts={managed.map(row => ({ id: row.id, account: row.account, name: row.name, active: row.active, grants: row.grants, updatedAt: row.updatedAt, roleLevel: roleLevelOf(row) ?? undefined }))} /><PermissionMatrix key={`${query.user || ""}:${query.project || ""}`} users={users} initialUserId={query.user} initialProjectId={query.project} /></main>;
}
