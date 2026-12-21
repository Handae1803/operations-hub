import { NextResponse } from "next/server";
import { getSession, isAdmin } from "@/lib/auth";
import { managedCredentials } from "@/lib/managed-accounts";
import { configuredCredentials } from "@/lib/credentials";
import { supabaseAdmin } from "@/lib/db";
import { validRoleLevel } from "@/lib/role-levels";
import { sameOriginRequest } from "@/lib/request-security";

export async function PATCH(request: Request) {
  const actor = await getSession();
  if (!actor || !isAdmin(actor)) return NextResponse.json({ error: "Chỉ ADMIN được gán vai trò." }, { status: 403 });
  if (!sameOriginRequest(request)) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 });
  const raw = await request.text();
  if (raw.length > 2000) return NextResponse.json({ error: "Dữ liệu quá lớn." }, { status: 413 });
  let body: { userId?: unknown; roleLevel?: unknown; version?: unknown };
  try { body = JSON.parse(raw); if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error(); }
  catch { return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 }); }
  if (typeof body.userId !== "string" || !validRoleLevel(body.roleLevel) || !(body.version === null || typeof body.version === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.version))) return NextResponse.json({ error: "Kiểm tra lại tài khoản, cấp vai trò và phiên bản." }, { status: 400 });
  if (body.userId === actor.id && body.roleLevel !== "ADMIN") return NextResponse.json({ error: "Bạn không thể tự hạ cấp vai trò của mình." }, { status: 400 });
  const db = supabaseAdmin();
  if (!db) return NextResponse.json({ error: "Chưa nối cơ sở dữ liệu." }, { status: 503 });
  // Validate target server-side; no account details or permission grants from the request are trusted.
  const users = [...configuredCredentials(), ...await managedCredentials()];
  if (!users.some(user => user.id === body.userId)) return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
  const { data, error } = await db.rpc("hub_set_role_level", { p_user_id: body.userId, p_role_level: body.roleLevel, p_actor_id: actor.id, p_expected_version: body.version });
  if (error) return NextResponse.json({ error: "Không lưu được vai trò. Chưa thay đổi dữ liệu." }, { status: 500 });
  if (data?.forbidden) return NextResponse.json({ error: "Bạn không còn là ADMIN. Đăng nhập lại để kiểm tra quyền hiện tại." }, { status: 403 });
  if (data?.conflict) return NextResponse.json({ error: "Vai trò đã được sửa ở nơi khác. Tải lại trang rồi kiểm tra trước khi lưu." }, { status: 409 });
  if (!data?.ok) return NextResponse.json({ error: "Chưa xác nhận được kết quả lưu vai trò." }, { status: 500 });
  return NextResponse.json({ ok: true, unchanged: !!data.unchanged });
}
