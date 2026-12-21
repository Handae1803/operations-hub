"use client";

import Link from "next/link";
import { isSystemAdmin, roleLevelOf } from "@/lib/role-levels";
import { PageHelp } from "@/components/PageHelp";
import { TourPrompt } from "@/components/TourPrompt";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QueryProvider } from "@/components/query";
import { Icon, moduleIcon, type IconName } from "@/components/icons";
import { LogoutButton } from "@/components/LogoutButton";
import { LanguageSwitch } from "@/components/Language";
import { initials, roleLabel } from "@/lib/labels";
import type { HubModule, HubUser } from "@/lib/types";
import { useAllowedProjects } from "@/components/ProjectAccess";
import { ProjectAccess } from "@/components/ProjectAccess";
import { projectsFor } from "@/lib/permissions";
import { AppearanceProvider, AppearanceSelect, TextSizeSelect } from "@/components/Appearance";
import { attentionBell } from "@/lib/task-reminder-rules";
import { GROUPS } from "@/lib/catalog";
import { OVERVIEW_LINKS, SYSTEM_LINKS, crumbsFor } from "@/lib/navigation";
import { TopNav } from "@/components/TopNav";
import { matchesModuleSearch, moduleSearchAliases } from "@/lib/module-search";

type Props = { user: HubUser; projectId: string; navCollapsed: boolean; overdue: number; soon: number; onoff?: number; modules: HubModule[]; children: React.ReactNode };
type NavItem = { href: string; label: string; icon: IconName; experimental?: boolean };
const normalizeNav = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLocaleLowerCase("vi");
export function AppShell(props: Props) {
  return <AppearanceProvider><ProjectAccess projects={projectsFor(props.user)}><QueryProvider><Shell {...props}/></QueryProvider></ProjectAccess></AppearanceProvider>;
}

function phoneModule(user: HubUser, modules: HubModule[]) {
  const pick = (id: string) => modules.find((item) => item.id === id);
  const audiences = user.audiences;
  const admin = isSystemAdmin(user);
  if (!admin && audiences.includes("resident") && !audiences.includes("staff") && !audiences.includes("finance")) return pick("cs-resident");
  if (!admin && audiences.includes("guard") && !audiences.includes("staff") && !audiences.includes("finance")) return pick("patrol-field");
  if (!admin && audiences.includes("finance") && !audiences.includes("staff")) return pick("finance");
  return pick("tasks") ?? pick("finance") ?? pick("patrol-field") ?? modules[0];
}

function phoneLabel(module: HubModule) {
  if (module.id === "finance") return "Ngân sách";
  if (module.id === "patrol-field") return "Quét";
  if (module.id === "cs-resident") return "Cư dân";
  if (module.id === "tasks") return "Công việc";
  return module.name;
}

