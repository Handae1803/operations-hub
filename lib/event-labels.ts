import { formatVnDateTime } from "./vn-date";
// Human wording for activity events (UX-16). Events store a short action code or a period key in
// `detail`; people reading Notifications and Activity should see Vietnamese sentences, not codes.

const ACTION_LABELS: Record<string, string> = {
  "budget.approve": "Duyệt ngân sách",
  "budget.save": "Lưu ngân sách",
  "debt.remove": "Xóa dòng công nợ",
  "debt.save": "Lưu công nợ",
  "field.manual": "Ghi nhận thủ công tại hiện trường",
  "group.remove": "Xóa nhóm",
  "group.save": "Lưu nhóm",
  "issue.close": "Đóng phiếu hư hỏng",
  "issue.create": "Mở phiếu hư hỏng",
  "ops.remove": "Xóa lịch vận hành",
  "ops.save": "Lưu lịch vận hành",
  "point.create": "Tạo điểm tuần tra",
  "point.rotate": "Thay mã QR điểm tuần tra",
  "point.toggle": "Bật/tắt điểm tuần tra",
  "proposal.save": "Lưu tờ trình",
  "proposal.status": "Đổi trạng thái tờ trình",
  "report.create": "Mở kỳ báo cáo",
  "report.lock": "Khóa kỳ báo cáo",
  "report.section": "Cập nhật mục báo cáo",
  "roster.remove": "Xóa người khỏi đội",
  "roster.save": "Cập nhật đội",
  "route.remove": "Xóa tuyến tuần tra",
  "route.save": "Lưu tuyến tuần tra",
  "scan.create": "Gửi lượt quét",
  "setting.save": "Lưu cấu hình",
  "shift.remove": "Xóa ca",
  "shift.save": "Lưu ca",
  "sla.save": "Lưu thời hạn xử lý",
  "spend.remove": "Xóa khoản chi",
  "spend.save": "Lưu khoản chi",
  "task.comment": "Trao đổi công việc",
  "task.create": "Giao việc",
  "task.status": "Đổi trạng thái công việc",
  "ticket.create": "Tạo yêu cầu",
  "ticket.message": "Trả lời yêu cầu",
  "ticket.update": "Cập nhật yêu cầu",
};

/** "ticket.create" → "Tạo yêu cầu"; "2026-11" → "tháng 11/2026"; anything else unchanged. */
export function eventDetail(detail: string): string {
  const text = String(detail || "").trim();
  if (ACTION_LABELS[text]) return ACTION_LABELS[text];
  const period = text.match(/^(\d{4})-(\d{2})$/);
  if (period) return `tháng ${Number(period[2])}/${period[1]}`;
  if (/^[a-z]+\.[a-z_]+$/.test(text)) return "Cập nhật";
  return text;
}

export function eventWhen(value: string): string {
  return formatVnDateTime(value);
}
