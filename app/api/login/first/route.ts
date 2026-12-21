import { after, NextResponse } from "next/server";
import { completeFirstLogin, firstLoginMailConfigured, normalizeFirstLoginEmail, sendFirstLoginChallenge, verifyFirstLogin } from "@/lib/first-login";
import { reserveLogin } from "@/lib/login-limit";
import { sameOriginRequest } from "@/lib/request-security";
import { SESSION_COOKIE, SESSION_TTL } from "@/lib/session";

export const maxDuration = 20;
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status });

export async function POST(request: Request) {
  if (!sameOriginRequest(request)) return error("Yêu cầu không hợp lệ.", 403);
  if (Number(request.headers.get("content-length") || 0) > 7000) return error("Dữ liệu quá lớn.", 413);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const email = normalizeFirstLoginEmail(body?.email);
  const action = body?.action;
  if (!email || (action !== "send" && action !== "verify" && action !== "set-password")) {
    return error("Nhập địa chỉ email đã đăng ký.", 400);
  }
  if (!firstLoginMailConfigured()) return error("Chưa bật gửi email đăng nhập lần đầu. Vui lòng liên hệ quản trị viên.", 503);
  const limit = reserveLogin(`first-login:${action}:${email}`);
  if (!limit.allowed) return NextResponse.json({ error: "Đã thử quá nhiều lần. Vui lòng thử lại sau." }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });

  if (action === "send") {
    after(async () => {
      try { await sendFirstLoginChallenge(email); }
      catch { console.error("First-login email was not sent."); }
    });
    return NextResponse.json({ ok: true }, { status: 202 });
  }
  try {
    if (action === "verify") {
      const password = body?.temporaryPassword;
      const code = body?.code;
      if (typeof password !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(password) ||
          typeof code !== "string" || !/^\d{6}$/.test(code)) return error("Kiểm tra mật khẩu tạm thời và mã xác nhận.", 400);
      const grant = await verifyFirstLogin(email, password, code);
      if (!grant) return error("Thông tin xác nhận chưa đúng hoặc đã hết hạn. Bạn có thể yêu cầu gửi lại.", 400);
      return NextResponse.json({ grant }, { headers: { "Cache-Control": "no-store" } });
    }
    const { grant, password, confirmation } = body ?? {};
    if (typeof grant !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(grant)) return error("Phiên xác nhận không hợp lệ.", 400);
    if (typeof password !== "string" || password.length < 12 || password.length > 1024 || password !== confirmation) {
      return error("Nhập mật khẩu mới từ 12 ký tự và xác nhận đúng mật khẩu đó.", 400);
    }
    const token = await completeFirstLogin(email, grant, password);
    if (!token) return error("Phiên xác nhận đã hết hạn hoặc tài khoản đã đổi mật khẩu. Quay lại đăng nhập hoặc yêu cầu gửi lại.", 409);
    const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: SESSION_TTL });
    return response;
  } catch {
    return error("Chưa hoàn tất được đăng nhập lần đầu. Vui lòng thử lại.", 503);
  }
}
