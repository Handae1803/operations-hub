import { configuredCredentials, type Credential } from "./credentials";
import { supabaseAdmin } from "./db";
import { managedCredential, type ManagedCredential } from "./managed-accounts";

const PASSWORDS = "hub_configured_account_passwords";
type ConfiguredPassword = Credential & { storedHash: string | null };
type PasswordAccount =
  | { source: "configured"; credential: ConfiguredPassword }
  | { source: "managed"; credential: ManagedCredential };

export async function configuredPassword(credential: Credential): Promise<ConfiguredPassword> {
  const db = supabaseAdmin();
  if (!db) return { ...credential, storedHash: null };
  const { data, error } = await db.from(PASSWORDS).select("password_hash").eq("user_id", credential.id).maybeSingle();
  if (error) throw new Error("Không kiểm tra được mật khẩu.");
  const storedHash = data ? String(data.password_hash) : null;
  return { ...credential, passwordHash: storedHash ?? credential.passwordHash, storedHash };
}

export async function passwordAccount(id: string): Promise<PasswordAccount | null> {
  const configured = configuredCredentials().find(row => row.id === id);
  if (configured) return { source: "configured", credential: await configuredPassword(configured) };
  const managed = await managedCredential("id", id);
  return managed ? { source: "managed", credential: managed } : null;
}

export async function replaceAccountPassword(account: PasswordAccount, hash: string, actorId: string): Promise<"saved" | "conflict" | "unavailable"> {
  const db = supabaseAdmin();
  if (!db) return "unavailable";
  if (account.source === "managed") {
    const { id, updatedAt } = account.credential;
    const previous = Date.parse(updatedAt);
    const updated = new Date(Number.isFinite(previous) ? Math.max(Date.now(), previous + 1) : Date.now()).toISOString();
    const { data, error } = await db.from("hub_managed_accounts")
      .update({ password_hash: hash, updated_at: updated, updated_by: actorId })
      .eq("id", id).eq("updated_at", updatedAt).select("id").maybeSingle();
    return error ? "unavailable" : data ? "saved" : "conflict";
  }
  const { id, account: name, storedHash } = account.credential;
  const values = { account: name, password_hash: hash, updated_by: actorId };
  const table = db.from(PASSWORDS);
  if (storedHash === null) {
    const { error } = await table.insert({ user_id: id, ...values });
    return error?.code === "23505" ? "conflict" : error ? "unavailable" : "saved";
  }
  const { data, error } = await table.update(values).eq("user_id", id).eq("password_hash", storedHash).select("user_id").maybeSingle();
  return error ? "unavailable" : data ? "saved" : "conflict";
}
