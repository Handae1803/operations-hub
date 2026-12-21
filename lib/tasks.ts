import { hasFullBusinessAccess } from "./role-levels";
import { knownUsers } from "./managed-accounts";
import { supabaseAdmin } from "@/lib/db";
import { TASK_CODES } from "./codes";
import { AccessDenied, hasPermission, canAccessProject, canOpenModule, codesFor, projectsFor, requireModule, requirePermission } from "./permissions";
import type { HubUser } from "@/lib/types";
import { readPages } from "./paged-query";
import { DataLimitExceeded } from "./data-limit";
import { BULK_LIMIT, PRIORITIES, ROLES, ROLE_LABEL, bucketOf, firstStage, isWorker, legacyPeople, nextUp, normalizePeople, type ReviewStage, type TaskPerson, type TaskRole } from "./task-board-rules";
import { notify } from "./inbox";

type Row = Record<string, unknown>;

function client() {
  const db = supabaseAdmin();
  if (!db) throw new Error("Chưa nối database");
  return db;
}

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function clock(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function admin(user: HubUser) {
  return hasFullBusinessAccess(user);
}

function permissions(user: HubUser, projectId: string) {
  const allow = new Set(codesFor(user, projectId));
  const map: Record<string, boolean> = {};
  for (const field of TASK_CODES) map[field.code] = allow.has(field.code);
  return map;
}

function people(assignee: string) {
  const list: string[] = [];
  for (const part of String(assignee || "").split(",")) {
    const name = part.trim();
    if (name && !list.includes(name)) list.push(name);
  }
  return list;
}

function faceStatus(status: string) {
  if (status === "done") return "✅ Hoàn thành";
  if (status === "cancel") return "❌ Hủy";
  if (status === "pause") return "⏸️ Tạm dừng";
  if (status === "doing") return "🔄 Đang làm";
  return "📋 Mới";
}

function storeStatus(label: string): "open" | "doing" | "done" | "cancel" | "pause" {
  if (label.includes("Hoàn thành")) return "done";
  if (label.includes("Hủy")) return "cancel";
  if (label.includes("Tạm dừng")) return "pause";
  if (label.includes("Đang làm")) return "doing";
  return "open";
}

/** Người của việc: bảng hub_task_people nếu đã có dòng, nếu chưa thì đọc chuỗi tên cũ. */
function peopleOf(row: Row): TaskPerson[] {
  const listed = row._people as TaskPerson[] | undefined;
  if (listed && listed.length) return listed;
  const stored = row.progress == null || row.progress === "" ? (row.status === "done" ? 100 : 0) : Number(row.progress);
  return legacyPeople(String(row.assignee ?? ""), String(row.partners ?? ""), stored);
}

function namesOf(row: Row) {
  return peopleOf(row).map((person) => person.name);
}

function onTask(user: HubUser, row: Row) {
  return namesOf(row).includes(user.name);
}

/** Người làm (chính hoặc phối hợp) mới cập nhật tiến độ; người theo dõi chỉ xem và trao đổi. */
function worksOn(user: HubUser, row: Row) {
  return peopleOf(row).some((person) => person.name === user.name && isWorker(person.role));
}

function isLead(user: HubUser, row: Row) {
  return peopleOf(row).some((person) => person.name === user.name && person.role === "lead");
}

function stageOf(row: Row): ReviewStage {
  return row.review_stage === "supervisor" || row.review_stage === "reporter" ? row.review_stage : "";
}

function hasRole(user: HubUser, row: Row, role: TaskRole) {
  return peopleOf(row).some((person) => person.name === user.name && person.role === role);
}

/**
 * Ai xác nhận việc đang chờ duyệt. Chuỗi: người làm → kiểm tra (nếu có) → người báo cáo.
 * Không có chuỗi thì người giao việc, hoặc quản lý giao việc không làm việc đó (không tự duyệt).
 * Người ở bậc trên (báo cáo, người giao) vẫn duyệt thay được bậc dưới.
 */
function canConfirm(user: HubUser, projectId: string, row: Row) {
  const creator = String(row.created_by ?? "") === user.id;
  const stage = stageOf(row);
  if (stage === "supervisor") return hasRole(user, row, "supervisor") || hasRole(user, row, "reporter") || creator;
  if (stage === "reporter") return hasRole(user, row, "reporter") || creator;
  if (creator) return true;
  return hasPermission(user, projectId, "task.manage") && !worksOn(user, row);
}

/** Người đang được chờ duyệt (để hiện và để báo). */
function reviewerOf(row: Row) {
  const stage = stageOf(row);
  const people = peopleOf(row);
  if (stage) return people.find((person) => person.role === stage)?.name || String(row.created_name ?? "");
  return String(row.created_name ?? "");
}

function canSee(user: HubUser, row: Row, all: Row[]) {
  const projectId = String(row.project_id);
  if (!canAccessProject(user, projectId)) return false;
  const rights = permissions(user, projectId);
  if (rights.C1) return true;
  const mine = new Set<string>();
  for (const item of all) {
    if (String(item.project_id) !== projectId || !onTask(user, item) || !rights.A1) continue;
    mine.add(String(item.id));
    if (item.parent_id) mine.add(String(item.parent_id));
  }
  if (onTask(user, row) && rights.A1) return true;
  if (!row.parent_id && mine.has(String(row.id))) return true;
  if (row.parent_id && mine.has(String(row.parent_id)) && rights.B1) return true;
  return false;
}

function visibleRows(user: HubUser, projectId: string, all: Row[]) {
  if (!canAccessProject(user, projectId)) return [] as Row[];
  const rights = permissions(user, projectId);
  if (rights.C1) return all.filter((row) => String(row.project_id) === projectId);
  if (!rights.A1) return [] as Row[];
  const own = new Set<string>();
  const branch = new Set<string>();
  for (const row of all) {
    if (String(row.project_id) !== projectId || !onTask(user, row)) continue;
    own.add(String(row.id));
    branch.add(String(row.id));
    if (row.parent_id) branch.add(String(row.parent_id));
  }
  return all.filter((row) => {
    if (String(row.project_id) !== projectId) return false;
    if (own.has(String(row.id))) return true;
    if (!row.parent_id) return branch.has(String(row.id));
    return Boolean(rights.B1 && branch.has(String(row.parent_id)));
  });
}

function sameBranch(user: HubUser, row: Row, all: Row[]) {
  const mine = all.filter((item) => String(item.project_id) === String(row.project_id) && onTask(user, item));
  return mine.some((item) => {
    const parent = String(item.parent_id || item.id);
    return String(row.id) === parent || String(row.parent_id || "") === parent || String(row.parent_id || "") === String(item.id);
  });
}

function coworkerIndex(all: Row[]) {
  const index = new Map<string, Set<string>>();
  for (const row of all) {
    const key = String(row.project_id) + "\0" + String(row.parent_id || row.id);
    let names = index.get(key);
    if (!names) { names = new Set<string>(); index.set(key, names); }
    for (const name of namesOf(row)) names.add(name);
  }
  return index;
}

function coworkerNames(row: Row, all: Row[], index?: Map<string, Set<string>>) {
  const parentId = String(row.parent_id || row.id);
  const mine = new Set(namesOf(row));
  if (index) return [...(index.get(String(row.project_id) + "\0" + parentId) || [])].filter((name) => !mine.has(name));
  const names: string[] = [];
  for (const item of all) {
    if (String(item.project_id) !== String(row.project_id)) continue;
    if (String(item.parent_id || "") !== parentId && String(item.id) !== parentId) continue;
    for (const name of namesOf(item)) {
      if (!mine.has(name) && !names.includes(name)) names.push(name);
    }
  }
  return names;
}

function present(row: Row, user?: HubUser, all: Row[] = [], coworkers?: Map<string, Set<string>>) {
  const status = String(row.status ?? "open");
  const assignee = String(row.assignee ?? "");
  const partners = String(row.partners ?? "");
  const stored = row.progress == null || row.progress === "" ? null : Number(row.progress);
  const progressKnown = stored != null || status === "done";
  const canSeeCoworkers = seeCoworkers(user, row);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    description: String(row.detail ?? ""),
    parentId: String(row.parent_id ?? ""),
    assignee,
    partners,
    people: namesOf(row),
    assignedBy: String(row.created_name ?? ""),
    status: status === "doing" && stored === 100 ? "🕒 Chờ xác nhận" : faceStatus(status),
    deadline: String(row.due ?? "").slice(0, 10),
    priority: String(row.priority || "🟡 Trung bình"),
    progress: stored != null ? stored : status === "done" ? 100 : 0,
    progressKnown,
    team: String(row.team ?? ""),
    coworkers: canSeeCoworkers ? coworkerNames(row, all, coworkers) : [],
    seeCoworkers: canSeeCoworkers,
    note: String(row.staff_note ?? ""),
    managerNote: String(row.manager_note ?? ""),
  };
}

