/** Quy tắc thuần của bảng giao việc: dùng chung cho máy chủ, giao diện và kiểm thử. */

export type TaskRole = "lead" | "support" | "watch" | "supervisor" | "reporter";
/** Bước duyệt đang chờ: "" = người giao duyệt, "supervisor" = chờ kiểm tra, "reporter" = chờ người báo cáo. */
export type ReviewStage = "" | "supervisor" | "reporter";
export const ROLES: TaskRole[] = ["lead", "support", "watch", "supervisor", "reporter"];

/** Người làm (chính, phối hợp) mới có tiến độ; theo dõi / kiểm tra / báo cáo chỉ xem, trao đổi và duyệt. */
export function isWorker(role: string) {
  return role === "lead" || role === "support";
}
export type TaskPerson = { name: string; role: TaskRole; progress: number; note: string };
/** review = đang làm nhưng người làm đã báo xong 100%, chờ người giao xác nhận. */
export type TaskBucket = "open" | "doing" | "review" | "done" | "pause" | "cancel";
export type DueGroup = "late" | "today" | "week" | "later" | "none";

export const ROLE_LABEL: Record<TaskRole, string> = { lead: "Chính", support: "Phối hợp", watch: "Theo dõi", supervisor: "Người kiểm tra", reporter: "Người báo cáo" };
export const BUCKET_LABEL: Record<TaskBucket, string> = { open: "Mới", doing: "Đang làm", review: "Chờ duyệt", done: "Xong", pause: "Tạm dừng", cancel: "Hủy" };
export const DUE_LABEL: Record<DueGroup, string> = { late: "Trễ hạn", today: "Hôm nay", week: "7 ngày tới", later: "Sau đó", none: "Không có hạn" };
export const PRIORITIES = ["🔴 Cao", "🟡 Trung bình", "🟢 Thấp"] as const;
export const BULK_LIMIT = 50;

export function bucketOf(status: string, progress: number | null | undefined): TaskBucket {
  if (status === "done" || status === "cancel" || status === "pause" || status === "open") return status;
  if (status === "doing") return progress === 100 ? "review" : "doing";
  return "open";
}

export function isClosed(bucket: TaskBucket) {
  return bucket === "done" || bucket === "cancel";
}

function dayNumber(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const value = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(value) ? Math.round(value / 86400000) : null;
}

export function daysLeft(due: string, today: string): number | null {
  const end = dayNumber(String(due || "").slice(0, 10));
  const start = dayNumber(today);
  return end == null || start == null ? null : end - start;
}

export function dueGroup(due: string, today: string): DueGroup {
  const left = daysLeft(due, today);
  if (left == null) return "none";
  if (left < 0) return "late";
  if (left === 0) return "today";
  if (left <= 7) return "week";
  return "later";
}

/** Bỏ tên trùng và tên trống, đúng một người chính (người chính đầu tiên, nếu không có thì người làm đầu tiên). */
export function normalizePeople(input: Array<{ name?: unknown; role?: unknown; progress?: unknown; note?: unknown }>): TaskPerson[] {
  const list: TaskPerson[] = [];
  for (const item of input) {
    const name = String(item?.name ?? "").trim().slice(0, 80);
    if (!name || list.some((person) => person.name === name)) continue;
    const raw = String(item?.role ?? "");
    let role: TaskRole = (ROLES as string[]).includes(raw) ? raw as TaskRole : "support";
    // Mỗi việc một người kiểm tra và một người báo cáo; người thứ hai trở đi thành người theo dõi.
    if ((role === "supervisor" || role === "reporter") && list.some((person) => person.role === role)) role = "watch";
    const value = Number(item?.progress);
    list.push({ name, role, progress: Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0, note: String(item?.note ?? "").slice(0, 500) });
  }
  // Người theo dõi không tự thành người chính: danh sách chỉ có người theo dõi là chưa có ai làm.
  const lead = list.find((person) => person.role === "lead") || list.find((person) => person.role === "support") || null;
  for (const person of list) if (person !== lead && person.role === "lead") person.role = "support";
  if (lead) lead.role = "lead";
  return list.slice(0, 30);
}

