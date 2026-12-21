"use client";

import Link from "next/link";
import { isSystemAdmin, roleLevelOf } from "@/lib/role-levels";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, moduleIcon, type IconName } from "@/components/icons";
import { PageHelp } from "@/components/PageHelp";
import { AppearanceSelect, TextSizeSelect } from "@/components/Appearance";
import { LogoutButton } from "@/components/LogoutButton";
import { LanguageSwitch } from "@/components/Language";
import { GROUPS } from "@/lib/catalog";
import { GROUP_ICON, OVERVIEW_LINKS, SYSTEM_LINKS } from "@/lib/navigation";
import { initials, roleLabel } from "@/lib/labels";
import type { HubModule, HubUser } from "@/lib/types";
import { matchesModuleSearch, moduleSearchAliases } from "@/lib/module-search";

type Entry = { href: string; label: string; icon: IconName; note?: string; experimental?: boolean; keywords?: string };
type Menu = { id: string; title: string; icon: IconName; subtitle?: string; entries: Entry[]; footer?: { href: string; label: string } };

/** Thanh điều hướng ngang cho màn hình rộng: mỗi nhóm nghiệp vụ mở một bảng chọn phân hệ. */
export function TopNav({ user, projectId, modules, pathname, bell }: { user: HubUser; projectId: string; modules: HubModule[]; pathname: string; bell: { label: string; overdue: number; soon: number } }) {
  const admin = isSystemAdmin(user);
  const menus: Menu[] = useMemo(() => { const menus: Menu[] = [
    { id: "overview", title: "Tổng quan", icon: "home", entries: OVERVIEW_LINKS.map(link => ({ href: link.href, label: link.label, icon: link.icon })) },
    ...GROUPS.map(group => ({
      id: group.id, title: group.title, icon: GROUP_ICON[group.id], subtitle: group.subtitle,
      entries: modules.filter(item => item.group === group.id).sort((a, b) => a.sortOrder - b.sortOrder).map(item => ({ href: `/m/${item.id}`, label: item.name, icon: moduleIcon(item.id), note: item.subtitle, experimental: item.experimental, keywords: item.areas.map(area => `${area.title} ${area.body}`).join(" ") })),
      footer: { href: `/modules?group=${group.id}`, label: `Xem nhóm ${group.title} trong danh mục` },
    })).filter(menu => menu.entries.length),
    { id: "system", title: admin ? "Hệ thống" : "Lịch sử", icon: "settings", entries: SYSTEM_LINKS.filter(link => admin || !link.adminOnly).map(link => ({ href: link.href, label: link.label, icon: link.icon })) },
  ]; return menus.filter(menu => menu.id !== "system" || roleLevelOf(user) !== "R3"); }, [modules, admin, user]);
  const [open, setOpen] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const bar = useRef<HTMLElement>(null);
  const activeMenu = menus.find(menu => menu.entries.some(entry => entry.href === "/" ? pathname === "/" : pathname === entry.href || pathname.startsWith(entry.href + "/")))?.id;

  useEffect(() => { setOpen(""); setSearchOpen(false); setQuery(""); }, [pathname]);
  useEffect(() => {
    function outside(event: MouseEvent) { if (!bar.current?.contains(event.target as Node)) { setOpen(""); setSearchOpen(false); } }
    function escape(event: KeyboardEvent) { if (event.key === "Escape") { setOpen(""); setSearchOpen(false); } }
    document.addEventListener("mousedown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", escape); };
  }, []);
  const hoverOpen = (id: string) => { if (closeTimer.current) window.clearTimeout(closeTimer.current); setOpen(id); };
  const hoverClose = () => { if (closeTimer.current) window.clearTimeout(closeTimer.current); closeTimer.current = window.setTimeout(() => setOpen(""), 180); };

  const results = query.trim() ? menus.flatMap(menu => menu.entries.map(entry => ({ ...entry, group: menu.title }))).filter((entry, index, all) => all.findIndex(other => other.href === entry.href) === index && matchesModuleSearch(query, [entry.label, entry.note, entry.group, entry.keywords, moduleSearchAliases(entry.href.startsWith("/m/") ? entry.href.slice(3) : "")])).slice(0, 8) : [];

  return <header className="topnav" ref={bar}>
    <Link prefetch={false} href="/" className="topnav-brand" aria-label="Demo Property — Trang chính">
      <img className="logo-on-light" src="/brand/logo.svg" width="48" height="35" alt="Demo Property" />
      <img className="logo-on-dark" loading="lazy" src="/brand/logo-dark.svg" width="48" height="35" alt="" aria-hidden="true" />
    </Link>
    <nav className="topnav-menus" aria-label="Điều hướng chính">
      {menus.map(menu => <div key={menu.id} className={`topnav-item${open === menu.id ? " is-open" : ""}${activeMenu === menu.id ? " is-active" : ""}`} onMouseEnter={() => hoverOpen(menu.id)} onMouseLeave={hoverClose}>
        <button type="button" aria-expanded={open === menu.id} aria-haspopup="true" onClick={() => setOpen(open === menu.id ? "" : menu.id)} onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); setOpen(menu.id); requestAnimationFrame(() => bar.current?.querySelector<HTMLElement>(`[data-menu="${menu.id}"] a`)?.focus()); } }}>
          {menu.title}<Icon name="chevron" size={13} />
        </button>
        {open === menu.id && <div className="topnav-panel" data-menu={menu.id} role="menu">
          {menu.subtitle && <p className="topnav-panel-head"><Icon name={menu.icon} size={16} />{menu.subtitle}</p>}
          <div className={`topnav-panel-list${menu.entries.length > 3 ? " is-grid" : ""}`}>
            {menu.entries.map(entry => <Link prefetch={false} role="menuitem" key={entry.href} href={entry.href} className={pathname === entry.href ? "on" : ""} aria-current={pathname === entry.href ? "page" : undefined}>
              <span className="topnav-entry-icon"><Icon name={entry.icon} size={18} /></span>
              <span className="topnav-entry-copy"><b>{entry.label}{entry.experimental ? <em>Thử nghiệm</em> : null}</b>{entry.note ? <small>{entry.note}</small> : null}</span>
            </Link>)}
          </div>
          {menu.footer && <Link prefetch={false} className="topnav-panel-foot" href={menu.footer.href}>{menu.footer.label} →</Link>}
        </div>}
      </div>)}
    </nav>
    <div className="topnav-tools">
      <div className={`topnav-search${searchOpen && query ? " is-open" : ""}`}>
        <Icon name="search" size={16} />
        <input id="topnav-search" type="search" autoComplete="off" placeholder="Tìm phân hệ…" aria-label="Tìm phân hệ" aria-keyshortcuts="/" value={query}
          onFocus={() => setSearchOpen(true)} onChange={event => { setQuery(event.target.value); setSearchOpen(true); }}
          onKeyDown={event => { if (event.key === "Enter" && results[0]) { window.location.assign(results[0].href); } }} />
        <kbd aria-hidden="true">/</kbd>
        {searchOpen && query.trim() && <div className="topnav-search-results" role="listbox">{results.length ? results.map(entry => <Link prefetch={false} key={entry.href} href={entry.href} role="option"><Icon name={entry.icon} size={16} /><span><b>{entry.label}</b><small>{entry.group}</small></span></Link>) : <p>Không tìm thấy phân hệ phù hợp.</p>}</div>}
      </div>
      <LanguageSwitch className="topnav-lang" />
      <PageHelp />
      <Link prefetch={false} className="icon-button notification-link" href="/notifications" aria-label={bell.label ? `Thông báo, ${bell.label}` : "Thông báo"} title={bell.label || "Thông báo"}><Icon name="bell" size={19} />{bell.overdue > 0 ? <span className="attention-count">{bell.overdue > 99 ? "99+" : bell.overdue}</span> : null}{bell.soon > 0 ? <span className="attention-soon">{bell.soon > 99 ? "99+" : bell.soon}</span> : null}</Link>
      <div className={`topnav-item topnav-user${open === "user" ? " is-open" : ""}`}>
        <button type="button" aria-expanded={open === "user"} aria-haspopup="true" aria-label={`Tài khoản ${user.name}`} onClick={() => setOpen(open === "user" ? "" : "user")}><span className="av">{initials(user.name)}</span><Icon name="chevron" size={13} /></button>
        {open === "user" && <div className="topnav-panel is-right" role="menu">
          <div className="topnav-user-head"><span className="av">{initials(user.name)}</span><span><b>{user.name}</b><small>{roleLabel(user)}</small></span></div>
          <Link prefetch={false} role="menuitem" href="/me" className="topnav-user-link"><Icon name="users" size={16} />Tài khoản của tôi</Link>
          <Link prefetch={false} role="menuitem" href="/me?doi-mat-khau=1#doi-mat-khau" className="topnav-user-link" onClick={() => setOpen("")}><Icon name="shield" size={16} />Đổi mật khẩu</Link>
          <div className="topnav-user-settings"><LanguageSwitch className="topnav-lang-menu" /><TextSizeSelect /><AppearanceSelect /></div>
          <LogoutButton className="topnav-logout" />
        </div>}
      </div>
    </div>
  </header>;
}