function Shell({ user, projectId, navCollapsed, overdue, soon, onoff = 0, modules, children }: Props) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(navCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navQuery, setNavQuery] = useState("");
  const [phoneShortcutId, setPhoneShortcutId] = useState("");
  const side = useRef<HTMLElement>(null);
  const sideNav = useRef<HTMLElement>(null);
  const navSearch = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const admin = isSystemAdmin(user);
  const crumbs = crumbsFor(pathname, modules);
  const bell = attentionBell(overdue, soon, onoff);
  const moduleLinks = (group: HubModule["group"]) => modules
    .filter((item) => item.group === group)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((item) => ({ href: `/m/${item.id}`, label: item.name, icon: moduleIcon(item.id), experimental: item.experimental }));
  const navGroups: { title: string; items: NavItem[] }[] = [
    { title: "Tổng quan", items: OVERVIEW_LINKS },
    ...GROUPS.map((group) => ({ title: group.title, items: moduleLinks(group.id) })),
    ...(roleLevelOf(user) === "R3" ? [] : [{ title: admin ? "Hệ thống & quản trị" : "Lịch sử", items: SYSTEM_LINKS.filter((item) => admin || !item.adminOnly) }]),
  ];
  const normalizedNavQuery = normalizeNav(navQuery.trim());
  const visibleNavGroups = navGroups.map(group => ({
    ...group,
    items: normalizedNavQuery
      ? group.items.filter(item => matchesModuleSearch(navQuery, [group.title, item.label, moduleSearchAliases(item.href.startsWith("/m/") ? item.href.slice(3) : "")]))
      : group.items,
  })).filter(group => group.items.length);
  const navResultCount = visibleNavGroups.reduce((total, group) => total + group.items.length, 0);
  const selectedPhoneModule = modules.find(item => item.id === phoneShortcutId);
  const mainModule = selectedPhoneModule ?? phoneModule(user, modules);
  const tabs = [
    {href:"/",label:"Trang chính",icon:"home" as IconName},
    {href:"/modules",label:"Phân hệ",icon:"grid" as IconName},
    ...(mainModule ? [{href:`/m/${mainModule.id}`,label:phoneLabel(mainModule),icon:moduleIcon(mainModule.id)}] : []),
    {href:"/notifications",label:"Thông báo",icon:"bell" as IconName},
    {href:"/me",label:"Tài khoản",icon:"users" as IconName},
  ];
  useEffect(() => { setCollapsed(navCollapsed); }, [navCollapsed]);
  useEffect(() => {
    const key = `ap-phone-shortcut-${user.id}`;
    try { setPhoneShortcutId(localStorage.getItem(key) || ""); } catch { setPhoneShortcutId(""); }
  }, [user.id]);
  useEffect(() => { setMobileOpen(false); setNavQuery(""); }, [pathname]);
  useEffect(() => {
    if (navQuery) return;
    const frame = requestAnimationFrame(() => sideNav.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [pathname, mobileOpen, navQuery]);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey || target?.closest("input,textarea,select,[contenteditable='true']")) return;
      event.preventDefault();
      const top = document.getElementById("topnav-search");
      if (top && top.getClientRects().length) { top.focus(); return; }
      if (matchMedia("(max-width: 900px)").matches) setMobileOpen(true);
      else setCollapsed(false);
      requestAnimationFrame(() => navSearch.current?.focus());
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    const media = matchMedia("(min-width: 901px)");
    const close = () => { if (media.matches) setMobileOpen(false); };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  useEffect(() => {
    if (!mobileOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const first = side.current?.querySelector<HTMLElement>("a,button"); first?.focus();
    function keyboard(event: KeyboardEvent) {
      if (event.key === "Escape") { setMobileOpen(false); menu.current?.focus(); }
      if (event.key === "Tab") {
        const nodes = Array.from(side.current?.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])") ?? []).filter(node => node.getClientRects().length);
        const start = nodes[0]; const end = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === start) { event.preventDefault(); end?.focus(); }
        else if (!event.shiftKey && document.activeElement === end) { event.preventDefault(); start?.focus(); }
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => { document.body.style.overflow = original; window.removeEventListener("keydown", keyboard); };
  }, [mobileOpen]);
  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      void fetch("/api/prefs", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ kind: "nav", collapsed: next }) });
      return next;
    });
  }
  function choosePhoneShortcut(id: string) {
    setPhoneShortcutId(id);
    try {
      const key = `ap-phone-shortcut-${user.id}`;
      if (id) localStorage.setItem(key, id);
      else localStorage.removeItem(key);
    } catch {}
  }
  function skip(event: React.MouseEvent<HTMLAnchorElement>) {
    const target = document.getElementById("noi-dung");
    if (!target) return;
    event.preventDefault();
    const frame = target.querySelector("iframe");
    if (frame) { frame.focus(); return; }
    target.focus();
  }
  return <div className={`app${collapsed ? " nav-collapsed" : ""}${mobileOpen ? " nav-open" : ""}${pathname.startsWith("/m/tasks") ? " has-own-nav" : ""}`}>
    <a className="skip" href="#noi-dung" onClick={skip}>Tới nội dung</a>
    {mobileOpen ? <button className="nav-scrim" aria-label="Đóng điều hướng" onClick={() => {setMobileOpen(false);menu.current?.focus();}}/> : null}
    <aside className="side" id="workspace-navigation" ref={side} role={mobileOpen ? "dialog" : undefined} aria-modal={mobileOpen ? true : undefined} aria-label="Không gian Demo Property">
      <div className="side-brand-row"><Link prefetch={false} className="side-brand" href="/" aria-label="Demo Property — Trang chính"><img className="company-logo logo-on-light" src="/brand/logo.svg" width="100" height="73" alt="Demo Property Management" /><img className="company-logo logo-on-dark" loading="lazy" src="/brand/logo-dark.svg" width="100" height="73" alt="" aria-hidden="true" /></Link><button className="side-close icon-button" aria-label="Đóng điều hướng" onClick={() => {setMobileOpen(false);menu.current?.focus();}}><Icon name="close" size={18}/></button></div>
      <button className="nav-collapse icon-button" onClick={toggleCollapsed} aria-label={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"} aria-expanded={!collapsed} title={collapsed ? "Mở rộng menu" : "Thu gọn menu"}><Icon name={collapsed ? "expand" : "collapse"} size={16}/><span className="nav-label">Thu gọn menu</span></button>
      <div className="nav-search"><Icon name="search" size={17}/><input ref={navSearch} type="search" autoComplete="off" aria-label="Tìm trong điều hướng" aria-describedby="nav-search-hint" aria-keyshortcuts="/" placeholder="Tìm phân hệ…" value={navQuery} onChange={event => setNavQuery(event.target.value)} onKeyDown={event => { if (event.key === "Escape") { setNavQuery(""); event.currentTarget.blur(); } else if (event.key === "Enter" && normalizedNavQuery && navResultCount > 0) { sideNav.current?.querySelector<HTMLAnchorElement>("a[href]")?.click(); } }}/>{navQuery ? <button type="button" className="icon-button" aria-label="Xóa tìm kiếm điều hướng" onClick={() => { setNavQuery(""); navSearch.current?.focus(); }}><Icon name="close" size={15}/></button> : null}</div>
      <span className="sr-only" id="nav-search-hint">Nhấn phím gạch chéo để tìm, Enter để mở kết quả đầu tiên, Escape để xóa.</span>
      <span className="sr-only" role="status" aria-live="polite">{normalizedNavQuery ? `${navResultCount} mục phù hợp` : ""}</span>
      <div className="phone-shortcut-picker"><label htmlFor="phone-shortcut">Lối tắt dưới màn hình</label><select id="phone-shortcut" value={selectedPhoneModule ? phoneShortcutId : ""} onChange={event => choosePhoneShortcut(event.target.value)}><option value="">Theo vai trò của tôi</option>{modules.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <nav className="side-nav" ref={sideNav} aria-label="Điều hướng chính">{visibleNavGroups.map(group=><section className="nav-section" key={group.title}><h2>{group.title}</h2>{group.items.map(item=><Link prefetch={false} key={item.href} href={item.href} className={`${pathname === item.href ? "on" : ""}${item.experimental ? " is-experimental" : ""}`} aria-label={item.experimental ? `${item.label}, thử nghiệm` : item.label} aria-current={pathname === item.href ? "page" : undefined} title={collapsed ? item.label : undefined} onClick={() => { setMobileOpen(false); setNavQuery(""); }}><Icon name={item.icon} size={19}/><span className="nav-copy"><span className="nav-label">{item.label}</span>{item.experimental ? <span className="nav-experimental">Thử nghiệm</span> : null}</span></Link>)}</section>)}{normalizedNavQuery && !visibleNavGroups.length ? <div className="nav-no-results"><p>Không tìm thấy mục phù hợp.</p><button type="button" onClick={() => setNavQuery("")}>Xóa tìm kiếm</button></div> : null}</nav>
      <div className="side-user"><Link prefetch={false} href="/me" className="who" title={user.name}><span className="av">{initials(user.name)}</span><span className="user-copy"><b>{user.name}</b><small>{roleLabel(user)}</small></span></Link><div className="side-user-prefs"><LanguageSwitch className="side-lang"/><AppearanceSelect/></div><TextSizeSelect inMenu/><LogoutButton className="quiet-btn"/></div>
    </aside>
    <div className="stage"><TopNav user={user} projectId={projectId} modules={modules} pathname={pathname} bell={bell} /><header className={`chrome${pathname === "/" ? " is-home" : ""}${pathname.startsWith("/m/cs-resident") ? " is-resident" : ""}${pathname.startsWith("/m/") ? " is-module" : ""}`}><button ref={menu} className="mobile-menu icon-button" aria-label="Mở điều hướng" aria-expanded={mobileOpen} aria-controls="workspace-navigation" onClick={() => setMobileOpen(true)}><Icon name="menu" size={20}/></button><Link prefetch={false} href="/" className="chrome-brand" aria-label="Demo Property — Trang chính"><img className="logo-on-light" src="/brand/logo.svg" width="44" height="32" alt="Demo Property" /><img className="logo-on-dark" loading="lazy" src="/brand/logo-dark.svg" width="44" height="32" alt="" aria-hidden="true" /></Link><nav className="breadcrumbs" aria-label="Đường dẫn">{crumbs.map((crumb, index) => index < crumbs.length - 1 ? <span className="crumb" key={`${index}:${crumb.label}`}>{crumb.href ? <Link prefetch={false} className={index === 0 ? "crumb-root" : "crumb-link"} href={crumb.href}>{crumb.label}</Link> : <span>{crumb.label}</span>}<Icon name="chevron" size={14}/></span> : <span key={`${index}:${crumb.label}`} aria-current="page">{crumb.label}</span>)}</nav><div className="chrome-tools"><LanguageSwitch className="chrome-lang"/><PageHelp/><TextSizeSelect/><AppearanceSelect/><Link prefetch={false} className="icon-button notification-link" href="/notifications" aria-label={bell.label ? `Thông báo, ${bell.label}` : "Thông báo"} title={bell.label || "Thông báo"}><Icon name="bell" size={19}/>{bell.overdue > 0 ? <span className="attention-count">{bell.overdue > 99 ? "99+" : bell.overdue}</span> : null}{bell.soon > 0 ? <span className="attention-soon">{bell.soon > 99 ? "99+" : bell.soon}</span> : null}</Link></div></header><div id="noi-dung" tabIndex={-1}>{children}</div><footer className="workspace-footer"><span>DEMO PROPERTY</span><span>Quản lý dự án</span></footer></div>
    <TourPrompt userId={user.id} />
    <nav className="tabbar" aria-label="Điều hướng điện thoại">{tabs.slice(0,2).map(item=><Link prefetch={false} key={item.href} href={item.href} className={pathname===item.href?"on":""} aria-current={pathname===item.href?"page":undefined}><Icon name={item.icon} size={20}/><span>{item.label}</span></Link>)}{tabs.slice(2).map(item=><Link prefetch={false} key={item.href} href={item.href} className={pathname===item.href?"on":""} aria-current={pathname===item.href?"page":undefined}><Icon name={item.icon} size={20}/><span>{item.label}</span>{item.href === "/notifications" && bell.overdue > 0 ? <span className="tabbar-count">{bell.overdue > 99 ? "99+" : bell.overdue}</span> : null}</Link>)}</nav>
  </div>;
}
