import { NextResponse } from "next/server";
import { getSession, isAdmin } from "@/lib/auth";
import { configuredCredentials } from "@/lib/credentials";
import { managedCredential } from "@/lib/managed-accounts";
import { sameOriginRequest } from "@/lib/request-security";
import { revokeSessions } from "@/lib/session-control";

export async function POST(request: Request) {
  const actor = await getSession();
  if (!actor || !isAdmin(actor)) return NextResponse.json({ error: "Không có quyền thu hồi phiên đăng nhập." }, { status: 403 });
  if (!sameOriginRequest(request)) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 });
  if (Number(request.headers.get("content-length") || 0) > 1000) return NextResponse.json({ error: "Dữ liệu quá lớn." }, { status: 413 });
  const body = (await request.json().catch(() => null)) as { userId?: unknown } | null;
  const userId = body?.userId;
  if (typeof userId !== "string" || userId.length > 100 || !userId) return NextResponse.json({ error: "Tài khoản không hợp lệ." }, { status: 400 });
  if (userId === actor.id) return NextResponse.json({ error: "Không thể thu hồi phiên của tài khoản đang quản trị." }, { status: 400 });
  const credential = configuredCredentials().find(item => item.id === userId) ?? await managedCredential("id", userId);
  if (!credential) return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
  try {
    await revokeSessions(credential.id, credential.account, actor.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không thu hồi được phiên đăng nhập." }, { status: 500 });
  }
}
