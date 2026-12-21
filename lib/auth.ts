import { cookies } from "next/headers";
import { cache } from "react";
import type { Audience, HubUser } from "./types";
import { checkPassword, configuredCredentials, credentialVersion, demoUsers, publicUser, type Credential } from "./credentials";
import { configuredPassword } from "./account-passwords";
import { createSession, SESSION_COOKIE, verifySession } from "./session";
import { managedCredential } from "./managed-accounts";
import { sessionMarker } from "./session-control";
import { withRoleAssignments } from "./role-assignments";
import { hasFullBusinessAccess, isSystemAdmin } from "./role-levels";
export { demoEnabled, demoUsers } from "./credentials";

async function configuredSignIn(credential: Credential) {
  const { storedHash, ...effective } = await configuredPassword(credential);
  return (await withRoleAssignments([effective]))[0];
}
async function authenticatedCredential(account: string, password: string) {
  const normalized = account.trim().toLowerCase();
  const configured = configuredCredentials().find(item => item.account === normalized);
  const credential = configured ? await configuredSignIn(configured) : await managedCredential("account", normalized);
  const hash = credential?.passwordHash ?? `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;
  const valid = await checkPassword(password, hash);
  return valid && credential?.active ? credential : null;
}
export async function authenticate(account: string, password: string): Promise<HubUser | null> {
  const credential = await authenticatedCredential(account, password);
  return credential ? publicUser(credential) : null;
}
export async function authenticateSession(account: string, password: string): Promise<string | null> {
  const credential = await authenticatedCredential(account, password);
  return credential ? issueToken(credential) : null;
}
async function credentialById(id: string) {
  const configured = configuredCredentials().find(item => item.id === id);
  if (configured) return configured.active ? configuredSignIn(configured) : null;
  const demo = demoUsers().find(item => item.id === id);
  return demo ? (await withRoleAssignments([demo]))[0] : managedCredential("id", id);
}
export async function tokenFor(user: HubUser, expectedPasswordHash?: string): Promise<string> {
  const credential = await credentialById(user.id);
  if (!credential || ("active" in credential && !credential.active)) throw new Error("Tài khoản không còn hoạt động.");
  if (expectedPasswordHash && (!("passwordHash" in credential) || credential.passwordHash !== expectedPasswordHash)) throw new Error("Mật khẩu đã thay đổi. Hãy đăng nhập lại.");
  return issueToken(credential);
}
async function issueToken(credential: HubUser) {
  const marker = await sessionMarker(credential.id);
  return createSession(credential.id, marker ? `${credentialVersion(credential)}:${marker}` : credentialVersion(credential));
}
export const getSession = cache(async function getSession(): Promise<HubUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const claims = verifySession(token);
  if (!claims) return null;
  // Both lookups depend only on the token subject; run them together (one round trip instead of two).
  const [credential, marker] = await Promise.all([credentialById(claims.sub), sessionMarker(claims.sub)]);
  if (!credential || ("active" in credential && !credential.active)) return null;
  if ((marker ? `${credentialVersion(credential)}:${marker}` : credentialVersion(credential)) !== claims.version) return null;
  return publicUser(credential);
});
export function canSeeModule(user: HubUser, audience: Audience): boolean {
  return hasFullBusinessAccess(user) || user.audiences.includes(audience);
}
export function isAdmin(user: HubUser): boolean { return isSystemAdmin(user); }
