import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { AccessDenied, hasPermission } from "@/lib/permissions";
import { sameOriginRequest } from "@/lib/request-security";
import { budgetLines, canCreateTotrinh, createTotrinh, deleteTotrinh, getProfile, getTotrinh, listTotrinh, reviewTotrinh, saveProfile, updateTotrinh, withdrawTotrinh } from "@/lib/totrinh";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "Không xử lý được tờ trình.";
  const status = error instanceof AccessDenied ? 403 : /Chưa kết nối cơ sở dữ liệu|Không tải được|Không đọc được|Không cấp được/.test(message) ? 503 : /Không tìm thấy/.test(message) ? 404 : /vừa được .* sửa/.test(message) ? 409 : 400;
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const projectId = params.get("projectId") || "";
  if (!hasPermission(user, projectId, "totrinh.read")) return NextResponse.json({ error: "Không có quyền xem tờ trình của dự án này." }, { status: 403 });
  const id = params.get("id");
  if (id && !UUID.test(id)) return NextResponse.json({ error: "Mã tờ trình không hợp lệ." }, { status: 400 });
  try {
    if (id) return NextResponse.json({ item: await getTotrinh(user, projectId, id) });
    const budget = params.get("budget");
    if (budget) return NextResponse.json({ lines: await budgetLines(user, projectId, budget) });
    const [items, profile] = await Promise.all([listTotrinh(user, projectId), getProfile(user, projectId)]);
    return NextResponse.json({ items, profile });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  if (!sameOriginRequest(request)) return NextResponse.json({ error: "Yêu cầu không cùng nguồn với ứng dụng." }, { status: 403 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const projectId = typeof body?.projectId === "string" ? body.projectId : "";
  const action = typeof body?.action === "string" ? body.action : "";
  const id = typeof body?.id === "string" ? body.id : "";
  if (!projectId || !["create", "update", "delete", "profile", "review", "withdraw"].includes(action)) return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  if (action === "profile") {
    try { return NextResponse.json({ profile: await saveProfile(user, projectId, body?.profile) }); }
    catch (error) { return failure(error); }
  }
  if (action !== "create" && !UUID.test(id)) return NextResponse.json({ error: "Mã tờ trình không hợp lệ." }, { status: 400 });
  // Duyệt và xóa theo quyền tài chính (F4 / F7), không cần quyền lập tờ trình.
  if (action === "review" || action === "delete") {
    try {
      if (action === "review") return NextResponse.json({ item: await reviewTotrinh(user, projectId, id, body?.decision, body?.note) });
      await deleteTotrinh(user, projectId, id);
      return NextResponse.json({ ok: true });
    } catch (error) { return failure(error); }
  }
  if (!canCreateTotrinh(user, projectId)) return NextResponse.json({ error: "Bạn không có quyền lập tờ trình ở dự án này (cần quyền tạo ngân sách, mã F3)." }, { status: 403 });
  try {
    if (action === "create") return NextResponse.json({ item: await createTotrinh(user, projectId, body?.formCode, body?.data, body?.urgent === true) });
    if (action === "update") {
      const expected = typeof body?.updatedAt === "string" ? body.updatedAt : undefined;
      return NextResponse.json({ item: await updateTotrinh(user, projectId, id, body?.data, body?.status, expected) });
    }
    return NextResponse.json({ item: await withdrawTotrinh(user, projectId, id) });
  } catch (error) { return failure(error); }
}
