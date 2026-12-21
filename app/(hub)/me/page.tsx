import { redirect } from "next/navigation";
import { LanguageSwitch } from "@/components/Language";
import { LogoutButton } from "@/components/LogoutButton";
import { ChangePassword } from "@/components/ChangePassword";
import { demoUsers, getSession } from "@/lib/auth";
import { GROUPS } from "@/lib/catalog";
import { initials, roleLabel } from "@/lib/labels";
import { selectProject, canOpenModule } from "@/lib/permissions";
import { listModules } from "@/lib/store";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tài khoản của tôi · Demo Property" };

export default async function MePage({ searchParams }: { searchParams: Promise<{ "doi-mat-khau"?: string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  const openPassword = (await searchParams)["doi-mat-khau"] === "1";
  const security = <section id="doi-mat-khau" className="me-security">
    <h2 className="section-label">Bảo mật</h2>
    {!demoUsers().some(demo => demo.id === user.id)
      ? <ChangePassword openFromMenu={openPassword} />
      : <div className="list"><div className="it static"><span className="t">
        <b>Đổi mật khẩu</b><small>Tài khoản dùng thử đăng nhập bằng chế độ demo.</small>
      </span></div></div>}
  </section>;
  const jar = await cookies();
  const project = selectProject(user, jar.get("ap_project")?.value);
  if (!project) return <main className="page me-page"><h1>Chưa được cấp dự án</h1><p>Tài khoản của bạn chưa có dự án hoạt động. Liên hệ quản trị để được cấp quyền.</p>{security}</main>;
  const modules = listModules()
    .filter((item) => item.status !== "hidden")
    .sort((a, b) => GROUPS.findIndex((group) => group.id === a.group) - GROUPS.findIndex((group) => group.id === b.group) || a.sortOrder - b.sortOrder);
  const openCount = modules.filter((item) => canOpenModule(user, item.id, project.id)).length;

  return (
    <main className="page me-page">
      <section className="profile">
        <span className="av lg">{initials(user.name)}</span>
        <h1>{user.name}</h1>
        <span className="role">{roleLabel(user)}</span>
      </section>
      <h2 className="section-label">Thông tin</h2>
      <div className="list">
        <div className="it static">
          <span className="t">
            <b>Tài khoản</b>
            <small>{user.account}</small>
          </span>
        </div>
        <div className="it static">
          <span className="t">
            <b>Tòa đang chọn</b>
            <small>{project.name}</small>
          </span>
        </div>
        <div className="it static">
          <span className="t">
            <b>Ngôn ngữ giao diện</b>
            <small>Tiếng Việt · English · 한국어</small>
          </span>
          <LanguageSwitch />
        </div>
      </div>
      {security}
      <h2 className="section-label">Quyền tại {project.name}</h2>
      <p className="hint-line">{openCount} / {modules.length} phân hệ được mở.</p>
      <div className="list">
        {modules.map((item) => {
          const open = canOpenModule(user, item.id, project.id);
          const group = GROUPS.find((entry) => entry.id === item.group)?.title || "Phân hệ";
          return (
            <div className="it static" key={item.id}>
              <span className="t">
                <b>{item.name}</b>
                <small>{group} · {open ? "Được mở" : "Không mở được"}</small>
              </span>
            </div>
          );
        })}
      </div>
      <LogoutButton className="out" />
    </main>
  );
}
