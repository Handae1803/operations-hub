import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FinanceHost } from "@/components/FinanceHost";
import { ModuleDesk } from "@/components/ModuleDesk";
import { TasksHost } from "@/components/TasksHost";
import { TaskBoard } from "@/components/TaskBoard";
import "@/app/tasks.css";
import { OnOffHost } from "@/components/OnOffHost";
import { TotrinhHost } from "@/components/TotrinhHost";
import { canCreateTotrinh } from "@/lib/totrinh";
import "@/app/totrinh.css";
import { readOnOff } from "@/lib/onoff";
import { readOps } from "@/lib/onoff-ops";
import "@/app/onoff.css";
import { ModuleHeader } from "@/components/ModuleHeader";
import { EmptyState } from "@/components/EmptyState";
import { getSession, isAdmin } from "@/lib/auth";
import { selectProject, canApprovePlan, canOpenModule, codesFor, hasPermission, isPatrolScanOnly } from "@/lib/permissions";
import { getModule } from "@/lib/store";
import { readDesk } from "@/lib/work";
import { readDebtFilters } from "@/lib/prefs";
import { residentUnits } from "@/lib/resident-units";
import { readPatrolSnapshots } from "@/lib/patrol-close";
import { readPatrolAlerts } from "@/lib/patrol-alerts";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ moduleId: string }> }) {
  const moduleItem = getModule((await params).moduleId);
  return { title: moduleItem ? `${moduleItem.name} · Demo Property` : "Không tìm thấy trang · Demo Property" };
}

export default async function ModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ moduleId: string }>;
  searchParams: Promise<{ fee?: string; task?: string; person?: string; tab?: string; date?: string; from?: string; board?: string; status?: string; priority?: string; attention?: string; category?: string; q?: string; id?: string; month?: string }>;
}) {
  const user = await getSession();
  if (!user) redirect("/login");
  const { moduleId } = await params;
  const query = await searchParams;
  const moduleItem = getModule(moduleId);
  if (!moduleItem) notFound();
  if (moduleItem.status === "hidden" && !isAdmin(user)) notFound();
  const jar = await cookies();
  const project = selectProject(user, jar.get("ap_project")?.value);
  if (!project) return <main className="page"><h1>Chưa được cấp dự án</h1><p>Tài khoản của bạn chưa có dự án hoạt động. Liên hệ quản trị để được cấp quyền.</p></main>;
  if (!canOpenModule(user, moduleId, project.id)) return <main className="page"><h1>{moduleItem.name}</h1><EmptyState title="Bạn chưa có quyền với phân hệ này" hint={`Tài khoản chưa được cấp ${moduleItem.name} tại ${project.name}. Đổi dự án ở thanh trên nếu bạn làm việc ở tòa khác, hoặc liên hệ quản trị viên để được cấp quyền.`} action={{ href: "/", label: "Về Trang chính" }} /></main>;
  if (moduleId === "finance") {
    const admin = isAdmin(user);
    const codes = (admin ? ["F1", "F2", "F3", "F4", "F5", "F6", "F7"] : codesFor(user, project.id).filter((code) => code.startsWith("F"))).join(",");
    const debtFilters = await readDebtFilters(user.id, project.id);
    return (
      <main className="finance-page">
        <ModuleHeader moduleItem={moduleItem} projectName={project.name} projectId={project.id} />
        <FinanceHost projectId={project.id} hubRole={admin ? "admin" : "finance"} who={user.name} actorId={user.id} codes={codes} approvePlans={admin || canApprovePlan(user, project.id)} initialTab={query.tab || ""} initialFee={query.fee || ""} savedDebtMonth={debtFilters.month} savedDebtFee={debtFilters.fee} />
      </main>
    );
  }
  if (moduleId === "tasks") {
    return (
      <main className="finance-page">
        <ModuleHeader moduleItem={moduleItem} projectName={project.name} projectId={project.id} />
        <TaskBoard key={`${project.id}:${query.task || ""}:${query.person || ""}:${query.board || ""}`} projectId={project.id} initialTask={query.task || ""} initialPerson={query.person || ""} initialBoard={typeof query.board === "string" ? query.board : ""}
          legacy={<TasksHost projectId={project.id} actorId={user.id} showReport={codesFor(user, project.id).includes("E1")} />} />
      </main>
    );
  }
  if (moduleId === "totrinh") {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
    return <main className="tt-page"><ModuleHeader moduleItem={moduleItem} projectName={project.name} projectId={project.id} /><TotrinhHost key={project.id} projectId={project.id} projectName={project.name} userName={user.name} canWrite={canCreateTotrinh(user, project.id)} today={today} initialId={typeof query.id === "string" ? query.id : ""} /></main>;
  }
  if(moduleId==="onoff") {
    try {const [state,ops]=await Promise.all([readOnOff(user,project.id),readOps(user,project.id)]);return <main className="onoff-page"><ModuleHeader moduleItem={moduleItem} projectName={project.name} projectId={project.id}/><OnOffHost key={project.id} projectId={project.id} projectName={project.name} initialState={state} initialOps={ops}/></main>;}
    catch{return <main className="page"><ModuleHeader moduleItem={moduleItem} projectName={project.name} projectId={project.id}/><p role="alert">Chưa tải được danh mục Lịch ON/OFF. Vui lòng tải lại trang; nếu vẫn lỗi, liên hệ quản trị viên.</p><a className="secondary" href="/m/onoff">Tải lại</a></main>;}
  }
  // Chạy nhịp kiểm tra tuần tra trước khi đọc, để ca vừa tự chốt và cảnh báo mới hiện ngay.
  const patrolAlerts = moduleId === "patrol-admin" ? await readPatrolAlerts(user, project.id, { tick: true }) : [];
  const data = await readDesk(moduleItem.id, project.id, user, query.fee, query.date);
  return (
    <main className="page app-page">
      <ModuleDesk
        key={project.id}
        moduleItem={moduleItem}
        projectId={project.id}
        projectName={project.name}
        userId={user.id}
        userName={user.name}
        data={data}
        residentUnits={moduleId === "cs-resident" ? await residentUnits(user, project.id) : []}
        canManageTickets={moduleId === "cs-admin" && hasPermission(user, project.id, "ticket.manage")}
        canManualScan={moduleId === "patrol-field" && hasPermission(user, project.id, "field.manual")}
        scanOnly={moduleId === "patrol-field" && isPatrolScanOnly(user, project.id)}
        canClosePatrol={moduleId === "patrol-admin" && hasPermission(user, project.id, "patrol.manage")}
        patrolSnapshots={moduleId === "patrol-admin" ? await readPatrolSnapshots(user, project.id, data.scanDate) : []}
        patrolAlerts={patrolAlerts}
        fromQrLink={moduleId === "patrol-field" && query.from === "qr"}
        initialTab={typeof query.tab === "string" ? query.tab : ""}
        initialMonth={typeof query.month === "string" ? query.month : ""}
        initialFilters={{ status: typeof query.status === "string" ? query.status : "", priority: typeof query.priority === "string" ? query.priority : "", attention: typeof query.attention === "string" ? query.attention : "", category: typeof query.category === "string" ? query.category : "", q: typeof query.q === "string" ? query.q.slice(0, 160) : "" }}
      />
    </main>
  );
}
