import { roleLevelOf, ROLE_DEFINITIONS } from "./role-levels";
import type { HubUser } from "./types";

export function roleLabel(user: HubUser): string {
  const level = roleLevelOf(user);
  if (level) return `${level} · ${ROLE_DEFINITIONS[level].name}`;
  if (user.audiences.length === 1 && user.audiences[0] === "finance") return "Tài chính";
  if (user.audiences.length === 1 && user.audiences[0] === "resident") return "Cư dân";
  if (user.audiences.includes("staff") || user.audiences.includes("guard")) return "Vận hành";
  return "Nhân viên";
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AP";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
