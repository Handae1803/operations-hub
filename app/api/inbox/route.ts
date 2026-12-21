import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { sameOriginRequest } from "@/lib/request-security";
import { contacts, counts, listNotices, listThreads, readNotices, readThread, sendMessage } from "@/lib/inbox";

export const dynamic = "force-dynamic";

function failure(error: unknown) {
  return NextResponse.json({ error: error instanceof Error ? error.message : "Không xử lý được hộp thư." }, { status: 400 });
}

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  try {
    const view = params.get("view") || "counts";
    if (view === "counts") return NextResponse.json(await counts(user));
    if (view === "thread") return NextResponse.json({ messages: await readThread(user, params.get("with") || "") });
    const [notices, threads, people, unread] = await Promise.all([listNotices(user), listThreads(user), contacts(user), counts(user)]);
    return NextResponse.json({ me: user.name, notices, threads, people, unread });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  if (!sameOriginRequest(request)) return NextResponse.json({ error: "Yêu cầu không cùng nguồn với ứng dụng." }, { status: 403 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  try {
    if (body?.action === "read") { await readNotices(user, body.ids); return NextResponse.json({ ok: true }); }
    if (body?.action === "send") return NextResponse.json({ message: await sendMessage(user, body.to, body.body) });
    return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  } catch (error) { return failure(error); }
}
