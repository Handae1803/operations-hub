import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { AccessDenied } from "@/lib/permissions";
import { approveList, confirmTimer, discardDraft, readOnOff, returnList, saveDraft, submitList, type ApprovalLevel } from "@/lib/onoff";
import { ONOFF_ROUNDS, ONOFF_STANDARD, timerRows } from "@/lib/onoff-shared";
import { PROJECTS } from "@/lib/projects";

export const dynamic = "force-dynamic";

function failure(error: unknown) {
  const message = error instanceof SyntaxError ? "Không đọc được dữ liệu gửi lên. Vui lòng thử lại." : error instanceof Error ? error.message : "Không thực hiện được thao tác.";
  return NextResponse.json({ error: message }, { status: error instanceof AccessDenied ? 403 : message.includes("người khác thay đổi") ? 409 : 400 });
}

const csvCell = (value: unknown) => { let text = String(value ?? ""); if (/^[=+@\-\t\r]/.test(text)) text = "'" + text; return '"' + text.replaceAll('"', '""') + '"'; };

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const url = new URL(request.url), project = url.searchParams.get("project") || "";
  try {
    const state = await readOnOff(user, project);
    if (url.searchParams.get("download") === "timer") {
      const id = url.searchParams.get("id") || "";
      const list = state.history.find(row => row.id === id);
      if (!list) throw new Error("Không tìm thấy phiên bản danh mục.");
      const month = Number(state.today.slice(5, 7));
      const name = PROJECTS.find(item => item.id === project)?.name || project;
      const rows: unknown[][] = [
        ["BẢNG CÀI ĐẶT TIMER / BMS THEO LỊCH ON/OFF"], ["Dự án", name], ["Danh mục", `Phiên bản ${list.version} · ${list.status === "approved" ? "Đã duyệt" : "Chưa duyệt – chỉ để rà soát"}`],
        ["Bộ chuẩn", ONOFF_STANDARD.version], ["Hiệu lực từ", list.effective_from || "—"], ["Giờ chuẩn theo mùa", month >= 4 && month <= 9 ? "Mùa hè (T4–T9)" : "Mùa đông (T10–T3)"], [],
        ["Khung giờ kiểm tra", "Bắt đầu", "Kết thúc", "Cho phép trễ (phút)"],
        ...ONOFF_ROUNDS.map(round => [`${round.id} · ${round.name}`, list.data.rounds[round.id].start, list.data.rounds[round.id].end, list.data.rounds[round.id].grace]), [],
        ["Mã", "Nhóm", "Hạng mục", "Vị trí", "Giờ bật", "Giờ tắt", "Điều chỉnh của dự án", "Khung giảm tải", "Chế độ", "Thông số", "Bộ phận / người vận hành", "Kiểm tra", "Hạng mục an toàn", "Đã cài đúng (ký)"],
        ...timerRows(list.data, month).map(row => [row.code, row.group, row.name, row.location, row.on, row.off, row.adjusted ? "Có" : "", row.dimming, row.mode, row.settings, row.operator, row.rule, row.locked ? "Có" : "", ""]),
        [], ["Kỹ sư trưởng (ký, ghi rõ họ tên)", "", "", "Trưởng Ban Quản lý (ký, ghi rõ họ tên)"],
      ];
      return new Response("﻿" + rows.map(row => row.map(csvCell).join(",")).join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="Cai-dat-timer-${project}-v${list.version}.csv"`, "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json(state, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  try {
    const text = await request.text();
    if (text.length > 600000) throw new Error("Dữ liệu quá lớn.");
    const body = JSON.parse(text) as Record<string, unknown>;
    const project = typeof body.projectId === "string" ? body.projectId : "";
    const id = typeof body.id === "string" ? body.id : "";
    const updatedAt = typeof body.updatedAt === "string" ? body.updatedAt : "";
    switch (body.action) {
      case "save": await saveDraft(user, project, body.data, id, updatedAt); break;
      case "submit": await submitList(user, project, id, updatedAt); break;
      case "approve": await approveList(user, project, id, body.level as ApprovalLevel, updatedAt, body.effectiveFrom); break;
      case "return": await returnList(user, project, id, updatedAt, body.reason); break;
      case "timer": await confirmTimer(user, project, id, updatedAt, body.note); break;
      case "discard": await discardDraft(user, project, id, updatedAt); break;
      default: throw new Error("Thao tác không hợp lệ.");
    }
    return NextResponse.json(await readOnOff(user, project), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return failure(error); }
}
