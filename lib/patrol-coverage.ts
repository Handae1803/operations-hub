import type { Point, RouteRow, Scan } from "./work-shared";
import { isValidScan } from "./patrol-time";

export type CoveragePoint = Pick<Point, "id" | "code" | "name" | "zone" | "floor" | "active">;
export type CoverageRoute = Pick<RouteRow, "id" | "name" | "pointIds">;

export function patrolCoverage(points: CoveragePoint[], routes: CoverageRoute[], scans: Scan[], date: string, shift: string, routeId = "all", fixedCoveredIds?: string[]) {
  const active = points.filter(point => point.active);
  const activeIds = new Set(active.map(point => point.id));
  const route = routes.find(item => item.id === routeId);
  const expected = route ? active.filter(point => route.pointIds.includes(point.id)) : active;
  const expectedIds = new Set(expected.map(point => point.id));
  const relevantScans = scans.filter(scan => scan.businessDate === date && scan.shift === shift);
  // Chỉ lượt hợp lệ (không xa điểm, không ngoài giờ ca, giờ máy đúng) mới tính là đã phủ.
  const validOf = (scan: Scan) => scan.validCount !== undefined ? scan.validCount : isValidScan(scan.flags) ? (scan.count ?? 1) : 0;
  const coveredIds = new Set(fixedCoveredIds || relevantScans.filter(scan => validOf(scan) > 0).map(scan => scan.pointId));
  const covered = expected.filter(point => coveredIds.has(point.id));
  const missing = expected.filter(point => !coveredIds.has(point.id));
  const routeRows = routes.map(item => {
    const ids = [...new Set(item.pointIds)].filter(id => activeIds.has(id));
    return { id: item.id, name: item.name, total: ids.length, covered: ids.filter(id => coveredIds.has(id)).length, missing: ids.filter(id => !coveredIds.has(id)).length };
  });
  const assignedIds = new Set(routes.flatMap(item => item.pointIds));
  const unassigned = active.filter(point => !assignedIds.has(point.id));
  const scanRows = relevantScans.filter(scan => expectedIds.has(scan.pointId));
  return {
    expected,
    covered,
    missing,
    coveredIds,
    routeRows,
    unassigned,
    scanRows,
    scanCount: scanRows.reduce((sum, scan) => sum + (scan.count ?? 1), 0),
    flaggedCount: scanRows.reduce((sum, scan) => sum + Math.max(0, (scan.count ?? 1) - validOf(scan)), 0),
    percent: expected.length ? Math.round(covered.length / expected.length * 100) : null,
  };
}