function seeCoworkers(user: HubUser | undefined, row: Row) {
  if (!user) return true;
  const rights = permissions(user, String(row.project_id));
  return Boolean(rights.A4 || rights.B1 || rights.C1);
}

function bundle(user: HubUser, projectId: string, task: ReturnType<typeof present>, parent: ReturnType<typeof present> | null, children: ReturnType<typeof present>[], peer = false) {
  const rights = permissions(user, projectId);
  const own = task.people.includes(user.name);
  return {
    task,
    parent,
    children,
    canEdit: Boolean(rights.D1 || (peer && (rights.B5 || rights.B8))),
    canEditContent: Boolean(rights.D1),
    canEditDeadline: Boolean(rights.D1 || (peer && rights.B5)),
    canEditAssignee: Boolean(rights.D1 || (peer && rights.B8)),
    canChat: Boolean(rights.C2 || (rights.A3 && (own || task.assignedBy === user.name)) || (peer && rights.B2)),
    canCreateSub: Boolean(rights.D3),
    canProgress: Boolean(rights.D1 || (rights.A2 && own)),
    isAssignee: own,
  };
}

async function readRows(projectId: string) {
  const db = client();
  const own = await readPages<Row>(async (from, to) => {
    const result = await db.from("hub_tasks").select("*", { count: "exact" }).eq("project_id", projectId).order("id").range(from, to);
    return { data: result.data as Row[] | null, count: result.count, error: result.error };
  }, "công việc");
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const row of own) {
    const id = String(row.id);
    if (seen.has(id)) continue;
    seen.add(id);
    rows.push(row);
  }
  await attachPeople(rows);
  return rows;
}

/** Gắn danh sách người (hub_task_people) vào từng dòng việc dưới khóa _people. Bảng chưa có thì giữ chuỗi tên cũ. */
async function attachPeople(rows: Row[]) {
  const ids = rows.map((row) => String(row.id));
  const byTask = new Map<string, TaskPerson[]>();
  for (let start = 0; start < ids.length; start += 200) {
    const group = ids.slice(start, start + 200);
    const result = await client().from("hub_task_people").select("task_id,name,role,progress,note").in("task_id", group).limit(5000);
    if (result.error) {
      if (result.error.code === "42P01" || /hub_task_people/.test(result.error.message || "")) return;
      throw new Error("Không đọc được người nhận việc");
    }
    for (const item of (result.data || []) as Row[]) {
      const key = String(item.task_id);
      const list = byTask.get(key) || [];
      list.push({ name: String(item.name), role: (ROLES as string[]).includes(String(item.role)) ? item.role as TaskRole : "support", progress: Number(item.progress) || 0, note: String(item.note ?? "") });
      byTask.set(key, list);
    }
  }
  for (const row of rows) {
    const list = byTask.get(String(row.id));
    if (list?.length) row._people = normalizePeople(list.sort((a, b) => (a.role === "lead" ? -1 : 0) - (b.role === "lead" ? -1 : 0)));
  }
}

async function readComments(ids: string[]) {
  if (!ids.length) return [] as Row[];
  const rows: Row[] = [];
  for (let start = 0; start < ids.length; start += 200) {
    const group = ids.slice(start, start + 200);
    const pageRows = await readPages<Row>(async (from, to) => {
      const result = await client().from("hub_task_comments").select("*", { count: "exact" }).in("task_id", group).order("at").order("id").range(from, to);
      return { data: result.data as Row[] | null, count: result.count, error: result.error };
    }, "trao đổi công việc");
    rows.push(...pageRows);
    if (rows.length > 5000) throw new DataLimitExceeded("Trao đổi công việc vượt giới hạn 5000 dòng. Cần lọc hoặc chia trang trên giao diện.");
  }
  return rows;
}

async function oneTask(id: string, projectId: string) {
  const { data, error } = await client().from("hub_tasks").select("*").eq("id", id).eq("project_id", projectId).maybeSingle();
  if (error) throw new Error("Không đọc được việc");
  const row = (data as Row | null) || null;
  if (row) await attachPeople([row]);
  return row;
}

