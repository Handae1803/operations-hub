export const DEADLINE_WARNING_DAYS = 2;

export type ReminderTask = {
  id: string;
  title: string;
  assignee: string;
  due: string;
  status: string;
};

export type TaskReminder = ReminderTask & {
  kind: "overdue" | "soon";
  days: number;
};

export function attentionBell(overdue: number, soon: number, onoff = 0) {
  const late = Number.isFinite(overdue) && overdue > 0 ? Math.floor(overdue) : 0;
  const near = Number.isFinite(soon) && soon > 0 ? Math.floor(soon) : 0;
  const lights = Number.isFinite(onoff) && onoff > 0 ? Math.floor(onoff) : 0;
  const parts = [];
  if (late) parts.push(`${late} việc trễ hạn`);
  if (near) parts.push(`${near} việc sắp đến hạn`);
  if (lights) parts.push(`${lights} việc ON/OFF cần xử lý`);
  // Số đỏ trên chuông gồm cả việc ON/OFF quá hạn.
  return { overdue: late + lights, soon: near, label: parts.join(", ") };
}

export function hubToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function daysUntil(today: string, due: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return null;
  const start = Date.parse(`${today}T00:00:00Z`);
  const end = Date.parse(`${due}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86400000);
}

export function classifyTaskReminders(tasks: ReminderTask[], today: string, warningDays = DEADLINE_WARNING_DAYS): TaskReminder[] {
  const window = Number.isInteger(warningDays) && warningDays >= 0 ? warningDays : DEADLINE_WARNING_DAYS;
  const items: TaskReminder[] = [];
  for (const task of tasks) {
    if (task.status === "done" || task.status === "cancel") continue;
    const remaining = daysUntil(today, task.due.trim());
    if (remaining === null) continue;
    if (remaining < 0) items.push({ ...task, due: task.due.trim(), kind: "overdue", days: -remaining });
    else if (remaining <= window) items.push({ ...task, due: task.due.trim(), kind: "soon", days: remaining });
  }
  items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "overdue" ? -1 : 1;
    if (a.kind === "overdue") return b.days - a.days || a.title.localeCompare(b.title, "vi");
    return a.days - b.days || a.title.localeCompare(b.title, "vi");
  });
  return items;
}

export function reminderWhen(item: TaskReminder): string {
  const when = item.kind === "overdue" ? `Trễ ${item.days} ngày` : item.days === 0 ? "Đến hạn hôm nay" : `Còn ${item.days} ngày`;
  const [year, month, day] = item.due.split("-");
  return `${when} · hạn ${day}/${month}/${year}`;
}

export function reminderDetail(item: TaskReminder): string {
  const who = item.assignee.trim() || "Chưa giao";
  return `${reminderWhen(item)} · ${who}`;
}

export function remindersByAssignee(items: TaskReminder[]): { name: string; overdue: number; soon: number; items: TaskReminder[] }[] {
  const groups = new Map<string, TaskReminder[]>();
  for (const item of items) {
    const name = item.assignee.trim() || "Chưa giao";
    const rows = groups.get(name);
    if (rows) rows.push(item);
    else groups.set(name, [item]);
  }
  return [...groups.entries()]
    .map(([name, rows]) => ({
      name,
      overdue: rows.filter((item) => item.kind === "overdue").length,
      soon: rows.filter((item) => item.kind === "soon").length,
      items: rows,
    }))
    .sort((a, b) => b.overdue - a.overdue || a.name.localeCompare(b.name, "vi"));
}

export function reminderSections(items: TaskReminder[]) {
  return {
    overdue: remindersByAssignee(items.filter((item) => item.kind === "overdue")),
    soon: remindersByAssignee(items.filter((item) => item.kind === "soon")),
  };
}

export function overdueByAssignee(items: TaskReminder[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.kind !== "overdue") continue;
    const name = item.assignee.trim() || "Chưa giao";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "vi"));
}
