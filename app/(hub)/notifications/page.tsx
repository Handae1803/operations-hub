import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { selectProject, canOpenModule } from "@/lib/permissions";
import { getModule } from "@/lib/store";
import { listEvents } from "@/lib/work";
import { overdueByAssignee, reminderSections, reminderWhen, taskAttention } from "@/lib/task-reminders";
import { cookies } from "next/headers";
import { EmptyState } from "@/components/EmptyState";
import { PageProject } from "@/components/PageProject";
import { eventDetail, eventWhen } from "@/lib/event-labels";
import { readPatrolAlerts } from "@/lib/patrol-alerts";
import { formatVnDateTime } from "@/lib/vn-date";
import { readReminders } from "@/lib/onoff-ops";

export const dynamic = "force-dynamic";
export const metadata = { title: "Thông báo · Demo Property" };


export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ person?: string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  const jar = await cookies();
  const project = selectProject(user, jar.get("ap_project")?.value);
  if (!project) return <main className="page"><h1>Chưa được cấp dự án</h1><p>Tài khoản của bạn chưa có dự án hoạt động. Liên hệ quản trị để được cấp quyền.</p></main>;
  const query = await searchParams;
  const person = typeof query.person === "string" ? query.person : "";
  const patrolOpen = canOpenModule(user, "patrol-admin", project.id);
  const [events, attention, patrolAlerts, onoffReminders] = await Promise.all([listEvents(user, project.id), taskAttention(user, project.id), patrolOpen ? readPatrolAlerts(user, project.id, { tick: true }) : Promise.resolve([]), readReminders(user, project.id)]);
  const recent = events.slice(0, 30);
  const overdue = attention.items.filter((item) => item.kind === "overdue").length;
  const soon = attention.items.filter((item) => item.kind === "soon").length;
  const people = overdueByAssignee(attention.items);
  const scoped = person ? attention.items.filter((item) => (item.assignee.trim() || "Chưa giao") === person) : attention.items;
  const sections = reminderSections(scoped);
  return (
    <main className="page">
      <div className="page-title-row"><h1>Thông báo</h1><PageProject projectId={project.id} /></div>
      <div className="notice-board">
        {attention.visible ? (
          <section aria-labelledby="task-attention">
            <h2 id="task-attention">Việc cần chú ý</h2>
            <p className="lede">Trễ hạn, hoặc đến hạn trong 2 ngày tới, tại {project.name}. Việc đã xong và việc đã hủy không tính.</p>
            {attention.total > 0 ? (
              <div className="attention-stats">
                <div><b>{attention.total}</b><span>Việc</span></div>
                <div><b>{attention.done}</b><span>Đã xong</span></div>
                <div><b>{overdue}</b><span>Trễ hạn</span></div>
                {soon > 0 ? <div><b>{soon}</b><span>Sắp đến hạn</span></div> : null}
                {attention.cancel > 0 ? <div><b>{attention.cancel}</b><span>Đã hủy</span></div> : null}
              </div>
            ) : null}
            {people.length ? (
              <div className="attention-people">
                {people.map((row) => {
                  const on = person === row.name;
                  return (
                    <Link key={row.name} href={on ? "/notifications" : `/notifications?person=${encodeURIComponent(row.name)}`} className={on ? "on" : ""} aria-pressed={on}>
                      <b>{row.count}</b> {row.name}
                    </Link>
                  );
                })}
              </div>
            ) : null}
            {sections.overdue.length === 0 && sections.soon.length === 0 ? <EmptyState title="Không có việc trễ hạn hoặc sắp đến hạn" hint="Việc cần xử lý hiện ở đây." /> : null}
            {sections.overdue.map((group) => (
              <div key={group.name} className="attention-group">
                <h3>
                  {group.name}
                  <span>{group.overdue} việc trễ · <Link href={`/m/tasks?person=${encodeURIComponent(group.name)}`}>Bảng việc</Link></span>
                </h3>
                <div className="list">
                  {group.items.map((item) => (
                    <Link key={item.id} className="it static" href={`/m/tasks?task=${encodeURIComponent(item.id)}`}>
                      <span className="t">
                        <b>{item.title}</b>
                        <small>{reminderWhen(item)}</small>
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            {sections.soon.length ? <h2>Sắp đến hạn</h2> : null}
            {sections.soon.map((group) => (
              <div key={`soon-${group.name}`} className="attention-group">
                <h3>
                  {group.name}
                  <span>{group.soon} việc sắp đến hạn</span>
                </h3>
                <div className="list">
                  {group.items.map((item) => (
                    <Link key={item.id} className="it static" href={`/m/tasks?task=${encodeURIComponent(item.id)}`}>
                      <span className="t">
                        <b>{item.title}</b>
                        <small>{reminderWhen(item)}</small>
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </section>
        ) : null}
        {patrolAlerts.length ? (
          <section aria-labelledby="patrol-alerts">
            <h2 id="patrol-alerts">Cảnh báo tuần tra · {patrolAlerts.length}</h2>
            <p className="lede">Vòng tuần tra thiếu điểm và sự cố mức cao tại {project.name}. Đánh dấu đã xem trong phân hệ Tuần tra.</p>
            <div className="list">
              {patrolAlerts.map(alert => (
                <Link key={alert.id} className="it static" href="/m/patrol-admin">
                  <span className="t"><b>{alert.title}</b><small>{alert.kind === "issue" ? "Sự cố từ hiện trường" : "Vòng thiếu điểm"} · {formatVnDateTime(alert.createdAt)}</small></span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
        {onoffReminders.length ? (
          <section aria-labelledby="onoff-reminders">
            <h2 id="onoff-reminders">Lịch ON/OFF cần xử lý · {onoffReminders.length}</h2>
            <p className="lede">Lượt kiểm tra quá hạn chưa gửi và phiếu hư hỏng cần làm ngay tại {project.name}.</p>
            <div className="list">
              {onoffReminders.map((item, index) => (
                <Link key={`${item.kind}-${index}`} className="it static" href="/m/onoff">
                  <span className="t"><b>{item.urgent ? "⚠ " : ""}{item.title}</b><small>{item.detail}</small></span>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
        <section className="notice-activity" aria-labelledby="fresh-activity">
          <h2 id="fresh-activity">Hoạt động mới</h2>
          <p className="lede">Việc mới trong các phân hệ bạn được mở tại {project.name}.</p>
          <div className="list">
            {recent.length === 0 ? <EmptyState title="Chưa có thông báo" hint="Khi có yêu cầu, việc hoặc dòng công nợ mới, chúng hiện ở đây." /> : null}
            {recent.map((event) => (
              <Link key={event.id} className="it static" href={`/m/${event.moduleId}`}>
                <span className="t">
                  <b>{event.title}</b>
                  <small>
                    {eventWhen(event.at)} · {getModule(event.moduleId)?.name || "Phân hệ"} · {eventDetail(event.detail)}
                  </small>
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
