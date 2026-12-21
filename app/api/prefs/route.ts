import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canAccessProject } from "@/lib/permissions";
import { debtFeeValue, debtMonthValue, writeDebtFilters, writeNavCollapsed } from "@/lib/prefs";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { kind?: string; collapsed?: unknown; projectId?: unknown; month?: unknown; fee?: unknown } | null;
  if (!body) return NextResponse.json({ error: "Thiếu nội dung." }, { status: 400 });
  try {
    if (body.kind === "nav") {
      if (typeof body.collapsed !== "boolean") return NextResponse.json({ error: "Thiếu trạng thái menu." }, { status: 400 });
      await writeNavCollapsed(user.id, body.collapsed);
      return NextResponse.json({ ok: true });
    }
    if (body.kind === "debt") {
      const projectId = String(body.projectId || "");
      if (!canAccessProject(user, projectId)) return NextResponse.json({ error: "Không có quyền với dự án này." }, { status: 403 });
      await writeDebtFilters(user.id, projectId, debtMonthValue(body.month), debtFeeValue(body.fee));
      return NextResponse.json({ ok: true });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Chưa lưu được.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
  return NextResponse.json({ error: "Không rõ mục cần nhớ." }, { status: 400 });
}