/** Tên ghép từ chuỗi cũ "A, B" (assignee = người chính, partners = người phối hợp). */
export function legacyPeople(assignee: string, partners: string, progress: number): TaskPerson[] {
  const names = [assignee, partners].join(",").split(",").map((name) => name.trim()).filter(Boolean);
  return normalizePeople(names.map((name, index) => ({ name, role: index === 0 ? "lead" : "support", progress })));
}

/** "16/12/2026", "16/12", "2026-12-16" → "2026-12-16"; sai trả "". */
export function parseDay(value: string, today: string): string {
  const text = String(value || "").trim();
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y: number, m: number, d: number;
  if (match) { y = +match[1]; m = +match[2]; d = +match[3]; }
  else {
    match = text.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
    if (!match) return "";
    d = +match[1]; m = +match[2];
    y = match[3] ? (match[3].length === 2 ? 2000 + +match[3] : +match[3]) : +today.slice(0, 4);
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "";
  return date.toISOString().slice(0, 10);
}

export function parsePriority(value: string): string {
  const text = String(value || "").toLowerCase();
  if (/cao|gấp|khẩn|high|🔴/.test(text)) return PRIORITIES[0];
  if (/thấp|low|🟢/.test(text)) return PRIORITIES[2];
  return PRIORITIES[1];
}

export type BulkRow = { title: string; lead: string; support: string[]; deadline: string; priority: string };

/** Tìm tên trong danh bạ, không phân biệt hoa thường; không có thì giữ nguyên chữ gõ vào. */
function matchName(value: string, names: string[]) {
  const text = value.trim();
  if (!text) return "";
  const lower = text.toLocaleLowerCase("vi");
  return names.find((name) => name.toLocaleLowerCase("vi") === lower) || text;
}

/**
 * Dán từ Excel: mỗi dòng một việc, các cột cách nhau bằng Tab (hoặc "|"):
 * Tiêu đề · Người chính · Phối hợp (cách nhau dấu phẩy hoặc ;) · Hạn · Ưu tiên.
 */
export function parseBulk(text: string, names: string[], today: string, defaults: { deadline?: string; priority?: string } = {}): BulkRow[] {
  const rows: BulkRow[] = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = (line.includes("\t") ? line.split("\t") : line.split("|")).map((cell) => cell.trim());
    const title = cells[0] || "";
    if (!title || /^(tiêu đề|tên việc|việc)$/i.test(title)) continue;
    const lead = matchName(cells[1] || "", names);
    const support = (cells[2] || "").split(/[,;]/).map((name) => matchName(name, names)).filter((name) => name && name !== lead);
    rows.push({
      title: title.slice(0, 120),
      lead,
      support: [...new Set(support)],
      deadline: parseDay(cells[3] || "", today) || defaults.deadline || "",
      priority: cells[4] ? parsePriority(cells[4]) : defaults.priority || PRIORITIES[1],
    });
    if (rows.length >= BULK_LIMIT) break;
  }
  return rows;
}

/** Ngày cộng thêm n ngày (YYYY-MM-DD), dùng cho hạn mặc định của mẫu việc. */
export function addDays(today: string, days: number): string {
  const start = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(start)) return "";
  return new Date(start + Math.max(0, Math.round(days)) * 86400000).toISOString().slice(0, 10);
}

/**
 * Bước duyệt đầu tiên khi người làm báo xong: kiểm tra nếu có, rồi người báo cáo, nếu không thì người giao.
 */
export function firstStage(people: TaskPerson[]): ReviewStage {
  if (people.some((person) => person.role === "supervisor")) return "supervisor";
  if (people.some((person) => person.role === "reporter")) return "reporter";
  return "";
}

/** Ai là "cấp trên" để báo tiếp sau khi người đang duyệt xác nhận. */
export function nextUp(stage: ReviewStage, people: TaskPerson[], creator: string, me: string): string {
  const reporter = people.find((person) => person.role === "reporter")?.name || "";
  if (stage === "supervisor") return reporter && reporter !== me ? reporter : creator && creator !== me ? creator : "";
  return creator && creator !== me ? creator : "";
}
