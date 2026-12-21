import { supabaseAdmin } from "./db";
import { canAccessProject } from "./permissions";
import type { HubUser } from "./types";

export type ResidentUnit = { id: string; code: string; name: string };

export async function residentUnitIds(user: HubUser, projectId: string): Promise<string[]> {
  if (!canAccessProject(user, projectId) || !user.audiences.includes("resident")) return [];
  const db = supabaseAdmin();
  if (!db) return [];
  const { data, error } = await db.from("hub_resident_units")
    .select("unit_id")
    .eq("project_id", projectId)
    .eq("user_id", user.id);
  if (error) throw new Error("Không đọc được căn được cấp cho tài khoản.");
  return (data || []).map(row => String(row.unit_id));
}

export async function residentUnits(user: HubUser, projectId: string): Promise<ResidentUnit[]> {
  const ids = await residentUnitIds(user, projectId);
  if (!ids.length) return [];
  const db = supabaseAdmin();
  if (!db) return [];
  const { data, error } = await db.from("hub_units")
    .select("id,code,name")
    .eq("project_id", projectId)
    .in("id", ids)
    .order("code", { ascending: true });
  if (error) throw new Error("Không đọc được căn của tài khoản.");
  if ((data || []).length !== ids.length) throw new Error("Căn được cấp không còn thuộc dự án. Liên hệ quản trị.");
  return (data || []).map(row => ({ id: String(row.id), code: String(row.code), name: String(row.name || "") }));
}
