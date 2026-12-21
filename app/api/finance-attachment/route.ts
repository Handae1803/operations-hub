import { getSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/db";
import { FINANCE_ATTACHMENT_BUCKET, FINANCE_ATTACHMENT_LIMIT, financeAttachmentPrefix, financeAttachmentType, financeAttachmentUrl, spendAttachmentId, type FinanceAttachment } from "@/lib/finance-attachment";
import { hasCode, hasPermission } from "@/lib/permissions";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const projectId = String(body?.projectId || "");
  const spendId = String(body?.spendId || "");
  const name = String(body?.name || "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 180);
  const mime = String(body?.mime || "");
  const size = Number(body?.size);
  if (!hasPermission(user, projectId, "finance.read") || !hasPermission(user, projectId, "spend.write") || !hasCode(user, projectId, "F3")) {
    return NextResponse.json({ error: "Bạn không được tải chứng từ cho dự án này." }, { status: 403 });
  }
  const type = financeAttachmentType(name, mime);
  if (!spendAttachmentId(spendId) || !type || !Number.isSafeInteger(size) || size < 1 || size > FINANCE_ATTACHMENT_LIMIT) {
    return NextResponse.json({ error: "Chỉ nhận PDF, ảnh, Excel hoặc CSV; mỗi tệp tối đa 8 MB." }, { status: 400 });
  }
  const client = supabaseAdmin();
  if (!client) return NextResponse.json({ error: "Chưa kết nối kho chứng từ." }, { status: 503 });
  const key = financeAttachmentPrefix(projectId, user.id, spendId) + crypto.randomUUID() + "." + type.ext;
  const { data, error } = await client.storage.from(FINANCE_ATTACHMENT_BUCKET).createSignedUploadUrl(key);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "Không tạo được lượt tải chứng từ." }, { status: 503 });
  return NextResponse.json({ key, name, url: financeAttachmentUrl(key), signedUrl: data.signedUrl, mime: type.mime });
}

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const key = new URL(request.url).searchParams.get("key") || "";
  const parts = key.split("/");
  if (parts.length !== 4 || !spendAttachmentId(parts[2]) || !/^[a-f0-9]{20}$/.test(parts[1]) || !/^[a-f0-9-]{36}\.(pdf|jpe?g|png|webp|xlsx?|csv)$/.test(parts[3])) {
    return NextResponse.json({ error: "Liên kết chứng từ không hợp lệ." }, { status: 400 });
  }
  const [projectId, , spendId] = parts;
  if (!hasPermission(user, projectId, "finance.read") || !hasPermission(user, projectId, "spend.read")) {
    return NextResponse.json({ error: "Bạn không được xem chứng từ này." }, { status: 403 });
  }
  const client = supabaseAdmin();
  if (!client) return NextResponse.json({ error: "Chưa kết nối kho chứng từ." }, { status: 503 });
  const { data: spend, error: readError } = await client.from("hub_spends").select("attachments").eq("id", spendId).eq("project_id", projectId).neq("status", "Deleted").maybeSingle();
  if (readError || !spend) return NextResponse.json({ error: "Không tìm thấy yêu cầu chi." }, { status: 404 });
  const files = Array.isArray(spend.attachments) ? spend.attachments as FinanceAttachment[] : [];
  if (!files.some((item) => item.key === key)) return NextResponse.json({ error: "Chứng từ chưa thuộc yêu cầu này." }, { status: 404 });
  const { data, error } = await client.storage.from(FINANCE_ATTACHMENT_BUCKET).createSignedUrl(key, 120);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "Không mở được chứng từ." }, { status: 404 });
  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
