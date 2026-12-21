import { demoUsers, getSession } from "@/lib/auth";
import { PROJECTS } from "@/lib/projects";
import { returnLabel, safeReturn } from "@/lib/return-path";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PageHelp } from "@/components/PageHelp";
import { LoginForm } from "@/components/LoginForm";
import { LanguageSwitch } from "@/components/Language";
import "./wallpaper.css";

export const metadata = { title: "Đăng nhập Demo Property" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeReturn((await searchParams).next);
  if (await getSession()) redirect(next || "/");
  const projectId = (await cookies()).get("ap_project")?.value;
  const project = PROJECTS.find((item) => item.id === projectId);
  const screen = returnLabel(next);
  return (
    <div className="login-split login-wallpaper">
      <img className="login-wallpaper-image" src="/brand/wallpaper.svg" width="1672" height="941" alt="" aria-hidden="true" fetchPriority="high" decoding="async" />
      <aside className="login-hero">
        <div className="login-hero-copyblock">
          <p className="login-brand-title">Cổng quản lý dự án</p>
          <p className="login-hero-copy">Theo dõi công việc, ngân sách và vận hành theo quyền được cấp cho từng dự án.</p>
        </div>
      </aside>
      <section className="login-panel">
        <div className="brand-lockup login-brand">
          <img className="company-logo logo-on-light" src="/brand/logo.svg" width="132" height="96" alt="Demo Property Management" /><img className="company-logo logo-on-dark" loading="lazy" src="/brand/logo-dark.svg" width="132" height="96" alt="" aria-hidden="true" />
        </div>
        <div className="login-title-row"><h1>Đăng nhập Demo Property</h1><LanguageSwitch className="login-lang"/><PageHelp/></div>
        <p className="lede">Dùng tài khoản do công ty cấp.</p>
        {screen ? <p className="lede">{project ? `Dự án đang chọn: ${project.name}. ` : ""}Sau khi đăng nhập, bạn sẽ quay lại {screen}.</p> : null}
        <LoginForm next={next} demos={demoUsers().map(({ account, name }) => ({ account, name }))} />
      </section>
    </div>
  );
}
