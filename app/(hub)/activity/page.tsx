import { roleLevelOf } from "@/lib/role-levels";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { projectsFor } from "@/lib/permissions";
import { getModule } from "@/lib/store";
import { listEvents } from "@/lib/work";
import { EmptyState } from "@/components/EmptyState";
import { ActivityProjectFilter } from "@/components/ActivityProjectFilter";
import { eventDetail, eventWhen } from "@/lib/event-labels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lịch sử hoạt động · Demo Property" };

/** Mặc định xem gộp mọi dự án được cấp; chọn một dự án để lọc (?project=<id>). */
export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  if (roleLevelOf(user) === "R3") redirect("/");
  const projects = projectsFor(user);
  if (!projects.length) return <main className="page"><h1>Chưa được cấp dự án</h1><p>Tài khoản của bạn chưa có dự án hoạt động. Liên hệ quản trị để được cấp quyền.</p></main>;
  const requested = (await searchParams).project;
  const picked = projects.find((project) => project.id === requested) ?? null;
  const scope = picked ? [picked] : projects;
  const events = await listEvents(user, scope.map((project) => project.id));
  const nameOf = new Map(projects.map((project) => [project.id, project.name]));
  const showProject = scope.length > 1;
  return (
    <main className="page">
      <div className="page-title-row"><h1>Lịch sử hoạt động</h1><ActivityProjectFilter value={picked?.id ?? "all"} projects={projects.map(({ id, name }) => ({ id, name }))} /></div>
      <p className="lede">{picked ? `Việc vừa ghi trong Hub tại ${picked.name}.` : `Việc vừa ghi trong Hub tại tất cả ${projects.length} dự án bạn được cấp.`}</p>
      <div className="list">
        {events.length === 0 ? <EmptyState title="Chưa có hoạt động" hint={picked ? "Hoạt động của tòa này hiện ở đây." : "Hoạt động của các dự án hiện ở đây."} /> : null}
        {events.map((event) => (
          <Link key={event.id} className="it static" href={`/m/${event.moduleId}`}>
            <span className="t">
              <b>{event.title}</b>
              <small>
                {eventWhen(event.at)}{showProject ? ` · ${nameOf.get(event.projectId) || event.projectId}` : ""} · {getModule(event.moduleId)?.name || "Phân hệ"} · {eventDetail(event.detail)} · {event.name}
              </small>
            </span>
          </Link>
        ))}
      </div>
    </main>
  );
}
