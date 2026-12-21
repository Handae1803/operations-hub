import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { knownCode } from "./codes";
import { PROJECTS } from "./projects";
import { PERMISSIONS, ROLES } from "./permissions";
import type { Audience, HubUser } from "./types";
import { validRoleLevel } from "./role-levels";
const scrypt = promisify(scryptCallback);
export type Credential = HubUser & { passwordHash: string; active: boolean };
const audiences = new Set(["staff", "guard", "finance", "resident", "*"]);
export function demoEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (process.env.HUB_ENABLE_DEMO === "false") return false;
  if (process.env.HUB_ENABLE_DEMO === "true") return true;
  try {
    return configuredCredentials().length === 0;
  } catch {
    return true;
  }
}
export async function hashPassword(password: string): Promise<string> {
  if (password.length < 8 || password.length > 1024) throw new Error("Mật khẩu cần 8–1024 ký tự.");
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, 64) as Buffer;
  return `scrypt$${salt}$${key.toString("hex")}`;
}
export async function checkPassword(password: string, hash: string): Promise<boolean> {
  if (password.length > 1024) return false;
  const [scheme, salt, hex, extra] = hash.split("$");
  if (scheme !== "scrypt" || !/^[a-f0-9]{32}$/.test(salt || "") || !/^[a-f0-9]{128}$/.test(hex || "") || extra !== undefined) return false;
  const actual = await scrypt(password, salt, 64) as Buffer;
  return timingSafeEqual(actual, Buffer.from(hex, "hex"));
}
export function configuredCredentials(): Credential[] {
  const raw = process.env.HUB_AUTH_USERS;
  if (!raw) return [];
  let records: unknown;
  try { records = JSON.parse(raw); } catch { throw new Error("HUB_AUTH_USERS không phải JSON hợp lệ."); }
  if (!Array.isArray(records) || records.length > 500) throw new Error("HUB_AUTH_USERS cần danh sách tối đa 500 tài khoản.");
  const ids = new Set<string>(); const accounts = new Set<string>(); const names = new Set<string>();
  return records.map((entry): Credential => {
    if (!entry || typeof entry !== "object") throw new Error("Tài khoản không hợp lệ.");
    const row = entry as Record<string, unknown>;
    const account = String(row.account || "").trim().toLowerCase(); const id = String(row.id || "");
    const name = String(row.name || "").trim();
    if (!id || !account || !name || ids.has(id) || accounts.has(account) || names.has(name.toLocaleLowerCase("vi"))) throw new Error("Tài khoản thiếu hoặc trùng ID, account, tên hiển thị.");
    ids.add(id); accounts.add(account); names.add(name.toLocaleLowerCase("vi"));
    if (typeof row.passwordHash !== "string" || !/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(row.passwordHash)) throw new Error("Cần passwordHash scrypt hợp lệ.");
    if (!Array.isArray(row.audiences) || row.audiences.some(value => !audiences.has(value))) throw new Error("Audience không hợp lệ.");
    if (!Array.isArray(row.grants)) throw new Error("Tài khoản cần danh sách grants.");
    const grants = row.grants.map(grant => {
      if (!grant || typeof grant !== "object" || !PROJECTS.some(p => p.id === grant.projectId) || !Object.hasOwn(ROLES, grant.role)) throw new Error("Grant cần dự án và vai trò hợp lệ.");
      for (const key of ["allow", "deny"]) {
        if (grant[key] !== undefined && (!Array.isArray(grant[key]) || grant[key].some((p: unknown) => typeof p !== "string" || !PERMISSIONS.includes(p)))) throw new Error("Permission không hợp lệ.");
      }
      let codes: string[] | undefined;
      if (grant.codes !== undefined) {
        if (!Array.isArray(grant.codes)) throw new Error("Mã quyền không hợp lệ.");
        const parsed: string[] = grant.codes.map((code: unknown) => String(code || "").trim().toUpperCase());
        if (parsed.some((code) => !knownCode(code))) throw new Error("Mã quyền không hợp lệ.");
        codes = parsed;
      }
      return { projectId: String(grant.projectId), role: String(grant.role), allow: grant.allow as string[] | undefined, deny: grant.deny as string[] | undefined, codes };
    });
    if (row.roleLevel !== undefined && !validRoleLevel(row.roleLevel)) throw new Error("Cấp vai trò không hợp lệ.");
    return { id, account, name, audiences: row.audiences as Array<Audience | "*">, grants, passwordHash: row.passwordHash, active: row.active !== false, ...(validRoleLevel(row.roleLevel) ? { roleLevel: row.roleLevel } : {}) };
  });
}
export function demoUsers(): HubUser[] {
  if (!demoEnabled()) return [];
  const configured = configuredCredentials();
  return [
    { id: "u-admin", account: "admin", name: "Quản trị Hub", audiences: ["*"] as HubUser["audiences"], role: "manager" },
    { id: "u-ops", account: "vanhanh", name: "Vận hành", audiences: ["staff", "guard"] as HubUser["audiences"], role: "manager" },
    { id: "u-fin", account: "taichinh", name: "Tài chính", audiences: ["finance"] as HubUser["audiences"], role: "finance-editor" },
    { id: "u-res", account: "cudan", name: "Cư dân", audiences: ["resident"] as HubUser["audiences"], role: "resident" },
  ].filter(user => !configured.some(item => item.id === user.id || item.account === user.account))
    .map(({ role, ...user }) => ({ ...user, grants: PROJECTS.map(project => ({ projectId: project.id, role })) }));
}
export function publicUser(user: HubUser): HubUser { return { id: user.id, account: user.account, name: user.name, audiences: user.audiences, grants: user.grants, ...(user.roleLevel ? { roleLevel: user.roleLevel } : {}) }; }
export function credentialVersion(credential: Credential | HubUser): string {
  return createHash("sha256").update(JSON.stringify(credential)).digest("base64url");
}
