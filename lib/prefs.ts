import { supabaseAdmin } from "./db";
import { PROJECTS } from "./projects";

const NAV_SCOPE = "nav";
const NAV_KEY = "collapsed";

export function debtMonthValue(value: unknown) {
  const month = String(value ?? "");
  const year = Number(month.slice(0, 4));
  return /^\d{4}-\d{2}$/.test(month) && year >= 2000 && year <= 2100 ? month : "";
}

export function debtFeeValue(value: unknown) {
  return String(value ?? "").replace(/[\r\n]/g, " ").trim().slice(0, 120);
}

export async function readNavCollapsed(userId: string) {
  const db = supabaseAdmin();
  if (!db) return false;
  const { data, error } = await db.from("hub_preferences").select("value").eq("user_id", userId).eq("scope", NAV_SCOPE).eq("key", NAV_KEY).maybeSingle();
  if (error) return false;
  return data?.value === "1";
}

export async function writeNavCollapsed(userId: string, collapsed: boolean) {
  const db = supabaseAdmin();
  if (!db) throw new Error("Chưa lưu được trạng thái menu.");
  const { error } = await db.from("hub_preferences").upsert(
    { user_id: userId, scope: NAV_SCOPE, key: NAV_KEY, value: collapsed ? "1" : "0" },
    { onConflict: "user_id,scope,key" },
  );
  if (error) throw new Error("Chưa lưu được trạng thái menu.");
}

export async function readDebtFilters(userId: string, projectId: string) {
  const empty = { month: "", fee: "" };
  if (!PROJECTS.some((item) => item.id === projectId)) return empty;
  const db = supabaseAdmin();
  if (!db) return empty;
  const { data, error } = await db.from("hub_preferences").select("key,value").eq("user_id", userId).eq("scope", projectId).in("key", ["debt-month", "debt-fee"]);
  if (error || !data) return empty;
  const month = data.find((row) => row.key === "debt-month")?.value ?? "";
  const fee = data.find((row) => row.key === "debt-fee")?.value ?? "";
  return { month: debtMonthValue(month), fee: debtFeeValue(fee) };
}

export async function writeDebtFilters(userId: string, projectId: string, month: string, fee: string) {
  if (!PROJECTS.some((item) => item.id === projectId)) throw new Error("Chọn tòa trước khi nhớ bộ lọc.");
  const db = supabaseAdmin();
  if (!db) throw new Error("Chưa lưu được bộ lọc công nợ.");
  const { error } = await db.from("hub_preferences").upsert(
    [
      { user_id: userId, scope: projectId, key: "debt-month", value: month },
      { user_id: userId, scope: projectId, key: "debt-fee", value: fee },
    ],
    { onConflict: "user_id,scope,key" },
  );
  if (error) throw new Error("Chưa lưu được bộ lọc công nợ.");
}
