export const FINANCE_CODES = [
  { code: "F1", group: "Công nợ", label: "Xem báo cáo công nợ" },
  { code: "F2", group: "Công nợ", label: "Cập nhật công nợ" },
  { code: "F3", group: "Ngân sách", label: "Nhập kế hoạch và chi tiêu" },
  { code: "F4", group: "Ngân sách", label: "Duyệt kế hoạch và chi tiêu" },
  { code: "F5", group: "Quản trị", label: "Tạo và sửa tài khoản" },
  { code: "F6", group: "Ngân sách", label: "Xem kế hoạch và tổng quan" },
  { code: "F7", group: "Quản trị", label: "Xóa mềm và chuyển kỳ" },
] as const;

export const TASK_CODES = [
  { code: "A1", group: "Việc của tôi", label: "Xem task được giao" },
  { code: "A2", group: "Việc của tôi", label: "Cập nhật tiến độ" },
  { code: "A3", group: "Việc của tôi", label: "Chat trong task của mình" },
  { code: "A4", group: "Việc của tôi", label: "Thấy người giao và người làm cùng" },
  { code: "B1", group: "Cùng cấp", label: "Xem task cùng cấp" },
  { code: "B2", group: "Cùng cấp", label: "Trả lời chat cùng cấp" },
  { code: "B5", group: "Cùng cấp", label: "Đổi hạn task cùng cấp" },
  { code: "B8", group: "Cùng cấp", label: "Đổi người nhận trong nhóm" },
  { code: "C1", group: "Toàn bộ", label: "Xem toàn bộ task" },
  { code: "C2", group: "Toàn bộ", label: "Trả lời chat mọi việc đang thấy" },
  { code: "D1", group: "Giao việc", label: "Sửa nội dung task" },
  { code: "D2", group: "Giao việc", label: "Tạo task lớn" },
  { code: "D3", group: "Giao việc", label: "Thêm task con" },
  { code: "E1", group: "Quản trị", label: "Xem báo cáo" },
  { code: "E2", group: "Quản trị", label: "Tạo và sửa account" },
  { code: "E3", group: "Quản trị", label: "Bật tắt quyền chi tiết" },
  { code: "E4", group: "Quản trị", label: "Đổi mật khẩu account" },
] as const;

export const TASK_MANAGER_CODES = ["A1", "A2", "A3", "A4", "B1", "B2", "B5", "B8", "C1", "C2", "D1", "D2", "D3", "E1"];
export const TASK_STAFF_CODES = ["A1", "A2", "A3", "A4", "B1", "B2", "D1", "D2"];

const KNOWN = new Set<string>([...FINANCE_CODES, ...TASK_CODES].map((item) => item.code));

export function knownCode(code: string): boolean {
  return KNOWN.has(code.toUpperCase());
}

export function financeCodesFromPermissions(has: (permission: string) => boolean): string[] {
  const codes: string[] = [];
  if (has("debt.read") || has("finance.read")) codes.push("F1");
  if (has("debt.write")) codes.push("F2");
  if (has("budget.write") || has("spend.write") || has("proposal.write")) codes.push("F3");
  if (has("budget.approve") || has("spend.approve")) codes.push("F4");
  if (has("budget.read") || has("spend.read")) codes.push("F6");
  if (has("debt.delete") || has("budget.delete") || has("spend.delete")) codes.push("F7");
  return codes;
}

export function taskCodesFromPermissions(has: (permission: string) => boolean): string[] {
  if (has("task.manage")) return [...TASK_MANAGER_CODES];
  if (has("task.read") || has("task.create") || has("task.update") || has("task.reply")) return [...TASK_STAFF_CODES];
  return [];
}
