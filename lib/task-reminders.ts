import { canOpenModule, hasPermission } from "./permissions";
import { cache } from "react";
import { classifyTaskReminders, DEADLINE_WARNING_DAYS as WARNING_DAYS, hubToday, type ReminderTask, type TaskReminder } from "./task-reminder-rules";
import type { HubUser } from "./types";
import { readDesk } from "./work";
import { supabaseAdmin } from "./db";
import { readPages } from "./paged-query";

export { DEADLINE_WARNING_DAYS, classifyTaskReminders, daysUntil, hubToday, overdueByAssignee, reminderDetail, reminderSections, reminderWhen, remindersByAssignee } from "./task-reminder-rules";
export type { ReminderTask, TaskReminder } from "./task-reminder-rules";

const DEADLINE_WINDOW_MS = WARNING_DAYS * 86400000;

export type TaskAttention = {
  visible: boolean;
  items: TaskReminder[];
  total: number;
  done: number;
  cancel: number;
  open: number;
};

function tally(tasks: ReminderTask[]): Pick<TaskAttention, "total" | "done" | "cancel" | "open"> {
  let done = 0;
  let cancel = 0;
  for (const task of tasks) {
    if (task.status === "done") done += 1;
    else if (task.status === "cancel") cancel += 1;
  }
  return { total: tasks.length, done, cancel, open: tasks.length - done - cancel };
}

async function reminderTasks(user: HubUser, projectId: string): Promise<ReminderTask[]> {
  const db = supabaseAdmin();
  if (!db) return (await readDesk("tasks", projectId, user)).tasks;
  const rows = await readPages(async (from, to) => db.from("hub_tasks")
    .select("id,title,assignee,due,status,created_by", { count: "exact" })
    .eq("project_id", projectId).order("id", { ascending: true }).range(from, to), "công việc nhắc hạn", 8000);
  const visible = hasPermission(user, projectId, "task.manage") ? rows : rows.filter(row => row.created_by === user.id || String(row.assignee || "").split(",").map(name => name.trim()).includes(user.name));
  return visible.map(row => ({ id: String(row.id), title: String(row.title || ""), assignee: String(row.assignee || ""), due: String(row.due || ""), status: String(row.status || "") }));
}

export const taskAttention = cache(async function taskAttention(user: HubUser, projectId: string): Promise<TaskAttention> {
  if (!canOpenModule(user, "tasks", projectId)) return { visible: false, items: [], total: 0, done: 0, cancel: 0, open: 0 };
  const tasks = await reminderTasks(user, projectId);
  return { visible: true, items: classifyTaskReminders(tasks, hubToday()), ...tally(tasks) };
});

/**
 * Bell counts for the shared layout (every page). Reads only open tasks due by the end of the
 * warning window instead of every task in the project; classification is the same function.
 */
export const taskBell = cache(async function taskBell(user: HubUser, projectId: string): Promise<{ visible: boolean; overdue: number; soon: number }> {
  if (!canOpenModule(user, "tasks", projectId)) return { visible: false, overdue: 0, soon: 0 };
  const db = supabaseAdmin();
  if (!db) {
    const attention = await taskAttention(user, projectId);
    return { visible: true, overdue: attention.items.filter(item => item.kind === "overdue").length, soon: attention.items.filter(item => item.kind === "soon").length };
  }
  const today = hubToday();
  // First day after the warning window. due is text "YYYY-MM-DD": "lt" keeps every date inside the
  // window, including values with stray spaces ("2026-12-03 " < "2026-12-04"); classifyTaskReminders
  // then judges each row exactly as before. Null status counts as open.
  const after = new Date(Date.parse(`${today}T00:00:00Z`) + DEADLINE_WINDOW_MS + 86400000).toISOString().slice(0, 10);
  const rows = await readPages(async (from, to) => db.from("hub_tasks")
    .select("id,title,assignee,due,status,created_by", { count: "exact" })
    .eq("project_id", projectId).lt("due", after).or("status.is.null,status.not.in.(done,cancel)")
    .order("id", { ascending: true }).range(from, to), "công việc nhắc hạn", 8000);
  const visible = hasPermission(user, projectId, "task.manage") ? rows : rows.filter(row => row.created_by === user.id || String(row.assignee || "").split(",").map(name => name.trim()).includes(user.name));
  const items = classifyTaskReminders(visible.map(row => ({ id: String(row.id), title: String(row.title || ""), assignee: String(row.assignee || ""), due: String(row.due || ""), status: String(row.status || "") })), today);
  return { visible: true, overdue: items.filter(item => item.kind === "overdue").length, soon: items.filter(item => item.kind === "soon").length };
});
