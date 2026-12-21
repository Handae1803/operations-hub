import { getSession } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/db";
import { requireModule, AccessDenied } from "@/lib/permissions";
import { sameOriginRequest } from "@/lib/request-security";
import { SCAN_FLAG_LABELS } from "@/lib/patrol-time";

export const dynamic = "force-dynamic";

type RequestBody = { projectId?: string; date?: string; shift?: string; pointIds?: string[] };
const ID = /^[A-Za-z0-9_-]{1,128}$/;
function cell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return Response.json({ error: "Chưa đăng nhập." }, { status: 401 });
  if (!sameOriginRequest(request)) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 });
  const body = await request.json().catch(() => null) as RequestBody | null;
  const projectId = body?.projectId || "";
  const date = body?.date || "";
  const shift = body?.shift || "";
  const pointIds = body?.pointIds;
  try { requireModule(user, "patrol-admin", projectId); }
  catch (error) { return Response.json({ error: error instanceof AccessDenied ? error.message : "Không có quyền." }, { status: 403 }); }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date || !ID.test(shift) || !Array.isArray(pointIds) || pointIds.length > 1000 || !pointIds.every(id => typeof id === "string" && ID.test(id))) {
    return Response.json({ error: "Phạm vi xuất không hợp lệ." }, { status: 400 });
  }
  const ids = [...new Set(pointIds)];
  const db = supabaseAdmin();
  if (!db) return Response.json({ error: "Chưa kết nối cơ sở dữ liệu." }, { status: 503 });
  if (ids.length) {
    const { data, error } = await db.from("hub_points").select("id").eq("project_id", projectId).in("id", ids).limit(1000);
    if (error || (data || []).length !== ids.length) return Response.json({ error: "Danh sách điểm không thuộc dự án." }, { status: 400 });
  }
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const format = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });
      controller.enqueue(encoder.encode("\uFEFF" + ["Điểm", "Ca", "Ngày nghiệp vụ", "Giờ quét", "Thời gian nhận", "Người gửi", "Cách ghi", "Lý do thủ công", "Ghi chú", "Ảnh", "Tính vào độ phủ", "Cảnh báo"].map(cell).join(",") + "\r\n"));
      if (!ids.length) { controller.close(); return; }
      let before: { createdAt: string; id: string } | null = null;
      try {
        for (;;) {
          const base = db.from("hub_scans").select("id,point_code,shift,business_date,created_at,scanned_at,created_name,scan_method,manual_reason,note,photo_key,valid,flags")
            .eq("project_id", projectId).eq("business_date", date).eq("shift", shift).in("point_id", ids);
          let query = base;
          if (before) query = query.or(`created_at.lt.${before.createdAt},and(created_at.eq.${before.createdAt},id.lt.${before.id})`);
          const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1000);
          if (error) throw new Error("Không đọc được lượt quét để xuất.");
          const rows = data || [];
          if (!rows.length) break;
          const lines = rows.map(row => [String(row.point_code || ""), String(row.shift || ""), String(row.business_date || "").split("-").reverse().join("/"), format.format(new Date(row.scanned_at || row.created_at)), format.format(new Date(row.created_at)), String(row.created_name || ""), row.scan_method === "qr" ? "QR" : "Thủ công", String(row.manual_reason || ""), String(row.note || ""), row.photo_key ? "Có" : "Không", row.valid === false ? "Không" : "Có", (Array.isArray(row.flags) ? row.flags : []).map(flag => SCAN_FLAG_LABELS[String(flag)] || String(flag)).join("; ")].map(cell).join(","));
          controller.enqueue(encoder.encode(lines.join("\r\n") + "\r\n"));
          if (rows.length < 1000) break;
          const last = rows[rows.length - 1];
          before = { createdAt: String(last.created_at), id: String(last.id) };
        }
        controller.close();
      } catch (error) { controller.error(error); }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "private, no-store" } });
}
