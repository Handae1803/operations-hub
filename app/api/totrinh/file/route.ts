import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/db";
import { FINANCE_ATTACHMENT_BUCKET, FINANCE_ATTACHMENT_LIMIT, financeAttachmentType } from "@/lib/finance-attachment";
import { AccessDenied, hasPermission } from "@/lib/permissions";
import { sameOriginRequest } from "@/lib/request-security";
import { editable } from "@/lib/totrinh";

// Hồ sơ đính kèm của tờ trình: lưu trong kho tệp tài chính, khóa totrinh/<dự án>/<tờ trình>/<uuid>.<đuôi>.
export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^totrinh\/([a-z0-9-]{1,40})\/([0-9a-f-]{36})\/[0-9a-f-]{36}\.[a-z]{2,5}$/;

function storage() {
  const db = supabaseAdmin();
  if (!db) throw new Error("Chưa kết nối cơ sở dữ liệu.");
  return db.storage.from(FINANCE_ATTACHMENT_BUCKET);
}
function fail(error: unknown, fallback: string) {
  if (error instanceof AccessDenied) return NextResponse.json({ error: error.message || "Không có quyền." }, { status: 403 });
  return NextResponse.json({ error: error instanceof Error && error.message ? error.message : fallback }, { status: 400 });
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  if (!sameOriginRequest(request)) return NextResponse.json({ error: "Yêu cầu không cùng nguồn với ứng dụng." }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const projectId = String(form?.get("projectId") || "");
  const id = String(form?.get("id") || "");
  const file = form?.get("file");
  if (!UUID.test(id) || !hasPermission(user, projectId, "totrinh.write")) return NextResponse.json({ error: "Không có quyền đính kèm vào tờ trình này." }, { status: 403 });
  if (!(file instanceof File) || file.size < 1 || file.size > FINANCE_ATTACHMENT_LIMIT) return NextResponse.json({ error: "Chọn tệp tối đa 8 MB." }, { status: 400 });
  const type = financeAttachmentType(file.name, file.type);
  if (!type) return NextResponse.json({ error: "Chỉ nhận PDF, ảnh (JPG, PNG, WEBP), Excel hoặc CSV." }, { status: 400 });
  try {
    await editable(user, projectId, id);
    const key = `totrinh/${projectId}/${id.toLowerCase()}/${crypto.randomUUID()}.${type.ext}`;
    const { error } = await storage().upload(key, await file.arrayBuffer(), { contentType: type.mime, upsert: false });
    if (error) throw new Error("Chưa tải được tệp. Thử lại.");
    return NextResponse.json({ key, name: file.name.slice(0, 160), size: file.size });
  } catch (error) { return fail(error, "Chưa tải được tệp."); }
}

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const key = params.get("key") || "";
  const match = KEY.exec(key);
  if (!match || !hasPermission(user, match[1], "totrinh.read")) return new Response("Không có quyền mở tệp", { status: 403 });
  const inline = params.get("inline") === "1" && /\.(jpg|jpeg|png|webp|pdf)$/i.test(key);
  const { data, error } = await storage().createSignedUrl(key, 60, { download: !inline });
  if (error || !data) return new Response("Tệp không còn tồn tại", { status: 404 });
  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function DELETE(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  if (!sameOriginRequest(request)) return NextResponse.json({ error: "Yêu cầu không cùng nguồn với ứng dụng." }, { status: 403 });
  const key = new URL(request.url).searchParams.get("key") || "";
  const match = KEY.exec(key);
  if (!match) return NextResponse.json({ error: "Tệp không hợp lệ." }, { status: 400 });
  try {
    await editable(user, match[1], match[2]);
    const { error } = await storage().remove([key]);
    if (error) throw new Error("Chưa xóa được tệp.");
    return NextResponse.json({ ok: true });
  } catch (error) { return fail(error, "Chưa xóa được tệp."); }
}
