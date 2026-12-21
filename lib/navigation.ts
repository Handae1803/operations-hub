// One place that describes how the Hub is organised:
// Nhóm (domain) → Phân hệ (module) → Chức năng (area inside a module).
// The sidebar, breadcrumbs, home page and module directory all read from here.
import { GROUPS } from "./catalog";
import type { IconName } from "@/components/icons";
import type { HubModule, ModuleGroupId } from "./types";

export const GROUP_ICON: Record<ModuleGroupId, IconName> = {
  internal: "check",
  patrol: "qr",
  cs: "users",
  finance: "wallet",
  report: "chart",
};

export type NavLink = { href: string; label: string; icon: IconName; adminOnly?: boolean };

export const OVERVIEW_LINKS: NavLink[] = [
  { href: "/", label: "Trang chính", icon: "home" },
  { href: "/notifications", label: "Thông báo", icon: "bell" },
  { href: "/modules", label: "Danh mục phân hệ", icon: "grid" },
];

export const SYSTEM_LINKS: NavLink[] = [
  { href: "/activity", label: "Lịch sử hoạt động", icon: "clock" },
  { href: "/admin/accounts", label: "Tài khoản", icon: "users", adminOnly: true },
  { href: "/admin/roles", label: "Vai trò", icon: "shield", adminOnly: true },
  { href: "/admin/permissions", label: "Phân quyền", icon: "shield", adminOnly: true },
  { href: "/admin/residents", label: "Gán căn hộ", icon: "building", adminOnly: true },
  { href: "/admin", label: "Cấu hình phân hệ", icon: "settings", adminOnly: true },
];

export const PAGE_TITLES: Record<string, string> = {
  "/": "Trang chính",
  "/modules": "Danh mục phân hệ",
  "/notifications": "Thông báo",
  "/activity": "Lịch sử hoạt động",
  "/me": "Tài khoản của tôi",
  "/admin": "Cấu hình phân hệ",
  "/admin/accounts": "Tài khoản",
  "/admin/roles": "Vai trò",
  "/admin/permissions": "Phân quyền",
  "/admin/residents": "Gán căn hộ",
};

export function groupMeta(id: ModuleGroupId) {
  const group = GROUPS.find((item) => item.id === id);
  return { id, title: group?.title ?? "", subtitle: group?.subtitle ?? "", icon: GROUP_ICON[id] };
}

export type Crumb = { label: string; href?: string };

/** Breadcrumb trail for a path: Trang chính › Nhóm › Phân hệ, or Trang chính › Hệ thống › Trang. */
export function crumbsFor(pathname: string, modules: HubModule[]): Crumb[] {
  if (pathname === "/") return [{ label: "Trang chính" }];
  const root: Crumb = { label: "Trang chính", href: "/" };
  const current = modules.find((item) => pathname === `/m/${item.id}`);
  if (current) {
    const group = groupMeta(current.group);
    return [root, { label: group.title, href: `/modules?group=${current.group}` }, { label: current.name }];
  }
  if (pathname === "/activity") return [root, { label: PAGE_TITLES[pathname] ?? "Lịch sử hoạt động" }];
  if (pathname.startsWith("/admin")) {
    return [root, { label: "Hệ thống", href: "/activity" }, { label: PAGE_TITLES[pathname] ?? "Quản trị" }];
  }
  return [root, { label: PAGE_TITLES[pathname] ?? "Trang" }];
}
