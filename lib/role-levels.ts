import type { HubUser } from "./types";

export const ROLE_LEVELS = ["ADMIN", "R3", "R2", "R1"] as const;
export type RoleLevel = typeof ROLE_LEVELS[number];
export const ROLE_DEFINITIONS: Record<RoleLevel, { name: string; description: string; scope: string }> = {
  ADMIN: { name: "Quản trị hệ thống", description: "Toàn quyền nghiệp vụ và Hệ thống, bao gồm tài khoản, vai trò, phân quyền và cấu hình.", scope: "Tất cả dự án · Có quyền Hệ thống" },
  R3: { name: "Ban giám đốc", description: "Xem toàn bộ chỉ số và thực hiện các tác vụ nghiệp vụ. Không truy cập Hệ thống, quản lý tài khoản hoặc phân quyền.", scope: "Tất cả dự án · Không có quyền Hệ thống" },
  R2: { name: "Nhân viên công ty", description: "Làm việc theo dự án và quyền nghiệp vụ được cấp. Chi tiết quyền theo vị trí sẽ được thiết lập riêng.", scope: "Theo dự án và quyền được cấp" },
  R1: { name: "Nhân viên tại dự án", description: "Chỉ xem và thực hiện các công việc được cấp tại dự án. Không tự có quyền khi được gán cấp vai trò.", scope: "Theo dự án, công việc và quyền được cấp" },
};
export function validRoleLevel(value: unknown): value is RoleLevel {
  return typeof value === "string" && ROLE_LEVELS.some(level => level === value);
}
export function roleLevelOf(user: Pick<HubUser, "roleLevel" | "audiences">): RoleLevel | null {
  return user.roleLevel ?? (user.audiences.includes("*") ? "ADMIN" : null);
}
export function isSystemAdmin(user: Pick<HubUser, "roleLevel" | "audiences">): boolean {
  return roleLevelOf(user) === "ADMIN";
}
export function hasFullBusinessAccess(user: Pick<HubUser, "roleLevel" | "audiences">): boolean {
  const level = roleLevelOf(user);
  return level === "ADMIN" || level === "R3";
}
