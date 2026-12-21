import { NextResponse } from "next/server";
import { PROJECTS } from "@/lib/projects";
import { getSession } from "@/lib/auth";
import { canAccessProject } from "@/lib/permissions";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { projectId?: string } | null;
  const project = PROJECTS.find((item) => item.id === body?.projectId);
  if (!project) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!canAccessProject(user, project.id)) return NextResponse.json({ error: "Không có quyền với dự án này." }, { status: 403 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set("ap_project", project.id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
