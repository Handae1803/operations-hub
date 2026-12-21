import type { HubUser } from "./types";
import { supabaseAdmin } from "./db";
import { knownUsers } from "./managed-accounts";
import { canAccessProject, projectsFor } from "./permissions";

/** Hộp thư: thông báo việc (hub_inbox) và tin nhắn riêng giữa hai người (hub_messages). Người nhận theo tên, như người nhận việc. */

export type NoticeKind = "assign" | "review" | "done" | "return" | "comment" | "notify";
export type Notice = { id: string; projectId: string; kind: NoticeKind; taskId: string; from: string; title: string; body: string; at: string; read: boolean };
export type Thread = { with: string; last: string; lastFrom: string; at: string; unread: number };
export type Message = { id: string; from: string; to: string; body: string; at: string; mine: boolean };

type Row = Record<string, unknown>;

function db() {
  const client = supabaseAdmin();
  if (!client) throw new Error("Chưa kết nối cơ sở dữ liệu.");
  return client;
}

function missingTable(error: { code?: string; message?: string } | null) {
  return Boolean(error && (error.code === "42P01" || /hub_inbox|hub_messages/.test(error.message || "")));
}

/** Gửi thông báo. Không làm hỏng thao tác chính nếu ghi lỗi (ví dụ bảng chưa có). */
export async function notify(projectId: string, recipients: string[], kind: NoticeKind, taskId: string | null, from: string, title: string, body = "") {
  const names = [...new Set(recipients.map((name) => name.trim()).filter((name) => name && name !== from))];
  if (!names.length) return;
  const at = new Date().toISOString();
  try {
    await db().from("hub_inbox").insert(names.map((recipient) => ({
      id: crypto.randomUUID(), project_id: projectId, recipient, kind, task_id: taskId, from_name: from,
      title: title.slice(0, 200), body: body.slice(0, 500), at,
    })));
  } catch { /* thông báo là phụ, không chặn việc chính */ }
}

function threadKey(a: string, b: string) {
  return [a, b].sort((x, y) => x.localeCompare(y)).join("\n");
}

export async function counts(user: HubUser) {
  const [notices, messages] = await Promise.all([
    db().from("hub_inbox").select("id", { count: "exact", head: true }).eq("recipient", user.name).is("read_at", null),
    db().from("hub_messages").select("id", { count: "exact", head: true }).eq("to_name", user.name).is("read_at", null),
  ]);
  if (missingTable(notices.error) || missingTable(messages.error)) return { notices: 0, messages: 0 };
  if (notices.error || messages.error) throw new Error("Không đọc được hộp thư.");
  return { notices: notices.count || 0, messages: messages.count || 0 };
}

export async function listNotices(user: HubUser): Promise<Notice[]> {
  const { data, error } = await db().from("hub_inbox").select("*").eq("recipient", user.name).order("at", { ascending: false }).limit(80);
  if (missingTable(error)) return [];
  if (error) throw new Error("Không đọc được thông báo.");
  const allowed = new Set(projectsFor(user).map((project) => project.id));
  return ((data || []) as Row[]).filter((row) => allowed.has(String(row.project_id))).map((row) => ({
    id: String(row.id), projectId: String(row.project_id), kind: String(row.kind) as NoticeKind, taskId: String(row.task_id ?? ""),
    from: String(row.from_name ?? ""), title: String(row.title ?? ""), body: String(row.body ?? ""), at: String(row.at ?? ""), read: Boolean(row.read_at),
  }));
}

export async function readNotices(user: HubUser, ids: unknown) {
  const list = Array.isArray(ids) ? ids.map(String).filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 200) : [];
  let query = db().from("hub_inbox").update({ read_at: new Date().toISOString() }).eq("recipient", user.name).is("read_at", null);
  if (list.length) query = query.in("id", list);
  const { error } = await query;
  if (error && !missingTable(error)) throw new Error("Không cập nhật được thông báo.");
}

async function messagesOf(user: HubUser) {
  const [sent, received] = await Promise.all([
    db().from("hub_messages").select("*").eq("from_name", user.name).order("at", { ascending: false }).limit(300),
    db().from("hub_messages").select("*").eq("to_name", user.name).order("at", { ascending: false }).limit(300),
  ]);
  if (missingTable(sent.error) || missingTable(received.error)) return [] as Row[];
  if (sent.error || received.error) throw new Error("Không đọc được tin nhắn.");
  return [...(sent.data || []), ...(received.data || [])] as Row[];
}

export async function listThreads(user: HubUser): Promise<Thread[]> {
  const threads = new Map<string, Thread>();
  for (const row of (await messagesOf(user)).sort((a, b) => String(b.at).localeCompare(String(a.at)))) {
    const other = String(row.from_name) === user.name ? String(row.to_name) : String(row.from_name);
    const item = threads.get(other) || { with: other, last: String(row.body ?? ""), lastFrom: String(row.from_name ?? ""), at: String(row.at ?? ""), unread: 0 };
    if (String(row.to_name) === user.name && !row.read_at) item.unread += 1;
    threads.set(other, item);
  }
  return [...threads.values()];
}

export async function readThread(user: HubUser, other: string): Promise<Message[]> {
  const name = String(other || "").trim().slice(0, 80);
  if (!name) throw new Error("Chọn người để xem tin nhắn.");
  const { data, error } = await db().from("hub_messages").select("*").eq("thread", threadKey(user.name, name)).order("at", { ascending: false }).limit(150);
  if (missingTable(error)) return [];
  if (error) throw new Error("Không đọc được tin nhắn.");
  await db().from("hub_messages").update({ read_at: new Date().toISOString() }).eq("thread", threadKey(user.name, name)).eq("to_name", user.name).is("read_at", null);
  return ((data || []) as Row[]).reverse().map((row) => ({
    id: String(row.id), from: String(row.from_name), to: String(row.to_name), body: String(row.body ?? ""), at: String(row.at ?? ""), mine: String(row.from_name) === user.name,
  }));
}

/** Người nhắn được: tài khoản đang hoạt động có chung ít nhất một dự án với mình. */
export async function contacts(user: HubUser) {
  const mine = projectsFor(user).map((project) => project.id);
  const list: Array<{ name: string; email: string }> = [];
  for (const item of await knownUsers()) {
    if (item.name === user.name || list.some((row) => row.name === item.name)) continue;
    if (!mine.some((projectId) => canAccessProject(item, projectId))) continue;
    list.push({ name: item.name, email: /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(item.account) ? item.account.toLowerCase() : "" });
  }
  return list.sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

export async function sendMessage(user: HubUser, to: unknown, bodyValue: unknown): Promise<Message> {
  const name = String(to || "").trim().slice(0, 80);
  const body = String(bodyValue || "").trim().slice(0, 1000);
  if (!body) throw new Error("Nội dung trống.");
  if (!(await contacts(user)).some((item) => item.name === name)) throw new Error("Không nhắn được cho người này.");
  const row = { id: crypto.randomUUID(), thread: threadKey(user.name, name), from_id: user.id, from_name: user.name, to_name: name, body, at: new Date().toISOString() };
  const { error } = await db().from("hub_messages").insert(row);
  if (error) throw new Error("Không gửi được tin nhắn.");
  return { id: row.id, from: user.name, to: name, body, at: row.at, mine: true };
}