/** Ghi lại danh sách người của một việc. Chuỗi tên cũ (assignee, partners) do người gọi ghi cùng lần sửa việc. */
async function savePeople(taskId: string, list: TaskPerson[], users: Map<string, string>) {
  const db = client();
  const names = list.map((person) => person.name);
  const now = new Date().toISOString();
  const old = await db.from("hub_task_people").select("name").eq("task_id", taskId);
  if (old.error) throw new Error("Không lưu được người nhận việc");
  const gone = ((old.data || []) as Row[]).map((item) => String(item.name)).filter((name) => !names.includes(name));
  if (gone.length) {
    const removed = await db.from("hub_task_people").delete().eq("task_id", taskId).in("name", gone);
    if (removed.error) throw new Error("Không lưu được người nhận việc");
  }
  if (list.length) {
    const saved = await db.from("hub_task_people").upsert(list.map((person) => ({
      task_id: taskId, name: person.name, user_id: users.get(person.name) || null, role: person.role,
      progress: person.progress, note: person.note, updated_at: now,
    })), { onConflict: "task_id,name" });
    if (saved.error) throw new Error("Không lưu được người nhận việc");
  }
}

async function userIds() {
  const map = new Map<string, string>();
  for (const item of await knownUsers()) if (item.name && !map.has(item.name)) map.set(item.name, item.id);
  return map;
}

function related(user: HubUser, row: Row, all: Row[]) {
  const visible = new Set(visibleRows(user, String(row.project_id), all).map((item) => String(item.id)));
  const coworkers = coworkerIndex(all);
  const parent = row.parent_id ? all.find((item) => String(item.id) === String(row.parent_id)) || null : null;
  const children = all.filter((item) => String(item.parent_id || "") === String(row.id) && visible.has(String(item.id)));
  return {
    parent: parent && visible.has(String(parent.id)) ? present(parent, user, all, coworkers) : null,
    children: children.map((item) => present(item, user, all, coworkers)),
  };
}

async function log(user: HubUser, projectId: string, title: string, detail: string) {
  const { error } = await client().from("hub_events").insert({
    id: crypto.randomUUID(),
    project_id: projectId,
    module_id: "tasks",
    at: new Date().toISOString(),
    actor_id: user.id,
    name: user.name,
    title,
    detail,
  });
  if (error) throw new Error("Không ghi được nhật ký");
}

function roleLabel(audiences: string[]) {
  if (audiences.includes("*")) return "Quản trị";
  if (audiences.includes("finance")) return "Tài chính";
  if (audiences.includes("staff")) return "Vận hành";
  if (audiences.includes("guard")) return "Bảo vệ";
  if (audiences.includes("resident")) return "Cư dân";
  return "Account";
}

function emailOf(account: string) {
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(account) ? account.toLowerCase() : "";
}

async function directory(user: HubUser, projectId: string) {
  const rows = await knownUsers();
  const list = rows.filter(item => canAccessProject(item, projectId) && canOpenModule(item, "tasks", projectId)).map(item => ({ name: item.name, role: roleLabel(item.audiences), email: emailOf(item.account) }));
  if (!list.some(item => item.name === user.name)) list.unshift({ name: user.name, role: roleLabel(user.audiences), email: emailOf(user.account) });
  return list;
}

function me(user: HubUser, projectId: string) {
  const rights = permissions(user, projectId);
  const detail = TASK_CODES.filter((item) => rights[item.code]).map((item) => item.code).join(",");
  return {
    account: user.account,
    name: user.name,
    role: admin(user) ? "Quản trị" : rights.C1 ? "Quản lý" : "Vận hành",
    detail,
    known: true,
    permissions: rights,
    canManageTasks: hasPermission(user, projectId, "task.manage"),
  };
}

async function loadWorkspace(user: HubUser, projectId: string) {
  const all = await readRows(projectId);
  const rows = visibleRows(user, projectId, all);
  const coworkers = coworkerIndex(all);
  const tasks = rows.map((row) => present(row, user, all, coworkers));
  const [comments, people] = await Promise.all([
    readComments(tasks.map((task) => task.id)),
    directory(user, projectId),
  ]);
  const chats: Record<string, Array<{ id: string; projectId: string; taskId: string; author: string; body: string; time: string; at: string }>> = {};
  for (const task of tasks) chats[task.id] = [];
  for (const row of comments) {
    const taskId = String(row.task_id);
    if (!chats[taskId]) continue;
    chats[taskId].push({
      id: String(row.id),
      projectId: taskId,
      taskId,
      author: String(row.name ?? ""),
      body: String(row.text ?? ""),
      time: clock(String(row.at ?? "")),
      at: String(row.at ?? ""),
    });
  }
  return {
    me: me(user, projectId),
    fields: TASK_CODES,
    tasks,
    directory: people,
    accounts: [] as unknown[],
    chats,
  };
}

function text(value: unknown, max: number) {
  return String(value ?? "").trim().slice(0, max);
}

function peopleInput(data: Record<string, unknown>): TaskPerson[] {
  if (Array.isArray(data.people) && data.people.length && typeof data.people[0] === "object") {
    return normalizePeople(data.people as Array<Record<string, unknown>>).map((person) => ({ ...person, progress: 0, note: "" }));
  }
  if (Array.isArray(data.people)) return legacyPeople(data.people.map((item) => String(item)).join(", "), "", 0);
  return legacyPeople(text(data.assignee, 200), text(data.partners, 400), 0);
}

type Draft = { parentId: string; title: string; detail: string; deadline: string; priority: string; team: string; managerNote: string; list: TaskPerson[]; tag: string; templateId: string };

/** Tên người nhận phải là người mở được Giao việc ở dự án này. */
async function requireKnown(user: HubUser, projectId: string, list: TaskPerson[], known?: Set<string>) {
  const names = known || new Set((await directory(user, projectId)).map((item) => item.name));
  const missing = list.filter((person) => !names.has(person.name)).map((person) => person.name);
  if (missing.length) throw new Error(`Không có trong danh sách người của dự án: ${missing.slice(0, 3).join(", ")}.`);
}

