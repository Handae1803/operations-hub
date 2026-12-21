export function bulkApprovalNote(approved: number, held: number, kind: "spend" | "plan") {
  if (kind === "spend") {
    const skipped = held > 0 ? ` Đã bỏ qua ${held} phiếu do chính bạn tạo.` : "";
    if (approved > 0) return `Đã duyệt ${approved} yêu cầu.${skipped}`;
    if (held > 0) return `Đã bỏ qua ${held} phiếu do chính bạn tạo. Cần người khác duyệt.`;
    return "Không còn yêu cầu nào đang chờ duyệt";
  }
  const skipped = held > 0 ? ` Đã bỏ qua ${held} dòng ngân sách do chính bạn tạo.` : "";
  if (approved > 0) return `Đã duyệt ${approved} ngân sách.${skipped}`;
  if (held > 0) return `Đã bỏ qua ${held} dòng ngân sách do chính bạn tạo. Cần người khác duyệt.`;
  return "Không còn ngân sách nào đang chờ duyệt";
}
