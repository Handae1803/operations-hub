import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";

export async function POST(request: Request) {
  const body = request.headers.get("content-type")?.includes("application/json")
    ? (await request.json().catch(() => null)) as { keepBuilding?: boolean } | null
    : null;
  const response = NextResponse.json({ ok: true });
  response.cookies.set("ap_hub_user", "", { httpOnly: true, path: "/", maxAge: 0 });
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
  if (body?.keepBuilding !== true) response.cookies.set("ap_project", "", { path: "/", maxAge: 0 });
  return response;
}
