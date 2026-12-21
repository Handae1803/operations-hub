import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { passwordAccount, replaceAccountPassword } from "./account-passwords";
import { tokenFor } from "./auth";
import { hashPassword } from "./credentials";
import { supabaseAdmin } from "./db";
import { deliverFirstLoginMail, firstLoginMailConfigured } from "./first-login-mail";
export { firstLoginMailConfigured } from "./first-login-mail";

const TABLE = "hub_first_login";
const LIFETIME = 10 * 60_000;
const RESEND_INTERVAL = 2 * 60_000;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const challengeDigest = (password: string, code: string) => digest(`first-login:challenge:${password}:${code}`);
const grantDigest = (grant: string) => digest(`first-login:grant:${grant}`);
const matches = (actual: string, expected: string | null) =>
  expected?.length === actual.length && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
const future = (date: string | null) => Boolean(date && Date.parse(date) > Date.now());

type Enrollment = {
  email: string; user_id: string; account: string; initial_fingerprint: string;
  sent_at: string | null; challenge_hash: string | null; challenge_expires_at: string | null;
  grant_hash: string | null; grant_expires_at: string | null; completed_at: string | null;
};

export function normalizeFirstLoginEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) ? email : null;
}

export async function requiresFirstLogin(userId: string): Promise<boolean> {
  if (!firstLoginMailConfigured()) return false;
  const db = supabaseAdmin();
  if (!db) return false;
  const { data, error } = await db.from(TABLE).select("email").eq("user_id", userId).is("completed_at", null).maybeSingle();
  if (error) throw new Error("Không kiểm tra được trạng thái đăng nhập lần đầu.");
  return Boolean(data && await registration(String(data.email)));
}

async function registration(email: string) {
  const db = supabaseAdmin();
  if (!db) return null;
  const { data, error } = await db.from(TABLE).select("*").eq("email", email).is("completed_at", null).maybeSingle();
  if (error) throw new Error("Không kiểm tra được đăng ký lần đầu.");
  if (!data) return null;
  const row = data as Enrollment;
  const account = await passwordAccount(row.user_id);
  if (!account?.credential.active || account.credential.account !== row.account ||
      !matches(digest(account.credential.passwordHash), row.initial_fingerprint)) return null;
  return { db, row, account };
}

export async function sendFirstLoginChallenge(email: string) {
  if (!firstLoginMailConfigured()) return;
  const current = await registration(email);
  if (!current) return;
  const { db, row } = current;
  const now = Date.now();
  if ((row.sent_at && now - Date.parse(row.sent_at) < RESEND_INTERVAL) || future(row.grant_expires_at)) return;
  const password = randomBytes(12).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const hash = challengeDigest(password, code);
  const reserve = db.from(TABLE).update({
    sent_at: new Date(now).toISOString(), challenge_hash: hash,
    challenge_expires_at: new Date(now + LIFETIME).toISOString(),
    grant_hash: null, grant_expires_at: null,
  }).eq("email", email).is("completed_at", null);
  const query = row.sent_at ? reserve.eq("sent_at", row.sent_at) : reserve.is("sent_at", null);
  const guarded = row.grant_hash ? query.eq("grant_hash", row.grant_hash) : query.is("grant_hash", null);
  const { data, error } = await guarded.select("email").maybeSingle();
  if (error) throw new Error("Không tạo được yêu cầu xác nhận.");
  if (!data) return;
  let accepted = false;
  try {
    const text = [
      "Dùng các thông tin dưới đây trên màn hình Đăng nhập lần đầu của Demo Property Hub.",
      `Mật khẩu tạm thời: ${password}`, `Mã xác nhận: ${code}`,
      "Cả hai chỉ dùng một lần trong 10 phút. Sau khi xác nhận, bạn sẽ tự đặt mật khẩu mới.",
      "Nếu bạn không yêu cầu đăng nhập lần đầu, hãy bỏ qua email này.",
    ].join("\n\n");
    accepted = await deliverFirstLoginMail(row.email, text, hash);
  } catch { /* Keep the public response identical for all email addresses. */ }
  if (!accepted) {
    await db.from(TABLE).update({ challenge_hash: null, challenge_expires_at: null }).eq("email", email).eq("challenge_hash", hash);
    throw new Error("Nhà cung cấp chưa xác nhận gửi email lần đầu.");
  }
}

export async function verifyFirstLogin(email: string, password: string, code: string): Promise<string | null> {
  const current = await registration(email);
  if (!current) return null;
  const { db, row } = current;
  const hash = challengeDigest(password, code);
  if (!matches(hash, row.challenge_hash) || !future(row.challenge_expires_at)) return null;
  const grant = randomBytes(32).toString("base64url");
  const { data, error } = await db.from(TABLE).update({
    challenge_hash: null, challenge_expires_at: null,
    grant_hash: grantDigest(grant), grant_expires_at: new Date(Date.now() + LIFETIME).toISOString(),
  }).eq("email", email).eq("challenge_hash", hash).gt("challenge_expires_at", new Date().toISOString())
    .is("completed_at", null).select("email").maybeSingle();
  if (error) throw new Error("Không xác nhận được mã đăng nhập.");
  return data ? grant : null;
}

export async function completeFirstLogin(email: string, grant: string, password: string): Promise<string | null> {
  const current = await registration(email);
  if (!current) return null;
  const { db, row, account } = current;
  const hash = grantDigest(grant);
  if (!matches(hash, row.grant_hash) || !future(row.grant_expires_at)) return null;
  const nextHash = await hashPassword(password);
  const { data, error } = await db.from(TABLE).update({ grant_hash: null, grant_expires_at: null })
    .eq("email", email).eq("grant_hash", hash).gt("grant_expires_at", new Date().toISOString())
    .is("completed_at", null).select("email").maybeSingle();
  if (error) throw new Error("Không xác nhận được phiên đặt mật khẩu.");
  if (!data || await replaceAccountPassword(account, nextHash, account.credential.id) !== "saved") return null;
  await db.from(TABLE).update({ completed_at: new Date().toISOString(), challenge_hash: null, challenge_expires_at: null })
    .eq("email", email).is("completed_at", null);
  return tokenFor(account.credential, nextHash);
}
