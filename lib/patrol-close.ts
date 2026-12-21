import { supabaseAdmin } from "./db";
import type { CoveragePoint, CoverageRoute } from "./patrol-coverage";
import { requirePermission } from "./permissions";
import type { HubUser } from "./types";

export type PatrolSnapshot = {
  projectId: string;
  businessDate: string;
  shift: string;
  shiftName: string;
  points: CoveragePoint[];
  routes: CoverageRoute[];
  coveredPointIds: string[];
  scanCount: number;
  closedAt: string;
  closedName: string;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function readPatrolSnapshots(user: HubUser, projectId: string, date: string): Promise<PatrolSnapshot[]> {
  requirePermission(user, projectId, "patrol.read");
  if (!DATE.test(date)) return [];
  const db = supabaseAdmin();
  if (!db) return [];
  const { data, error } = await db.from("hub_patrol_snapshots").select("*").eq("project_id", projectId).eq("business_date", date).limit(100);
  if (error) throw new Error("Không đọc được ca đã chốt.");
  return (data || []).map(row => ({
    projectId: String(row.project_id),
    businessDate: String(row.business_date),
    shift: String(row.shift),
    shiftName: String(row.shift_name || row.shift),
    points: Array.isArray(row.points) ? row.points as CoveragePoint[] : [],
    routes: Array.isArray(row.routes) ? row.routes as CoverageRoute[] : [],
    coveredPointIds: Array.isArray(row.covered_point_ids) ? row.covered_point_ids.map(String) : [],
    scanCount: Number(row.scan_count || 0),
    closedAt: String(row.closed_at),
    closedName: String(row.closed_name || ""),
  }));
}
