"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import { SYSTEM_LINKS } from "@/lib/navigation";

/** Second-level navigation shared by every admin page. */
export function AdminNav() {
  const pathname = usePathname();
  const links = SYSTEM_LINKS.filter((item) => item.adminOnly);
  return (
    <div className="admin-frame-head">
      <p className="overview-eyebrow">Hệ thống &amp; quản trị</p>
      <nav className="admin-nav" aria-label="Quản trị hệ thống">
        {links.map((item) => (
          <Link prefetch={false} key={item.href} href={item.href} className={pathname === item.href ? "on" : ""} aria-current={pathname === item.href ? "page" : undefined}>
            <Icon name={item.icon} size={16} />
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
