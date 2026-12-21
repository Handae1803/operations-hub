import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { AccessDenied } from "@/lib/permissions";
import { confirmBackfill, createFault, readKpi, readOps, submitRun, updateFault } from "@/lib/onoff-ops";
import type { FaultAction } from "@/lib/onoff-ops-shared";
import { readRecipients, saveRecipients } from "@/lib/onoff-mail";

export const dynamic = "force-dynamic";

function failure(error: unknown) {
  const message = error instanceof SyntaxError ? "Không đọc được dữ liệu gửi lên." : error instanceof Error ? error.message : "Không thực hiện được thao tác.";
  return NextResponse.json({ error: message }, { status: error instanceof AccessDenied ? 403 : /người khác|đã có người gửi/.test(message) ? 409 : 400 });
}

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const project = params.get("project") || "";
  try {
    if (params.has("mail")) return NextResponse.json(await readRecipients(user, project), { headers: { "Cache-Control": "private, no-store" } });
    if (params.has("kpi")) return NextResponse.json({ kpi: await readKpi(user, project, params.get("kpi") || "") }, { headers: { "Cache-Control": "private, no-store" } });
    return NextResponse.json(await readOps(user, project), { headers: { "Cache-Control": "private, no-store" } });
  }
  catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  try {
    const raw = await request.text();
    if (raw.length > 300000) throw new Error("Dữ liệu quá lớn.");
    const body = JSON.parse(raw) as Record<string, unknown>;
    const project = typeof body.projectId === "string" ? body.projectId : "";
    if (body.action === "mail.save") return NextResponse.json(await saveRecipients(user, project, body.recipients), { headers: { "Cache-Control": "private, no-store" } });
    let result: unknown = null;
    if (body.action === "run") result = await submitRun(user, project, String(body.round || ""), String(body.date || ""), body.results, body.note, body.bulkOk, body.backfill);
    else if (body.action === "run.confirm") result = await confirmBackfill(user, project, String(body.id || ""));
    else if (body.action === "fault.create") result = await createFault(user, project, (body.fault || {}) as Record<string, unknown>);
    else if (body.action === "fault.update") result = await updateFault(user, project, String(body.id || ""), String(body.op || "") as FaultAction, (body.input || {}) as Record<string, unknown>, String(body.updatedAt || ""));
    else throw new Error("Thao tác không hợp lệ.");
    return NextResponse.json({ result, state: await readOps(user, project) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return failure(error); }
}
