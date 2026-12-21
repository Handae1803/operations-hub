import { getSession } from "@/lib/auth";
import { parseCashflowForecastWorkbook } from "@/lib/cashflow-forecast";
import { supabaseAdmin } from "@/lib/db";
import { canAccessProject, hasCode } from "@/lib/permissions";
import { PROJECTS } from "@/lib/projects";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

function sameName(a: string, b: string) {
  return a.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase()
    === b.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Upload a filled dự thu / dự chi workbook and store the yellow Dự kiến cells (F3 write only). */
export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return fail(401, "Chưa đăng nhập.");
  const params = new URL(request.url).searchParams;
  const projectId = String(params.get("project") || "");
  const project = PROJECTS.find((item) => item.id === projectId);
  if (!project || !canAccessProject(user, projectId)) return fail(403, "Bạn không được sửa dự án này.");
  if (!hasCode(user, projectId, "F3")) return fail(403, "Bạn chưa có quyền nhập ngân sách hoặc chi tiêu cho dự án này.");

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail(400, "Chọn file Excel đã điền.");
  if (file.size <= 0 || file.size > 12 * 1024 * 1024) return fail(400, "File Excel phải dưới 12 MB.");
  const name = file.name || "";
  if (!/\.xlsx$/i.test(name)) return fail(400, "Chỉ nhận file .xlsx.");

  let parsed;
  try {
    parsed = parseCashflowForecastWorkbook(new Uint8Array(await file.arrayBuffer()));
  } catch (reason) {
    return fail(400, reason instanceof Error ? reason.message : "Không đọc được file Excel.");
  }
  if (parsed.projectName && !sameName(parsed.projectName, project.name) && !sameName(parsed.projectName, project.code)) {
    return fail(400, `File thuộc dự án “${parsed.projectName}”, khác dự án đang mở “${project.name}”.`);
  }

  const client = supabaseAdmin();
  if (!client) return fail(503, "Chưa nối database.");

  // Every month printed on row 4 of the workbook replaces that month’s prior forecast (empty yellow cells clear old numbers).
  const months = [...new Set(parsed.labels.map((label) => {
    const match = /^T(\d{2})\/(\d{4})$/.exec(label);
    return match ? { year: Number(match[2]), month: Number(match[1]) } : null;
  }).filter((item): item is { year: number; month: number } => !!item))];
  if (!months.length) return fail(400, "Không đọc được tháng trong file để ghi đè số dự kiến.");

  const rows = parsed.amounts.map((item) => ({
    year: item.year,
    month: item.month,
    code: item.code,
    amount: item.amount,
    updated_at: new Date().toISOString(),
    updated_by: user.id || "",
  }));

  const { data, error } = await client.rpc("hub_replace_cashflow_forecast", {
    p_project_id: projectId,
    p_months: months,
    p_rows: rows,
  });
  if (error) {
    if (/hub_replace_cashflow_forecast|hub_cashflow_forecast|schema cache|does not exist/i.test(error.message)) {
      return fail(503, "Chưa cài hàm ghi số dự kiến trên database. Chạy migration hub_replace_cashflow_forecast rồi thử lại.");
    }
    return fail(503, "Không lưu được số dự kiến.");
  }
  if (!data || (data as { ok?: boolean }).ok === false) return fail(503, "Không lưu được số dự kiến.");

  return NextResponse.json({
    ok: true,
    project: project.name,
    labels: parsed.labels,
    codes: new Set(parsed.amounts.map((item) => item.code)).size,
    cells: parsed.amounts.length,
  }, { headers: { "Cache-Control": "no-store" } });
}