async function draftTask(user: HubUser, projectId: string, data: Record<string, unknown>, known?: Set<string>): Promise<Draft> {
  const rights = permissions(user, projectId);
  const parentId = text(data.parentId, 80);
  if (parentId) {
    if (!rights.D3) throw new Error("Bạn không có quyền D3 để tạo task con.");
    const parent = await oneTask(parentId, projectId);
    if (!parent) throw new Error("Không thấy task cha trong tòa này.");
  } else if (!rights.D2) throw new Error("Bạn không có quyền D2 để tạo task lớn.");
  const title = text(data.title, 120);
  if (!title) throw new Error("Nhập tiêu đề.");
  const list = peopleInput(data);
  if (!list.some((person) => isWorker(person.role))) throw new Error(`"${title}": chọn ít nhất một người làm.`);
  if (known) await requireKnown(user, projectId, list, known);
  const deadline = text(data.deadline, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw new Error(`"${title}": chọn hạn hoàn thành.`);
  const priority = text(data.priority, 40);
  return { parentId, title, detail: text(data.description, 3000), deadline, priority: priority || PRIORITIES[1], team: text(data.team, 80), managerNote: text(data.managerNote, 500), list, tag: text(data.tag, 60), templateId: text(data.templateId, 80) };
}

async function insertTask(user: HubUser, projectId: string, draft: Draft, batchId: string | null, users: Map<string, string>) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const lead = draft.list.find((person) => person.role === "lead");
  const { error } = await client().from("hub_tasks").insert({
    id,
    project_id: projectId,
    parent_id: draft.parentId || null,
    title: draft.title,
    detail: draft.detail,
    assignee: lead?.name || "",
    partners: draft.list.filter((person) => person.role === "support").map((person) => person.name).join(", "),
    priority: draft.priority,
    team: draft.team,
    manager_note: draft.managerNote,
    due: draft.deadline,
    status: "open",
    shared: false,
    batch_id: batchId,
    tag: draft.tag,
    template_id: draft.templateId || null,
    created_at: now,
    updated_at: now,
    created_by: user.id,
    created_name: user.name,
  });
  if (error) throw new Error("Không giao được việc");
  const saved = await client().from("hub_task_people").insert(draft.list.map((person) => ({
    task_id: id, name: person.name, user_id: users.get(person.name) || null, role: person.role, progress: 0, note: "", updated_at: now,
  })));
  if (saved.error) {
    await client().from("hub_tasks").delete().eq("id", id).eq("project_id", projectId);
    throw new Error("Không lưu được người nhận việc");
  }
  const due = draft.deadline.split("-").reverse().join("/");
  await Promise.all(ROLES.map((role) => {
    const names = draft.list.filter((person) => person.role === role).map((person) => person.name);
    return names.length ? notify(projectId, names, "assign", id, user.name, `${user.name} giao việc: ${draft.title}`, `${ROLE_LABEL[role]} · hạn ${due}`) : null;
  }));
  return id;
}

async function createTask(user: HubUser, projectId: string, data: Record<string, unknown>) {
  const draft = await draftTask(user, projectId, data);
  const id = await insertTask(user, projectId, draft, null, await userIds());
  await log(user, projectId, draft.parentId ? "Giao việc con" : "Giao việc", draft.title);
  return { id };
}

/** Giao nhiều việc một lần: kiểm tra hết các dòng trước, sai một dòng thì không tạo dòng nào. */
async function createTasks(user: HubUser, projectId: string, data: Record<string, unknown>) {
  const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
  if (!items.length) throw new Error("Chưa có việc nào để giao.");
  if (items.length > BULK_LIMIT) throw new Error(`Mỗi lần giao tối đa ${BULK_LIMIT} việc.`);
  const drafts: Draft[] = [];
  const [people, users] = await Promise.all([directory(user, projectId), userIds()]);
  const known = new Set(people.map((item) => item.name));
  for (const [index, item] of items.entries()) {
    try { drafts.push(await draftTask(user, projectId, item || {}, known)); }
    catch (error) { throw new Error(`Dòng ${index + 1}: ${error instanceof Error ? error.message : "không hợp lệ"}`); }
  }
  const batchId = drafts.length > 1 ? crypto.randomUUID() : null;
  const ids: string[] = [];
  // Ghi 5 việc một lượt: nhanh hơn từng việc một mà không dồn quá nhiều kết nối.
  for (let start = 0; start < drafts.length; start += 5) ids.push(...await Promise.all(drafts.slice(start, start + 5).map((draft) => insertTask(user, projectId, draft, batchId, users))));
  await log(user, projectId, "Giao nhiều việc", `${ids.length} việc: ${drafts.map((draft) => draft.title).join("; ").slice(0, 400)}`);
  return { ids, batchId };
}

async function comment(user: HubUser, taskId: string, body: string) {
  const { error } = await client().from("hub_task_comments").insert({ id: crypto.randomUUID(), task_id: taskId, at: new Date().toISOString(), by_id: user.id, name: user.name, text: body.slice(0, 500) });
  if (error) throw new Error("Không lưu được ghi chú");
}

