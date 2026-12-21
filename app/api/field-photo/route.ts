import { getSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/db";
import { imageKind, PHOTO_LIMIT, photoKeyFor } from "@/lib/field-photo";
import { canAccessProject, canScanPatrol } from "@/lib/permissions";
import { jpegTakenAt, photoTooOld } from "@/lib/photo-exif";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const form = await request.formData().catch(() => null);
  const projectId = String(form?.get("projectId") || "");
  const file = form?.get("file");
  if (!projectId || !(file instanceof File)) return NextResponse.json({ error: "Thiếu ảnh hoặc tòa." }, { status: 400 });
  if (!canAccessProject(user, projectId) || !canScanPatrol(user, projectId, "field.submit")) {
    return NextResponse.json({ error: "Bạn không được gửi ảnh hiện trường ở tòa này." }, { status: 403 });
  }
  if (file.size <= 0 || file.size > PHOTO_LIMIT) return NextResponse.json({ error: "Ảnh cần nhỏ hơn 5 MB." }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = imageKind(bytes);
  if (!image) return NextResponse.json({ error: "Chỉ nhận ảnh JPEG, PNG hoặc WebP." }, { status: 400 });
  // Ảnh phải chụp tại chỗ: so giờ chụp ghi trong ảnh với lúc quét (gửi kèm từ máy, kể cả lượt giữ khi mất mạng).
  const capturedRaw = Number(form?.get("capturedAt") || 0);
  const capturedAt = Number.isFinite(capturedRaw) && capturedRaw >= Date.now() - 24 * 60 * 60 * 1000 && capturedRaw <= Date.now() + 5 * 60 * 1000 ? new Date(capturedRaw) : new Date();
  // Ảnh đã thu nhỏ trên máy không còn EXIF: máy gửi kèm giờ chụp đọc từ ảnh gốc.
  const takenRaw = Number(form?.get("takenAt") || 0);
  const takenAt = (image.ext === "jpg" ? jpegTakenAt(bytes) : null) || (Number.isFinite(takenRaw) && takenRaw > 0 ? new Date(takenRaw) : null);
  if (photoTooOld(takenAt, capturedAt)) {
    return NextResponse.json({ error: "Ảnh phải chụp ngay tại điểm bằng camera, không lấy ảnh cũ trong thư viện." }, { status: 400 });
  }
  const db = supabaseAdmin();
  if (!db) return NextResponse.json({ error: "Chưa nối kho ảnh." }, { status: 400 });
  const key = `${projectId}/${crypto.randomUUID()}.${image.ext}`;
  const { error } = await db.storage.from("field-photos").upload(key, bytes, { contentType: image.mime, upsert: false });
  if (error) return NextResponse.json({ error: "Không lưu được ảnh." }, { status: 400 });
  return NextResponse.json({ ok: true, key });
}

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const key = new URL(request.url).searchParams.get("key") || "";
  const projectId = key.split("/")[0] || "";
  if (!photoKeyFor(projectId, key) || !canAccessProject(user, projectId) || !canScanPatrol(user, projectId, "field.read")) {
    return NextResponse.json({ error: "Không mở được ảnh này." }, { status: 403 });
  }
  const db = supabaseAdmin();
  if (!db) return NextResponse.json({ error: "Chưa nối kho ảnh." }, { status: 400 });
  const { data, error } = await db.storage.from("field-photos").createSignedUrl(key, 120);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "Ảnh không còn trong kho." }, { status: 404 });
  return NextResponse.json({ url: data.signedUrl });
}
