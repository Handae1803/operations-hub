import { getSession } from "@/lib/auth";
import { AccessDenied, projectsFor, selectProject } from "@/lib/permissions";
import { taskCall } from "@/lib/tasks";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ success: false, error: "Chưa đăng nhập" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { fn?: string; args?: unknown[]; project?: string } | null;
  const name = String(body?.fn || "");
  if (!name) return NextResponse.json({ success: false, error: "Thiếu hàm" }, { status: 400 });
  // Bảng việc xem mọi dự án: lệnh trên một việc gửi kèm dự án của việc đó; phải là dự án người này được vào.
  const jar = await cookies();
  const asked = typeof body?.project === "string" && body.project ? body.project : "";
  if (asked && !projectsFor(user).some((item) => item.id === asked)) return NextResponse.json({ success: false, error: "Bạn không có quyền ở dự án này." }, { status: 403 });
  const project = selectProject(user, asked || jar.get("ap_project")?.value);
  if (!project) return NextResponse.json({ success: false, error: "Chưa được cấp dự án" }, { status: 403 });
  try {
    return NextResponse.json(await taskCall(name, Array.isArray(body?.args) ? body.args : [], user, project.id));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không đọc được việc";
    return NextResponse.json({ success: false, error: message }, { status: error instanceof AccessDenied ? 403 : 400 });
  }
}