async function updateTask(user: HubUser, projectId: string, taskId: string, patch: Record<string, unknown>) {
  const all = await readRows(projectId);
  const row = all.find((item) => String(item.id) === taskId) || null;
  if (!row || !canSee(user, row, all)) throw new Error("Bạn không có quyền sửa task này.");
  const rights = permissions(user, projectId);
  const own = worksOn(user, row);
  const peer = !onTask(user, row) && sameBranch(user, row, all);
  const peoplePatch = Array.isArray(patch.people) || Boolean(patch.assignee);
  if ((patch.title || patch.description !== undefined || patch.priority) && !rights.D1) throw new Error("Bạn không có quyền D1 để sửa nội dung task.");
  if (patch.deadline && !(rights.D1 || (peer && rights.B5))) throw new Error("Bạn không có quyền đổi hạn.");
  if (peoplePatch && !(rights.D1 || (peer && rights.B8))) throw new Error("Bạn không có quyền đổi người nhận.");
  if ((patch.status || patch.progress !== undefined || patch.note) && !(rights.D1 || (own && rights.A2))) {
    throw new Error("Bạn không có quyền A2 để cập nhật tiến độ.");
  }
  if (patch.progress !== undefined && !rights.D1 && !isLead(user, row) && !(row._people == null)) {
    throw new Error("Người phối hợp cập nhật tiến độ của mình ở mục Tiến độ của tôi.");
  }
  const next: Record<string, string | number | null> = {};
  if (patch.title) next.title = text(patch.title, 120);
  if (patch.description !== undefined && patch.description !== null) next.detail = text(patch.description, 3000);
  let list: TaskPerson[] | null = null;
  if (peoplePatch) {
    const current = peopleOf(row);
    const progressOf = new Map(current.map((person) => [person.name, person]));
    let input: Array<Record<string, unknown>>;
    if (Array.isArray(patch.people) && patch.people.length && typeof patch.people[0] === "object") input = patch.people as Array<Record<string, unknown>>;
    else if (Array.isArray(patch.people)) input = patch.people.map((name, index) => ({ name: String(name), role: progressOf.get(String(name).trim())?.role || (index === 0 ? "lead" : "support") }));
    else input = [{ name: text(patch.assignee, 80), role: "lead" }, ...current.filter((person) => person.role !== "lead")];
    list = normalizePeople(input).map((person) => ({ ...person, progress: progressOf.get(person.name)?.progress ?? 0, note: progressOf.get(person.name)?.note ?? "" }));
    if (!list.some((person) => isWorker(person.role))) throw new Error("Phải chọn ít nhất một người làm.");
    const before = new Set(current.map((person) => person.name));
    if (input === patch.people) await requireKnown(user, projectId, list.filter((person) => !before.has(person.name)));
    next.assignee = list.find((person) => person.role === "lead")?.name || "";
    next.partners = list.filter((person) => person.role === "support").map((person) => person.name).join(", ");
  }
  if (patch.deadline) {
    const due = text(patch.deadline, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error("Deadline không hợp lệ.");
    next.due = due;
  }
  if (typeof patch.priority === "string" && patch.priority) next.priority = text(patch.priority, 40);
  if (typeof patch.team === "string") next.team = text(patch.team, 80);
  if (typeof patch.managerNote === "string" && rights.D1) next.manager_note = text(patch.managerNote, 500);
  let status = String(row.status ?? "open");
  if (typeof patch.status === "string" && patch.status) status = ["open", "doing", "done", "cancel", "pause"].includes(patch.status) ? patch.status : storeStatus(patch.status);
  if (typeof patch.progress === "number" && Number.isFinite(patch.progress)) {
    const progress = Math.max(0, Math.min(100, Math.round(patch.progress)));
    next.progress = progress;
    if (progress >= 100) status = "done";
    else if (progress > 0 && (status === "open" || status === "done")) status = "doing";
  }
  if (status === "doing" && row.status === "done" && next.progress === undefined && Number(row.progress) === 100) next.progress = 90;
  if (patch.requestCompletion === true || (!canConfirm(user, projectId, row) && status === "done" && row.status !== "done")) {
    status = "doing";
    next.progress = 100;
  }
  if (status === "done" && row.status !== "done") { next.progress = 100; next.done_at = new Date().toISOString(); }
  if (status !== "done" && row.status === "done") next.done_at = null;
  const wasReview = bucketOf(String(row.status), row.progress == null ? null : Number(row.progress)) === "review";
  const nowReview = status === "doing" && (next.progress ?? (row.progress == null ? null : Number(row.progress))) === 100;
  let askReview = "";
  if (nowReview && !wasReview) {
    const stage = firstStage(list || peopleOf(row));
    next.review_stage = stage;
    askReview = stage ? (list || peopleOf(row)).find((person) => person.role === stage)?.name || "" : String(row.created_name ?? "");
  } else if (!nowReview && stageOf(row)) next.review_stage = "";
  if (status !== row.status) next.status = status;
  if (Object.keys(next).length) {
    next.updated_at = new Date().toISOString();
    const { error } = await client().from("hub_tasks").update(next).eq("id", taskId).eq("project_id", projectId);
    if (error) throw new Error("Không lưu được việc");
  }
  if (list) await savePeople(taskId, list, await userIds());
  else if (typeof next.progress === "number" && row._people) {
    const lead = peopleOf(row).find((person) => person.role === "lead");
    if (lead) await client().from("hub_task_people").update({ progress: next.progress, updated_at: new Date().toISOString() }).eq("task_id", taskId).eq("name", lead.name);
  }
  const note = text(patch.note, 480);
  if (note) await comment(user, taskId, `Ghi chú tiến độ: ${note}`);
  if (askReview) await notify(projectId, [askReview], "review", taskId, user.name, `${user.name} báo xong: ${String(row.title)}`, note || "Chờ bạn xác nhận.");
  await log(user, projectId, "Cập nhật việc", `${String(row.title)} · ${next.status || status}`);
  const fresh = await oneTask(taskId, projectId);
  if (!fresh) throw new Error("Không thấy việc");
  const nextAll = all.map((item) => item.id === fresh.id ? fresh : item);
  const links = related(user, fresh, nextAll);
  return bundle(user, projectId, present(fresh, user, nextAll), links.parent, links.children, peer);
}

/** Tiến độ riêng của một người: người chính cập nhật luôn tiến độ chung, người phối hợp chỉ cập nhật phần mình. */
async function myProgress(user: HubUser, projectId: string, taskId: string, value: unknown, noteValue: unknown) {
  const all = await readRows(projectId);
  const row = all.find((item) => String(item.id) === taskId) || null;
  if (!row || !canSee(user, row, all)) throw new AccessDenied("Bạn không có quyền với việc này.");
  const rights = permissions(user, projectId);
  if (!rights.A2 && !rights.D1) throw new AccessDenied("Bạn không có quyền A2 để cập nhật tiến độ.");
  const person = peopleOf(row).find((item) => item.name === user.name && isWorker(item.role));
  if (!person) throw new AccessDenied("Bạn không phải người làm việc này.");
  const raw = Number(value);
  if (!Number.isFinite(raw)) throw new Error("Tiến độ không hợp lệ.");
  const progress = Math.max(0, Math.min(100, Math.round(raw)));
  const note = text(noteValue, 400);
  if (person.role === "lead") return updateTask(user, projectId, taskId, { progress, ...(note ? { note } : {}) });
  const now = new Date().toISOString();
  const { error } = await client().from("hub_task_people").upsert({ task_id: taskId, name: user.name, user_id: user.id, role: "support", progress, note: note || person.note, done_at: progress === 100 ? now : null, updated_at: now }, { onConflict: "task_id,name" });
  if (error) throw new Error("Không lưu được tiến độ");
  if (String(row.status) === "open" && progress > 0) await client().from("hub_tasks").update({ status: "doing", updated_at: now }).eq("id", taskId).eq("project_id", projectId);
  await comment(user, taskId, `Phần của ${user.name}: ${progress}%${note ? ` · ${note}` : ""}`);
  await log(user, projectId, "Cập nhật phần việc", `${String(row.title)} · ${user.name} ${progress}%`);
  return { ok: true };
}

/**
 * Xác nhận hoặc trả lại việc đang chờ duyệt.
 * notifyUp: sau khi xác nhận có báo cho cấp trên không. Kiểm tra xác nhận + báo lên → chuyển sang chờ người báo cáo;
 * không báo → việc xong luôn. Người báo cáo / người giao xác nhận → xong, báo lên người giao nếu được chọn.
 */
async function reviewTask(user: HubUser, projectId: string, taskId: string, decision: unknown, noteValue: unknown, notifyUp?: unknown) {
  const all = await readRows(projectId);
  const row = all.find((item) => String(item.id) === taskId) || null;
  if (!row || !canSee(user, row, all)) throw new AccessDenied("Bạn không có quyền với việc này.");
  if (bucketOf(String(row.status), row.progress == null ? null : Number(row.progress)) !== "review") throw new Error("Việc này không ở trạng thái chờ duyệt.");
  if (!canConfirm(user, projectId, row)) throw new AccessDenied(`Việc đang chờ ${reviewerOf(row) || "người giao"} xác nhận.`);
  const note = text(noteValue, 400);
  const now = new Date().toISOString();
  const approve = decision === "approve";
  if (!approve && decision !== "return") throw new Error("Chọn duyệt hoặc trả lại.");
  if (!approve && !note) throw new Error("Ghi lý do trả lại.");
  const people = peopleOf(row);
  const title = String(row.title);
  const workers = people.filter((person) => isWorker(person.role)).map((person) => person.name);
  const stage = stageOf(row);
  const up = nextUp(stage, people, String(row.created_name ?? ""), user.name);
  const reporter = people.find((person) => person.role === "reporter")?.name || "";
  const escalate = approve && notifyUp === true && stage === "supervisor" && reporter && reporter !== user.name && !hasRole(user, row, "reporter");
  if (escalate) {
    const { error } = await client().from("hub_tasks").update({ review_stage: "reporter", updated_at: now }).eq("id", taskId).eq("project_id", projectId);
    if (error) throw new Error("Không lưu được việc");
    await comment(user, taskId, `Kiểm tra đã xác nhận${note ? `: ${note}` : "."} Chuyển ${reporter} xác nhận.`);
    await notify(projectId, [reporter], "review", taskId, user.name, `${user.name} đã kiểm tra: ${title}`, note || "Chờ bạn xác nhận.");
    await notify(projectId, workers, "notify", taskId, user.name, `${user.name} đã kiểm tra: ${title}`, `Chuyển ${reporter} xác nhận.`);
    await log(user, projectId, "Kiểm tra việc", title);
    return { ok: true, stage: "reporter" };
  }
  const progress = approve ? 100 : 90;
  const { error } = await client().from("hub_tasks").update({ status: approve ? "done" : "doing", progress, done_at: approve ? now : null, review_stage: "", updated_at: now }).eq("id", taskId).eq("project_id", projectId);
  if (error) throw new Error("Không lưu được việc");
  const lead = people.find((person) => person.role === "lead");
  if (lead && row._people) await client().from("hub_task_people").update({ progress, updated_at: now }).eq("task_id", taskId).eq("name", lead.name);
  await comment(user, taskId, approve ? `Đã xác nhận hoàn thành${note ? `: ${note}` : "."}` : `Trả lại để làm tiếp: ${note}`);
  if (approve) {
    await notify(projectId, workers, "done", taskId, user.name, `${user.name} xác nhận xong: ${title}`, note);
    if (notifyUp === true && up) await notify(projectId, [up], "notify", taskId, user.name, `Đã hoàn thành: ${title}`, `${user.name} đã xác nhận${note ? `: ${note}` : "."}`);
  } else {
    const below = stage === "reporter" ? people.filter((person) => person.role === "supervisor").map((person) => person.name) : [];
    await notify(projectId, [...workers, ...below], "return", taskId, user.name, `${user.name} trả lại: ${title}`, note);
  }
  await log(user, projectId, approve ? "Duyệt việc" : "Trả lại việc", title);
  return { ok: true, stage: "" };
}

function boardItem(user: HubUser, projectId: string, row: Row, all: Row[], visible: Set<string>, comments: Map<string, number>) {
  const rights = permissions(user, projectId);
  const list = peopleOf(row);
  const mine = list.find((person) => person.name === user.name) || null;
  const peer = !mine && sameBranch(user, row, all);
  const shown = seeCoworkers(user, row) ? list : list.filter((person) => person.role === "lead" || person.name === user.name);
  const status = String(row.status ?? "open");
  const progress = row.progress == null || row.progress === "" ? (status === "done" ? 100 : 0) : Number(row.progress);
  const bucket = bucketOf(status, progress);
  const confirm = canConfirm(user, projectId, row);
  const id = String(row.id);
  const stage = stageOf(row);
  return {
    id,
    title: String(row.title ?? ""),
    description: String(row.detail ?? ""),
    parentId: row.parent_id && visible.has(String(row.parent_id)) ? String(row.parent_id) : "",
    parentTitle: row.parent_id ? String(all.find((item) => String(item.id) === String(row.parent_id))?.title ?? "") : "",
    people: shown,
    assignedBy: String(row.created_name ?? ""),
    bucket,
    deadline: String(row.due ?? "").slice(0, 10),
    priority: String(row.priority || PRIORITIES[1]),
    progress,
    team: String(row.team ?? ""),
    batchId: String(row.batch_id ?? ""),
    createdAt: String(row.created_at ?? ""),
    doneAt: String(row.done_at ?? ""),
    childCount: all.filter((item) => String(item.parent_id ?? "") === id && visible.has(String(item.id))).length,
    comments: comments.get(id) || 0,
    myRole: mine?.role || "",
    iAssigned: String(row.created_by ?? "") === user.id,
    tag: String(row.tag ?? ""),
    stage,
    reviewer: bucket === "review" ? reviewerOf(row) : "",
    upName: bucket === "review" && confirm ? nextUp(stage, list, String(row.created_name ?? ""), user.name) : "",
    canProgress: Boolean(mine && isWorker(mine.role) && (rights.A2 || rights.D1)),
    canStatus: Boolean(rights.D1 || (mine?.role === "lead" && rights.A2)),
    canEdit: Boolean(rights.D1),
    canDeadline: Boolean(rights.D1 || (peer && rights.B5)),
    canPeople: Boolean(rights.D1 || (peer && rights.B8)),
    canReview: bucket === "review" && confirm,
    canConfirm: confirm,
    canDelete: hasPermission(user, projectId, "task.manage"),
    canChat: Boolean(rights.C2 || (rights.A3 && (mine || String(row.created_name ?? "") === user.name)) || (peer && rights.B2)),
    canSub: Boolean(rights.D3),
  };
}

/** Số tin trao đổi của từng việc: chỉ đọc cột task_id, không tải nội dung tin. */
async function commentCounts(ids: string[]) {
  const counts = new Map<string, number>();
  for (let start = 0; start < ids.length; start += 200) {
    const group = ids.slice(start, start + 200);
    const result = await client().from("hub_task_comments").select("task_id").in("task_id", group).limit(20000);
    if (result.error) throw new Error("Không đọc được trao đổi công việc");
    for (const item of (result.data || []) as Row[]) counts.set(String(item.task_id), (counts.get(String(item.task_id)) || 0) + 1);
  }
  return counts;
}

async function loadBoard(user: HubUser, projectId: string) {
  const [all, context] = await Promise.all([readRows(projectId), assignContext(user, projectId)]);
  const rows = visibleRows(user, projectId, all);
  const visible = new Set(rows.map((row) => String(row.id)));
  const counts = await commentCounts([...visible]);
  return {
    ...context,
    tasks: rows.map((row) => boardItem(user, projectId, row, all, visible, counts)),
  };
}

/** Dự án có Giao việc mà người này mở được; canCreate = được giao việc trong dự án đó. */
function taskProjects(user: HubUser) {
  return projectsFor(user)
    .filter((project) => canOpenModule(user, "tasks", project.id) && hasPermission(user, project.id, "task.read"))
    .map((project) => ({ id: project.id, name: project.name, canCreate: hasPermission(user, project.id, "task.create") && Boolean(permissions(user, project.id).D2) }));
}

/** Bảng việc của mọi dự án người này mở được (mặc định của Giao việc). Mỗi việc mang theo dự án của nó. */
async function loadAllBoards(user: HubUser, current: string) {
  const projects = taskProjects(user);
  const boards = await Promise.all(projects.map(async (project) => ({ project, board: await loadBoard(user, project.id) })));
  const here = boards.find((item) => item.project.id === current) || boards[0];
  if (!here) throw new AccessDenied("Bạn chưa được mở Giao việc ở dự án nào.");
  const people = new Map<string, { name: string; role: string; email: string }>();
  for (const item of boards) for (const person of item.board.directory) if (!people.has(person.name)) people.set(person.name, person);
  return {
    ...here.board,
    me: { ...here.board.me, canCreate: projects.some((project) => project.canCreate), canSub: boards.some((item) => item.board.me.canSub) },
    directory: [...people.values()],
    directories: Object.fromEntries(boards.map((item) => [item.project.id, item.board.directory])),
    tasks: boards.flatMap((item) => item.board.tasks.map((task) => ({ ...task, projectId: item.project.id, projectName: item.project.name }))),
  };
}

/** Những gì cần để giao việc (bảng việc và hộp thư dùng chung). */
async function assignContext(user: HubUser, projectId: string) {
  const rights = permissions(user, projectId);
  return {
    project: projectId,
    projects: taskProjects(user),
    me: { name: user.name, canCreate: Boolean(rights.D2), canSub: Boolean(rights.D3), canManage: hasPermission(user, projectId, "task.manage"), seesAll: Boolean(rights.C1) },
    today: today(),
    ...await Promise.all([directory(user, projectId), templates(projectId)]).then(([people, list]) => ({ directory: people, templates: list })),
  };
}

type Template = { id: string; name: string; title: string; detail: string; days: number; priority: string; shared: boolean; createdBy: string };

async function templates(projectId: string): Promise<Template[]> {
  const { data, error } = await client().from("hub_task_templates").select("*").eq("active", true).or(`project_id.is.null,project_id.eq.${projectId}`).order("name");
  if (error) {
    if (error.code === "42P01" || /hub_task_templates/.test(error.message || "")) return [];
    throw new Error("Không đọc được mẫu việc");
  }
  return ((data || []) as Row[]).map((row) => ({
    id: String(row.id), name: String(row.name ?? ""), title: String(row.title || row.name || ""), detail: String(row.detail ?? ""),
    days: Number(row.days) || 0, priority: String(row.priority || PRIORITIES[1]), shared: row.project_id == null, createdBy: String(row.created_by ?? ""),
  }));
}

/** Lưu một việc thường làm thành mẫu (tag) cho dự án này. */
async function saveTemplate(user: HubUser, projectId: string, data: Record<string, unknown>) {
  if (!permissions(user, projectId).D2) throw new AccessDenied("Bạn không có quyền D2 để tạo mẫu việc.");
  const name = text(data.name, 60);
  if (!name) throw new Error("Nhập tên mẫu (tag).");
  const days = Math.max(0, Math.min(365, Math.round(Number(data.days) || 0)));
  const existing = (await templates(projectId)).find((item) => item.name.toLocaleLowerCase("vi") === name.toLocaleLowerCase("vi"));
  if (existing) throw new Error(`Đã có mẫu "${existing.name}".`);
  const id = crypto.randomUUID();
  const { error } = await client().from("hub_task_templates").insert({
    id, project_id: projectId, name, title: text(data.title, 120) || name, detail: text(data.description, 3000), days,
    priority: text(data.priority, 40) || PRIORITIES[1], created_by: user.id, created_name: user.name,
  });
  if (error) throw new Error("Không lưu được mẫu việc");
  await log(user, projectId, "Tạo mẫu việc", name);
  return { id };
}

/** Ẩn mẫu: người tạo mẫu hoặc quản lý giao việc; mẫu dùng chung mọi dự án chỉ quản lý ẩn được. */
async function removeTemplate(user: HubUser, projectId: string, id: string) {
  const item = (await templates(projectId)).find((template) => template.id === id);
  if (!item) throw new Error("Không thấy mẫu việc.");
  const manage = hasPermission(user, projectId, "task.manage");
  if (!(manage || (!item.shared && item.createdBy === user.id))) throw new AccessDenied("Chỉ người tạo mẫu hoặc quản lý giao việc được xóa mẫu.");
  let query = client().from("hub_task_templates").update({ active: false }).eq("id", id);
  query = item.shared ? query.is("project_id", null) : query.eq("project_id", projectId);
  const { error } = await query;
  if (error) throw new Error("Không xóa được mẫu việc");
  await log(user, projectId, "Xóa mẫu việc", item.name);
  return { ok: true };
}


async function openTask(user: HubUser, projectId: string, taskId: string) {
  const [all, notes] = await Promise.all([readRows(projectId), readComments([taskId])]);
  const row = all.find((item) => String(item.id) === taskId) || null;
  if (!row || !canSee(user, row, all)) throw new AccessDenied("Bạn không có quyền xem việc này.");
  const rows = visibleRows(user, projectId, all);
  const visible = new Set(rows.map((item) => String(item.id)));
  const comments = notes.map((item) => ({ id: String(item.id), author: String(item.name ?? ""), body: String(item.text ?? ""), at: String(item.at ?? ""), time: clock(String(item.at ?? "")) }));
  const counts = new Map([[taskId, comments.length]]);
  return {
    task: boardItem(user, projectId, row, all, visible, counts),
    managerNote: permissions(user, projectId).C1 || String(row.created_by ?? "") === user.id ? String(row.manager_note ?? "") : "",
    children: rows.filter((item) => String(item.parent_id ?? "") === taskId).map((item) => boardItem(user, projectId, item, all, visible, new Map())),
    comments,
  };
}
async function postChat(user: HubUser, projectId: string, taskId: string, textBody: unknown, submission?: unknown) {
  const body = text(textBody, 500);
  if (!body) throw new Error("Nội dung trống.");
  const all = await readRows(projectId);
  const row = all.find((item) => String(item.id) === taskId) || null;
  if (!row || !canSee(user, row, all)) throw new Error("Bạn không có quyền chat trong dự án này.");
  const task = present(row, user, all);
  const rights = permissions(user, projectId);
  const own = task.people.includes(user.name);
  const peer = !own && sameBranch(user, row, all);
  if (!(rights.C2 || (rights.A3 && (own || task.assignedBy === user.name)) || (peer && rights.B2))) throw new Error("Bạn không có quyền chat trong dự án này.");
  const supplied = typeof submission === "string" ? submission : "";
  if (supplied && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(supplied)) throw new Error("Mã gửi tin không hợp lệ.");
  const id = supplied || crypto.randomUUID();
  const at = new Date().toISOString();
  const { error } = await client().from("hub_task_comments").insert({
    id,
    task_id: taskId,
    at,
    by_id: user.id,
    name: user.name,
    text: body,
  });
  if (error) {
    if (supplied && error.code === "23505") {
      const existing = await client().from("hub_task_comments").select("*").eq("id", id).eq("task_id", taskId).eq("by_id", user.id).maybeSingle();
      if (!existing.error && existing.data && existing.data.text === body) {
        return { id, projectId: taskId, taskId, author: user.name, body, at: String(existing.data.at), time: clock(String(existing.data.at)) };
      }
    }
    throw new Error("Không gửi được chat");
  }
  await log(user, projectId, "Trao đổi việc", String(row.title));
  await notify(projectId, [...namesOf(row), String(row.created_name ?? "")], "comment", taskId, user.name, `${user.name} nhắn: ${String(row.title)}`, body.slice(0, 200));
  return { id, projectId: taskId, taskId, author: user.name, body, at, time: clock(at) };
}

export async function taskCall(name: string, args: unknown[], user: HubUser, projectId: string) {
  requireModule(user, "tasks", projectId);
  const permission = ({deleteWorkspaceTask:"task.manage",loadWorkspace:"task.read",getTaskBundle:"task.read",createWorkspaceTask:"task.create",updateWorkspaceTask:"task.update",postChat:"task.reply",logoutAccount:"task.read",loadBoard:"task.read",loadAllBoards:"task.read",openTask:"task.read",createTasks:"task.create",myProgress:"task.update",reviewTask:"task.update",assignContext:"task.read",saveTemplate:"task.create",removeTemplate:"task.create"} as Record<string,string>)[name];
  if (!permission) throw new AccessDenied("Thao tác giao việc chưa được cấp quyền.");
  requirePermission(user, projectId, permission);
  if (name === "deleteWorkspaceTask") {
    const id = String(args[1] ?? "");
    const rows = await readRows(projectId);
    const row = rows.find(item => String(item.id) === id);
    if (!row || !canSee(user, row, rows)) throw new AccessDenied("Không có quyền với công việc này.");
    if (rows.some(item => String(item.parent_id ?? "") === id)) throw new Error("Xóa các công việc con trước khi xóa việc cha.");
    const { error } = await client().from("hub_tasks").delete().eq("id", id).eq("project_id", projectId);
    if (error) throw new Error("Chưa xóa được công việc. Hãy thử lại.");
    await log(user, projectId, "Xóa công việc", String(row.title));
    return { success: true };
  }
  if (name === "loadWorkspace") return loadWorkspace(user, projectId);
  if (name === "loadBoard") return loadBoard(user, projectId);
  if (name === "loadAllBoards") return loadAllBoards(user, projectId);
  if (name === "openTask") return openTask(user, projectId, String(args[1] ?? ""));
  if (name === "createTasks") return createTasks(user, projectId, (args[1] || {}) as Record<string, unknown>);
  if (name === "myProgress") return myProgress(user, projectId, String(args[1] ?? ""), args[2], args[3]);
  if (name === "reviewTask") return reviewTask(user, projectId, String(args[1] ?? ""), args[2], args[3], args[4]);
  if (name === "assignContext") return assignContext(user, projectId);
  if (name === "saveTemplate") return saveTemplate(user, projectId, (args[1] || {}) as Record<string, unknown>);
  if (name === "removeTemplate") return removeTemplate(user, projectId, String(args[1] ?? ""));
  if (name === "createWorkspaceTask") return createTask(user, projectId, (args[1] || {}) as Record<string, unknown>);
  if (name === "updateWorkspaceTask") return updateTask(user, projectId, String(args[1] ?? ""), (args[2] || {}) as Record<string, unknown>);
  if (name === "postChat") return postChat(user, projectId, String(args[1] ?? ""), args[2], args[3]);
  if (name === "getTaskBundle") {
    const all = await readRows(projectId);
    const row = all.find((item) => String(item.id) === String(args[1] ?? "")) || null;
    if (!row || !canSee(user, row, all)) throw new Error("Bạn không có quyền xem task này.");
    const links = related(user, row, all);
    const peer = !onTask(user, row) && sameBranch(user, row, all);
    return bundle(user, projectId, present(row, user, all), links.parent, links.children, peer);
  }
  if (name === "logoutAccount") return { ok: true };
  if (name === "archiveChatMessage" || name === "deleteChatMessage" || name === "archiveProjectChat" || name === "deleteProjectChat") {
    throw new Error("Lưu trữ và xóa chat chưa ghi được từ web này.");
  }
  throw new Error(`${name} chưa có trên web này.`);
}
