import { supabaseAdmin } from "./db";

export async function sessionMarker(userId: string): Promise<string> {
  const db = supabaseAdmin();
  if (!db) return "";
  const { data, error } = await db.from("hub_session_controls").select("marker").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Không kiểm tra được phiên đăng nhập.");
  return data ? String(data.marker) : "";
}

export async function revokeSessions(userId: string, account: string, actorId: string): Promise<void> {
  const db = supabaseAdmin();
  if (!db) throw new Error("Chưa nối cơ sở dữ liệu.");
  const { error } = await db.from("hub_session_controls").upsert({
    user_id: userId,
    account,
    marker: crypto.randomUUID(),
    revoked_at: new Date().toISOString(),
    revoked_by: actorId,
  }, { onConflict: "user_id" });
  if (error) throw new Error("Không thu hồi được phiên đăng nhập.");
}
