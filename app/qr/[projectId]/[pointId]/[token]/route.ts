import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/db";
import { canOpenModule } from "@/lib/permissions";

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string; pointId: string; token: string }> }) {
  const { projectId, pointId, token } = await params;
  const url = new URL(request.url);
  const user = await getSession();
  if (!user) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(url.pathname)}`, url));
  if (!canOpenModule(user, "patrol-field", projectId)) return new Response("Không có quyền với dự án này.", { status: 403 });
  const db = supabaseAdmin();
  if (!db) return new Response("Chưa nối cơ sở dữ liệu.", { status: 503 });
  const { data, error } = await db.from("hub_points").select("id").eq("id", pointId).eq("project_id", projectId).eq("qr_token", token).eq("active", true).maybeSingle();
  if (error) return new Response("Không kiểm tra được mã QR.", { status: 503 });
  if (!data) return new Response("Mã QR không đúng hoặc điểm đã ngưng.", { status: 404 });
  // Mở tem bằng camera điện thoại hoặc link đã lưu không ghi lượt quét: chỉ mở màn quét,
  // người quét phải bấm "Quét mã QR" trong app và chụp ảnh tại chỗ.
  const destination = new URL("/m/patrol-field", url);
  destination.searchParams.set("tab", "quet");
  destination.searchParams.set("from", "qr");
  const response = NextResponse.redirect(destination);
  response.cookies.set("ap_project", projectId, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "same-origin");
  return response;
}
