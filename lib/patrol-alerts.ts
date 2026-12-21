import { supabaseAdmin } from "./db";
import { hasPermission } from "./permissions";
import type { HubUser } from "./types";
import type { PatrolAlert } from "./work-shared";

/**
 * Cảnh báo tuần tra chưa xem của một dự án (vòng thiếu điểm, sự cố mức cao).
 * Trước khi đọc, chạy nhịp kiểm tra của dự án để cảnh báo hiện ngay cả khi lịch chạy 10 phút chưa tới.
 */
export async function readPatrolAlerts(user: HubUser, projectId: string, options: { tick?: boolean } = {}): Promise<PatrolAlert[]> {
  if (!hasPermission(user, projectId, "patrol.read")) return [];
  const db = supabaseAdmin();
  if (!db) return [];
  if (options.tick) await db.rpc("hub_patrol_tick", { p_project: projectId }).then(() => undefined, () => undefined);
  const { data, error } = await db.from("hub_patrol_alerts").select("id,kind,title,business_date,shift,created_at,detail")
    .eq("project_id", projectId).is("seen_at", null).order("created_at", { ascending: false }).limit(50);
  if (error) return [];
  return (data || []).map(row => ({
    id: String(row.id),
    kind: row.kind === "issue" ? "issue" : "missed_round",
    title: String(row.title || ""),
    businessDate: String(row.business_date || ""),
    shift: String(row.shift || ""),
    createdAt: String(row.created_at || ""),
    detail: row.detail && typeof row.detail === "object" ? row.detail as Record<string, unknown> : {},
  }));
}
