import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/db";
import { AccessDenied } from "@/lib/permissions";
import { readPatrolProgressRemote } from "@/lib/work-remote";

export const dynamic = "force-dynamic";

// Tiến độ ca cho màn quét: điểm nào đã quét, điểm nào còn thiếu.
export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const projectId = params.get("projectId") || "";
  if (!projectId || !supabaseAdmin()) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  try {
    const result = await readPatrolProgressRemote(projectId, user, params.get("date") || "", params.get("shift") || "");
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không tải được tiến độ ca." }, { status: error instanceof AccessDenied ? 403 : 400 });
  }
}
