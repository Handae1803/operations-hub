import { getSession } from "@/lib/auth";
import { forecastAmounts } from "@/lib/cashflow-forecast";
import { buildCashflowWorkbook, cashflowFileName, cashflowMonths, type CashflowCatalogRow } from "@/lib/cashflow-template";
import { approvedAmounts, type CashflowBudgetRow } from "@/lib/cashflow-report";
import { supabaseAdmin } from "@/lib/db";
import { readPages } from "@/lib/paged-query";
import { canAccessProject, hasCode } from "@/lib/permissions";
import { PROJECTS } from "@/lib/projects";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/** Read-only download of the kế hoạch dự thu / dự chi template for one project (finance code F6 or F3). */
export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return fail(401, "Chưa đăng nhập.");
  const params = new URL(request.url).searchParams;
  const projectId = String(params.get("project") || "");
  const project = PROJECTS.find((item) => item.id === projectId);
  if (!project || !canAccessProject(user, projectId)) return fail(403, "Bạn không được xem dự án này.");
  if (!hasCode(user, projectId, "F6") && !hasCode(user, projectId, "F3")) return fail(403, "Bạn chưa có quyền lập ngân sách hoặc yêu cầu chi cho dự án này.");
  const from = String(params.get("from") || "");
  const fromMatch = /^(\d{4})-(\d{2})$/.exec(from);
  const monthsRaw = String(params.get("months") ?? "3") || "3";
  const months = /^\d$/.test(monthsRaw) ? Number(monthsRaw) : NaN;
  if (!fromMatch || Number(fromMatch[1]) < 2020 || Number(fromMatch[1]) > 2100 || Number(fromMatch[2]) < 1 || Number(fromMatch[2]) > 12) return fail(400, "Tháng bắt đầu phải có dạng YYYY-MM.");
  if (!Number.isInteger(months) || months < 1 || months > 6) return fail(400, "Số tháng phải từ 1 đến 6.");
  // eslint-disable-next-line no-control-regex
  const note = String(params.get("note") || "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  const client = supabaseAdmin();
  if (!client) return fail(503, "Chưa nối database.");
  let catalog: CashflowCatalogRow[];
  try {
    catalog = await readPages<CashflowCatalogRow>(async (start, end) => {
      const result = await client.from("hub_catalog").select("*", { count: "exact" }).order("sort_order").order("code").range(start, end);
      return { data: result.data as CashflowCatalogRow[] | null, count: result.count, error: result.error };
    }, "danh mục tài chính");
  } catch {
    return fail(503, "Không đọc được danh mục mã.");
  }
  let budgets: CashflowBudgetRow[];
  try {
    budgets = await readPages<CashflowBudgetRow>(async (start, end) => {
      const result = await client.from("hub_budgets").select("code,status,month,t1,t2,t3,t4,t5,t6,t7,t8,t9,t10,t11,t12", { count: "exact" })
        .eq("project_id", projectId).eq("status", "approved").order("code").range(start, end);
      return { data: result.data as CashflowBudgetRow[] | null, count: result.count, error: result.error };
    }, "ngân sách đã duyệt", 20000);
  } catch {
    return fail(503, "Không đọc được ngân sách đã duyệt.");
  }
  const labels = cashflowMonths(from, months);
  let forecast: Map<string, Array<number | null>> | undefined;
  try {
    const forecastResult = await client.from("hub_cashflow_forecast").select("code,year,month,amount").eq("project_id", projectId);
    if (!forecastResult.error && forecastResult.data?.length) forecast = forecastAmounts(forecastResult.data, from, months);
  } catch { /* bảng chưa tạo hoặc mock test không có bảng này */ }
  const bytes = buildCashflowWorkbook(catalog, {
    projectName: project.name, projectCode: project.code, from, months, note,
    budget: approvedAmounts(budgets, from, months),
    forecast,
  });
  return new NextResponse(new Blob([bytes as BlobPart]), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${cashflowFileName(project.code, labels)}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
