import { NextResponse } from "next/server";
import { authenticateSession, demoUsers, tokenFor } from "@/lib/auth";
import { SESSION_COOKIE, SESSION_TTL, verifySession } from "@/lib/session";
import { requiresFirstLogin } from "@/lib/first-login";
import { clearLoginAttempts, reserveLogin } from "@/lib/login-limit";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { account?: string; password?: string; demo?: boolean } | null;
  if (!body || typeof body.account !== "string" || (body.password !== undefined && typeof body.password !== "string") || body.account.length > 200 || (body.password?.length || 0) > 1024) {
    return NextResponse.json({ error: "Thông tin đăng nhập không hợp lệ." }, { status: 400 });
  }
  const attempt = reserveLogin(body.account);
  if (!attempt.allowed) return NextResponse.json({ error: "Đã thử quá nhiều lần. Vui lòng thử lại sau." }, { status: 429, headers: { "Retry-After": String(attempt.retryAfter) } });
  const demo = body.demo === true ? demoUsers().find(item => item.account === body.account) : null;
  const token = body.demo === true ? (demo ? await tokenFor(demo) : null) : await authenticateSession(body.account, body.password || "");
  if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const subject = verifySession(token)?.sub;
  if (!demo && subject && await requiresFirstLogin(subject)) {
    return NextResponse.json({ error: "Hãy xác nhận email và đặt mật khẩu mới trong mục Đăng nhập lần đầu." }, { status: 428 });
  }
  clearLoginAttempts(body.account);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL,
  });
  response.cookies.set("ap_hub_user", "", { path: "/", maxAge: 0 });
  return response;
}
