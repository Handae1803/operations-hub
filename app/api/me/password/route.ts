import { NextResponse } from "next/server";
import { getSession, tokenFor } from "@/lib/auth";
import { checkPassword, hashPassword } from "@/lib/credentials";
import { passwordAccount, replaceAccountPassword } from "@/lib/account-passwords";
import { supabaseAdmin } from "@/lib/db";
import { clearLoginAttempts, reserveLogin } from "@/lib/login-limit";
import { sameOriginRequest } from "@/lib/request-security";
import { SESSION_COOKIE, SESSION_TTL } from "@/lib/session";

// Người dùng tự đổi mật khẩu của mình: phải nhập đúng mật khẩu hiện tại. Đổi xong, các phiên đăng nhập khác bị đăng xuất.
export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  if (!sameOriginRequest(request)) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 });
  if (Number(request.headers.get("content-length") || 0) > 4000) return NextResponse.json({ error: "Dữ liệu quá lớn." }, { status: 413 });
  const body = (await request.json().catch(() => null)) as { current?: unknown; next?: unknown } | null;
  if (typeof body?.current !== "string" || typeof body?.next !== "string" || body.current.length > 1024 || body.next.length > 1024) return NextResponse.json({ error: "Nhập mật khẩu hiện tại và mật khẩu mới." }, { status: 400 });
  const limitKey = `password:${user.id}`;
  const attempt = reserveLogin(limitKey);
  if (!attempt.allowed) return NextResponse.json({ error: "Đã thử quá nhiều lần. Vui lòng thử lại sau." }, { status: 429, headers: { "Retry-After": String(attempt.retryAfter) } });
  const account = await passwordAccount(user.id);
  if (!account?.credential.active) return NextResponse.json({ error: "Tài khoản không dùng mật khẩu hoặc không còn hoạt động." }, { status: 403 });
  if (!(await checkPassword(body.current, account.credential.passwordHash))) return NextResponse.json({ error: "Mật khẩu hiện tại không đúng." }, { status: 400 });
  if (body.next === body.current) return NextResponse.json({ error: "Mật khẩu mới cần khác mật khẩu hiện tại." }, { status: 400 });
  let passwordHash: string;
  try { passwordHash = await hashPassword(body.next); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Mật khẩu không hợp lệ." }, { status: 400 }); }
  const result = await replaceAccountPassword(account, passwordHash, user.id);
  if (result !== "saved") return NextResponse.json({ error: "Không đổi được mật khẩu. Tải lại trang rồi thử lại." }, { status: result === "conflict" ? 409 : 503 });
  clearLoginAttempts(limitKey);
  await supabaseAdmin()?.from("hub_events").insert({ id: crypto.randomUUID(), project_id: user.grants[0]?.projectId || "hub", module_id: "admin", at: new Date().toISOString(), actor_id: user.id, name: user.name, title: "Tự đổi mật khẩu", detail: user.account });
  const response = NextResponse.json({ ok: true });
  const token = await tokenFor(user, passwordHash).catch(() => null);
  if (!token) return NextResponse.json({ error: "Mật khẩu đã được cập nhật. Hãy đăng nhập lại." }, { status: 401 });
  response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: SESSION_TTL });
  return response;
}
