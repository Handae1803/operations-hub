import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { AccessDenied } from "@/lib/permissions";
import { readPatrolScanPage } from "@/lib/work";
import { readPatrolPointScansRemote } from "@/lib/work-remote";
import { supabaseAdmin } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const projectId = params.get("projectId") || "";
  const beforeAt = params.get("beforeAt") || "";
  const beforeId = params.get("beforeId") || "";
  const date = params.get("date") || "";
  const pointId = params.get("pointId") || "";
  if (pointId) {
    if (!projectId || !supabaseAdmin()) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
    try {
      const result = await readPatrolPointScansRemote(projectId, user, date, params.get("shift") || "", pointId);
      return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Không tải được lượt quét." }, { status: error instanceof AccessDenied ? 403 : 400 });
    }
  }
  if (!projectId || Boolean(beforeAt) !== Boolean(beforeId)) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  try {
    const page = await readPatrolScanPage(projectId, user, beforeAt ? { createdAt: beforeAt, id: beforeId } : null, date);
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const status = error instanceof AccessDenied ? 403 : 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không tải được lịch sử quét." }, { status });
  }
}
