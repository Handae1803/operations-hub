import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { selectProject, projectsFor, canOpenModule, hasPermission } from "@/lib/permissions";
import { safeReturn } from "@/lib/return-path";
import { cookies, headers } from "next/headers";
import { AppShell } from "@/components/AppShell";
import { listModules } from "@/lib/store";
import { taskBell } from "@/lib/task-reminders";
import { readNavCollapsed } from "@/lib/prefs";
import { readReminders } from "@/lib/onoff-ops";
import { InboxLauncher } from "@/components/InboxLauncher";

export const dynamic = "force-dynamic";

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  const user = await getSession();
  if (!user) {
    const next = safeReturn((await headers()).get("x-hub-path"));
    redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  }
  const jar = await cookies();
  const project = selectProject(user, jar.get("ap_project")?.value);
  if (!project) return <main className="page"><h1>Chưa được cấp dự án</h1><p>Tài khoản của bạn chưa có dự án hoạt động. Liên hệ quản trị để được cấp quyền.</p></main>;
  const [bell, navCollapsed, onoff] = await Promise.all([
    taskBell(user, project.id),
    readNavCollapsed(user.id),
    readReminders(user, project.id),
  ]);
  const overdue = bell.visible ? bell.overdue : 0;
  const soon = bell.visible ? bell.soon : 0;
  return (
    <AppShell user={user} projectId={project.id} navCollapsed={navCollapsed} overdue={overdue} soon={soon} onoff={onoff.filter(item => item.urgent).length} modules={listModules().filter(item => item.status !== "hidden" && item.status !== "soon" && projectsFor(user).some(allowed => canOpenModule(user, item.id, allowed.id)))}>
      {children}
      {canOpenModule(user, "tasks", project.id) ? <InboxLauncher projectId={project.id} canAssign={hasPermission(user, project.id, "task.create")} /> : null}
    </AppShell>
  );
}
