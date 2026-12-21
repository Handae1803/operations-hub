import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { sameOriginRequest } from "./lib/request-security";
import { safeReturn } from "./lib/return-path";

export function middleware(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const session = request.cookies.get("ap_hub_session")?.value;
  const { pathname } = request.nextUrl;
  const isLogin = pathname === "/login";
  // The cloud function verifies CRON_SECRET itself; a browser session is not used.
  const isPublicApi = pathname === "/api/login" || pathname === "/api/login/first"
    || pathname === "/api/onoff/notify"; // pg_cron gọi kèm ONOFF_NOTIFY_SECRET, route tự kiểm tra.
  // The login page needs its fonts too (globals.css loads them from /fonts).
  const isPublicLogo = (["/brand/wallpaper.svg", "/brand/logo.svg", "/brand/logo-dark.svg", "/brand/wallpaper.svg", "/i18n/translator.js", "/i18n/dict.json", "/workspace-fonts.css"].includes(pathname) || /^\/fonts\/be-vietnam-pro-[4-7]00\.woff2$/.test(pathname) || pathname === "/icon.svg") && ["GET", "HEAD"].includes(request.method);
  const withId = (response: NextResponse) => {
    response.headers.set("x-request-id", requestId);
    return response;
  };
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !sameOriginRequest(request)) {
    return withId(NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ.", requestId }, { status: 403 }));
  }
  const headers = new Headers(request.headers);
  headers.set("x-hub-path", pathname + request.nextUrl.search);
  if (!session && !isLogin && !isPublicApi && !isPublicLogo) {
    if (pathname.startsWith("/api/")) return withId(NextResponse.json({ error: "Chưa đăng nhập", requestId }, { status: 401 }));
    const login = new URL("/login", request.url);
    const next = safeReturn(pathname + request.nextUrl.search);
    if (next) login.searchParams.set("next", next);
    return withId(NextResponse.redirect(login));
  }
  // Presence here is only a routing hint. getSession verifies signature and expiry
  // in each server page/API. Never refresh an unverified token or loop on /login.
  const response = NextResponse.next({ request: { headers } });
  const cache = staticCache(pathname, request.nextUrl.searchParams.has("v"));
  if (cache) response.headers.set("Cache-Control", cache);
  return withId(response);
}

const STATIC_FILE = /\.(?:css|js|json|html|woff2|png|jpe?g|webp|svg|ico)$/;

/**
 * Cache rules for files in /public. Without them every visit re-checks each file
 * (one round trip per file) before the embedded modules can start.
 * - "?v=…" or a content hash in the name: the URL changes whenever the file does.
 * - Fonts and logos: content fixed; a shorter window keeps a replaced file from sticking.
 */
function staticCache(pathname: string, versioned: boolean) {
  if (pathname.startsWith("/api/") || !STATIC_FILE.test(pathname)) return "";
  if (versioned || /^\/m3\/assets\/[a-f0-9]{16}\.js$/.test(pathname)) return "public, max-age=31536000, immutable";
  if (pathname.startsWith("/fonts/")) return "public, max-age=2592000";
  if (/^\/(?:demo-property-[a-z-]+\.(?:png|jpg)|images\/)/.test(pathname)) return "public, max-age=86400, stale-while-revalidate=604800";
  return "";
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
