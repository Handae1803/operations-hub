"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BUCKET_LABEL, BULK_LIMIT, DUE_LABEL, PRIORITIES, ROLE_LABEL, addDays, daysLeft, dueGroup, isClosed, isWorker, parseBulk,
  type DueGroup, type ReviewStage, type TaskBucket, type TaskPerson, type TaskRole,
} from "@/lib/task-board-rules";

export type Item = {
  id: string; title: string; description: string; parentId: string; parentTitle: string; people: TaskPerson[]; assignedBy: string;
  bucket: TaskBucket; deadline: string; priority: string; progress: number; team: string; batchId: string; createdAt: string; doneAt: string;
  childCount: number; comments: number; myRole: TaskRole | ""; iAssigned: boolean; tag: string; stage: ReviewStage; reviewer: string; upName: string;
  projectId?: string; projectName?: string;
  canProgress: boolean; canStatus: boolean; canEdit: boolean; canDeadline: boolean; canPeople: boolean; canReview: boolean; canConfirm: boolean; canDelete: boolean; canChat: boolean; canSub: boolean;
};
export type Me = { name: string; canCreate: boolean; canSub: boolean; canManage: boolean; seesAll: boolean };
export type Person = { name: string; role: string; email?: string };
export type Template = { id: string; name: string; title: string; detail: string; days: number; priority: string; shared: boolean; createdBy: string };
export type ProjectChoice = { id: string; name: string; canCreate: boolean };
type Board = AssignContext & { directories?: Record<string, Person[]>; tasks: Item[] };
type Comment = { id: string; author: string; body: string; at: string; time: string };
type Detail = { task: Item; managerNote: string; children: Item[]; comments: Comment[] };
type View = "mine" | "kanban" | "people" | "due";
type Pick = { name: string; role: TaskRole };

const VIEWS: Array<{ id: View; label: string }> = [
  { id: "mine", label: "Việc của tôi" },
  { id: "kanban", label: "Bảng Kanban" },
  { id: "people", label: "Theo người" },
  { id: "due", label: "Theo hạn" },
];
const COLUMNS: TaskBucket[] = ["open", "doing", "review", "done"];

/** Gọi API Giao việc ở dự án đang chọn đầu trang. */
export async function api<T>(fn: string, ...args: unknown[]): Promise<T> {
  return apiAt<T>("", fn, ...args);
}
/** Gọi API Giao việc ở một dự án cụ thể (việc của dự án khác khi xem Mọi dự án). */
export async function apiAt<T>(project: string, fn: string, ...args: unknown[]): Promise<T> {
  const res = await fetch("/api/tasks", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ fn, args: [null, ...args], ...(project ? { project } : {}) }) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.success === false) throw new Error(json?.error || "Không xử lý được yêu cầu.");
  return json as T;
}

function vnDay(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}` : "—";
}
function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts.length > 1 ? parts[parts.length - 2][0] : "") + (parts[parts.length - 1]?.[0] || "")).toUpperCase();
}
function priorityClass(priority: string) {
  return priority.includes("Cao") ? "hi" : priority.includes("Thấp") ? "lo" : "mid";
}
function lead(item: Item) {
  return item.people.find((person) => person.role === "lead")?.name || "";
}

function DueChip({ item, today }: { item: Item; today: string }) {
  if (!item.deadline) return <span className="tb-due none">Không hạn</span>;
  if (isClosed(item.bucket)) return <span className="tb-due">{vnDay(item.deadline)}</span>;
  const left = daysLeft(item.deadline, today);
  if (left == null) return <span className="tb-due">{item.deadline}</span>;
  if (left < 0) return <span className="tb-due late">Trễ {-left} ngày</span>;
  if (left === 0) return <span className="tb-due soon">Hạn hôm nay</span>;
  if (left <= 2) return <span className="tb-due soon">Còn {left} ngày</span>;
  return <span className="tb-due">{vnDay(item.deadline)}</span>;
}

function Avatars({ people }: { people: TaskPerson[] }) {
  return (
    <span className="tb-avatars">
      {people.filter((person) => isWorker(person.role)).slice(0, 4).map((person) => (
        <span key={person.name} className={person.role === "lead" ? "tb-av lead" : "tb-av"} title={`${person.name} · ${ROLE_LABEL[person.role]} · ${person.progress}%`}>{initials(person.name)}</span>
      ))}
      {people.filter((person) => isWorker(person.role)).length > 4 ? <span className="tb-av more">+{people.filter((person) => isWorker(person.role)).length - 4}</span> : null}
    </span>
  );
}

function Card({ item, today, onOpen, draggable, onDragStart, showProject }: { item: Item; today: string; onOpen: (id: string) => void; draggable?: boolean; onDragStart?: (id: string) => void; showProject?: boolean }) {
  return (
    <button type="button" className={`tb-card p-${priorityClass(item.priority)}${item.bucket === "pause" ? " paused" : ""}`} onClick={() => onOpen(item.id)}
      draggable={draggable} onDragStart={(event) => { event.dataTransfer.setData("text/plain", item.id); onDragStart?.(item.id); }}>
      {showProject && item.projectName ? <span className="tb-card-proj">{item.projectName}</span> : null}
      {item.parentTitle ? <span className="tb-parent">↳ {item.parentTitle}</span> : null}
      {item.tag ? <span className="tb-card-tag">#{item.tag}</span> : null}
      <strong>{item.title}</strong>
      <span className="tb-card-meta">
        <span className="tb-lead">{lead(item) || "—"}{item.people.filter((p) => p.role === "support").length ? ` +${item.people.filter((p) => p.role === "support").length}` : ""}</span>
        <DueChip item={item} today={today} />
      </span>
      <span className="tb-bar" aria-label={`Tiến độ ${item.progress}%`}><span style={{ width: `${item.progress}%` }} /></span>
      <span className="tb-card-foot">
        <Avatars people={item.people} />
        <span className="tb-counts">
          {item.bucket === "pause" ? <span className="tb-tag">Tạm dừng</span> : null}
          {item.myRole ? <span className="tb-tag me">{ROLE_LABEL[item.myRole]}</span> : null}
          {item.childCount ? <span title="Việc con">☰ {item.childCount}</span> : null}
          {item.comments ? <span title="Trao đổi">💬 {item.comments}</span> : null}
          <span>{item.progress}%</span>
        </span>
      </span>
    </button>
  );
}

function PeoplePicker({ directory, value, onChange }: { directory: Person[]; value: Pick[]; onChange: (next: Pick[]) => void }) {
  const [q, setQ] = useState("");
  const roleOf = (name: string) => value.find((item) => item.name === name)?.role || "";
  function set(name: string, role: TaskRole | "") {
    let next = value.filter((item) => item.name !== name);
    if (role === "lead") next = next.map((item) => item.role === "lead" ? { ...item, role: "support" as TaskRole } : item);
    if (role) next = role === "lead" ? [{ name, role }, ...next] : [...next, { name, role }];
    onChange(next);
  }
  const needle = q.trim().toLocaleLowerCase("vi");
  const list = directory.filter((person) => !needle || person.name.toLocaleLowerCase("vi").includes(needle) || (person.email || "").includes(needle));
  return (
    <div className="tb-picker">
      <div className="tb-picked">
        {value.length ? value.map((item) => (
          <span key={item.name} className={`tb-chip ${item.role}`}>{item.name} · {ROLE_LABEL[item.role]}<button type="button" aria-label={`Bỏ ${item.name}`} onClick={() => set(item.name, "")}>×</button></span>
        )) : <span className="tb-muted">Chưa chọn ai.</span>}
      </div>
      <input type="search" placeholder="Tìm theo tên hoặc email…" value={q} onChange={(event) => setQ(event.target.value)} aria-label="Tìm người" />
      <div className="tb-picker-list">
        {list.map((person) => (
          <div key={person.name} className="tb-picker-row">
            <span className="tb-pick-name">{person.name} <small>{person.role}</small>{person.email ? <em>{person.email}</em> : null}</span>
            <span className="tb-seg" role="group" aria-label={`Vai trò của ${person.name}`}>
              {(["lead", "support", "watch"] as TaskRole[]).map((role) => (
                <button key={role} type="button" className={roleOf(person.name) === role ? "on" : ""} aria-pressed={roleOf(person.name) === role} onClick={() => set(person.name, roleOf(person.name) === role ? "" : role)}>{ROLE_LABEL[role]}</button>
              ))}
            </span>
          </div>
        ))}
        {!list.length ? <p className="tb-muted">Không thấy người phù hợp.</p> : null}
      </div>
    </div>
  );
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="tb-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={wide ? "tb-modal wide" : "tb-modal"} role="dialog" aria-modal="true" aria-label={title}>
        <div className="tb-modal-head"><h2>{title}</h2><button type="button" className="tb-x" aria-label="Đóng" onClick={onClose}>×</button></div>
        {children}
      </div>
    </div>
  );
}

export type AssignContext = { me: Me; today: string; directory: Person[]; templates: Template[]; project: string; projects: ProjectChoice[]; directories?: Record<string, Person[]> };

export function CreateForm({ board: given, parent, onDone, onClose, defaultProject = "" }: { board: AssignContext; parent: Item | null; onDone: (ids: string[]) => void; onClose: () => void; defaultProject?: string }) {
  // Giao trong một dự án: chọn dự án trước; danh sách người và mẫu việc theo dự án đó.
  const choices = (given.projects || []).filter((item) => item.canCreate);
  const start = parent?.projectId || (choices.some((item) => item.id === defaultProject) ? defaultProject : "") || (choices.some((item) => item.id === given.project) ? given.project : choices[0]?.id) || given.project;
  const [project, setProject] = useState(start);
  const [board, setBoard] = useState<AssignContext>(() => ({ ...given, directory: given.directories?.[given.project] || given.directory }));
  const [boardFor, setBoardFor] = useState(given.project);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [people, setPeople] = useState<Pick[]>([]);
  const [deadline, setDeadline] = useState(parent?.deadline || "");
  const [priority, setPriority] = useState<string>(PRIORITIES[1]);
  const [each, setEach] = useState(false);
  const [tag, setTag] = useState<Template | null>(null);
  const [templates, setTemplates] = useState<Template[]>(board.templates || []);
  const [reporter, setReporter] = useState(board.me.name);
  const [hasSupervisor, setHasSupervisor] = useState(false);
  const [supervisor, setSupervisor] = useState("");
  const [saveAs, setSaveAs] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const workers = people.filter((item) => isWorker(item.role));
  const names = board.directory.map((person) => person.name);
  useEffect(() => {
    if (project === boardFor) return;
    let live = true;
    apiAt<AssignContext>(project, "assignContext").then((next) => {
      if (!live) return;
      setBoard(next); setBoardFor(project); setTemplates(next.templates || []);
      setPeople([]); setSupervisor(""); setHasSupervisor(false); setReporter(next.me.name); setTag(null);
    }).catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [project, boardFor]);
  const ready = project === boardFor;
  function useTemplate(item: Template) {
    if (tag?.id === item.id) { setTag(null); return; }
    setTag(item);
    setTitle(item.title || item.name);
    if (item.detail) setDescription(item.detail);
    if (item.days) setDeadline(addDays(board.today, item.days));
    if (item.priority) setPriority(item.priority);
    setError("");
  }
  async function dropTemplate(item: Template) {
    if (!confirm(`Xóa mẫu "${item.name}"?`)) return;
    try { await apiAt(project, "removeTemplate", item.id); setTemplates((list) => list.filter((t) => t.id !== item.id)); if (tag?.id === item.id) setTag(null); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return setError("Nhập tên việc.");
    if (!workers.length) return setError("Chọn ít nhất một người làm.");
    if (!deadline) return setError("Chọn hạn hoàn thành.");
    const sup = hasSupervisor ? supervisor : "";
    if (hasSupervisor && !sup) return setError("Chọn người kiểm tra.");
    if (workers.some((w) => w.name === reporter || w.name === sup)) return setError("Người báo cáo, người kiểm tra phải khác người làm.");
    if (sup && sup === reporter) return setError("Người kiểm tra phải khác người báo cáo.");
    if (saveAs && !saveName.trim()) return setError("Nhập tên mẫu.");
    const chain = [...(sup ? [{ name: sup, role: "supervisor" }] : []), ...(reporter ? [{ name: reporter, role: "reporter" }] : [])];
    const watchers = people.filter((item) => item.role === "watch" && item.name !== sup && item.name !== reporter);
    const base = { title: title.trim(), description, deadline, priority, parentId: parent?.id || "", tag: tag?.name || "", templateId: tag?.id || "" };
    const items = each && workers.length > 1
      ? workers.map((worker) => ({ ...base, people: [{ name: worker.name, role: "lead" }, ...watchers, ...chain] }))
      : [{ ...base, people: [...workers, ...watchers, ...chain] }];
    setBusy(true); setError("");
    try {
      const result = await apiAt<{ ids: string[] }>(project, "createTasks", { items });
      if (saveAs) {
        const days = Math.max(0, Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${board.today}T00:00:00Z`)) / 86400000));
        try { await apiAt(project, "saveTemplate", { name: saveName.trim(), title: title.trim(), description, days, priority }); }
        catch (e) { alert(`Đã giao việc, chưa lưu được mẫu: ${e instanceof Error ? e.message : String(e)}`); }
      }
      onDone(result.ids);
    }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  const sup = hasSupervisor ? supervisor : "";
  const leadName = workers.find((w) => w.role === "lead")?.name || workers[0]?.name || "Người làm";
  return (
    <Modal title={parent ? `Thêm việc con · ${parent.title}` : "Giao việc"} onClose={onClose} wide>
      <form className="tb-form" onSubmit={submit}>
        {choices.length > 1 && !parent ? (
          <label className="tb-project-pick">Dự án<select value={project} onChange={(event) => { setProject(event.target.value); setError(""); }}>{choices.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        ) : null}
        {!ready ? <p className="tb-muted">Đang tải người và mẫu của dự án…</p> : null}
        {templates.length ? (
          <div className="tb-templates" role="group" aria-label="Mẫu việc">
            <span className="tb-tpl-label">Mẫu</span>
            {templates.map((item) => (
              <span key={item.id} className={tag?.id === item.id ? "tb-tpl on" : "tb-tpl"}>
                <button type="button" aria-pressed={tag?.id === item.id} onClick={() => useTemplate(item)} title={item.days ? `Hạn mặc định ${item.days} ngày` : ""}>#{item.name}</button>
                {board.me.canManage || !item.shared ? <button type="button" className="tb-tpl-x" aria-label={`Xóa mẫu ${item.name}`} onClick={() => void dropTemplate(item)}>×</button> : null}
              </span>
            ))}
          </div>
        ) : null}
        <label data-tour="tasks-form-title">Tên việc<input autoFocus value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="Ví dụ: Kiểm tra máy bơm tầng hầm B2" /></label>
        <label>Mô tả<textarea className="tb-desc-input" value={description} maxLength={3000} rows={5} onChange={(event) => setDescription(event.target.value)} placeholder="Yêu cầu, kết quả cần có…" /></label>
        <div className="tb-form-row">
          <label>Hạn hoàn thành<input type="date" value={deadline} min={board.today} onChange={(event) => setDeadline(event.target.value)} /></label>
          <label>Ưu tiên<select value={priority} onChange={(event) => setPriority(event.target.value)}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></label>
        </div>
        <fieldset><legend>Người làm</legend><PeoplePicker directory={board.directory} value={people} onChange={setPeople} /></fieldset>
        {workers.length > 1 ? (
          <label className="tb-check"><input type="checkbox" checked={each} onChange={(event) => setEach(event.target.checked)} />Tách thành {workers.length} việc, mỗi người một việc</label>
        ) : null}
        <fieldset className="tb-chain-box"><legend>Duyệt kết quả</legend>
          <div className="tb-form-row">
            <label>Báo cáo cho<select value={reporter} onChange={(event) => setReporter(event.target.value)}><option value="">— Người giao ({board.me.name}) —</option>{names.map((name) => <option key={name} value={name}>{name}{name === board.me.name ? " (tôi)" : ""}</option>)}</select></label>
            <div className="tb-sup">
              <label className="tb-check"><input type="checkbox" checked={hasSupervisor} onChange={(event) => setHasSupervisor(event.target.checked)} />Có người kiểm tra</label>
              {hasSupervisor ? <select aria-label="Người kiểm tra" value={supervisor} onChange={(event) => setSupervisor(event.target.value)}><option value="">— Chọn người kiểm tra —</option>{names.map((name) => <option key={name} value={name}>{name}</option>)}</select> : null}
            </div>
          </div>
          <p className="tb-chain" aria-live="polite">
            <span>{leadName}</span><b>→</b>{sup ? <><span>Kiểm tra: {sup}</span><b>→</b></> : null}<span>Báo cáo: {reporter || board.me.name}</span>
          </p>
        </fieldset>
        <div className="tb-save-tpl">
          <label className="tb-check"><input type="checkbox" checked={saveAs} onChange={(event) => { setSaveAs(event.target.checked); if (!saveName) setSaveName(tag?.name || title); }} />Lưu làm mẫu</label>
          {saveAs ? <input aria-label="Tên mẫu" value={saveName} maxLength={60} onChange={(event) => setSaveName(event.target.value)} placeholder="Tên mẫu" /> : null}
        </div>
        {error ? <p className="tb-alert" role="alert">{error}</p> : null}
        <div className="tb-actions end"><button type="button" className="tb-secondary" onClick={onClose}>Hủy</button><button className="tb-primary" disabled={busy || !ready}>{busy ? "Đang giao…" : each && workers.length > 1 ? `Giao ${workers.length} việc` : "Giao việc"}</button></div>
      </form>
    </Modal>
  );
}

type BulkLine = { key: number; title: string; lead: string; support: string; deadline: string; priority: string };

function BulkForm({ board, onDone, onClose, defaultProject = "" }: { board: Board; onDone: (ids: string[]) => void; onClose: () => void; defaultProject?: string }) {
  const choices = (board.projects || []).filter((item) => item.canCreate);
  const [project, setProject] = useState((choices.some((item) => item.id === defaultProject) ? defaultProject : "") || (choices.some((item) => item.id === board.project) ? board.project : choices[0]?.id) || board.project);
  const seq = useRef(3);
  const blank = (key: number, deadline = "", priority: string = PRIORITIES[1]): BulkLine => ({ key, title: "", lead: "", support: "", deadline, priority });
  const [lines, setLines] = useState<BulkLine[]>([blank(0), blank(1), blank(2)]);
  const [deadline, setDeadline] = useState("");
  const [priority, setPriority] = useState<string>(PRIORITIES[1]);
  const [paste, setPaste] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const names = (board.directories?.[project] || board.directory).map((person) => person.name);
  const known = new Set(names);
  const patch = (key: number, change: Partial<BulkLine>) => { setError(""); setLines((list) => list.map((line) => line.key === key ? { ...line, ...change } : line)); };
  function fromPaste() {
    const rows = parseBulk(paste, names, board.today, { deadline, priority });
    if (!rows.length) return setError("Không đọc được dòng nào.");
    const filled = lines.filter((line) => line.title.trim());
    const added = rows.map((row) => ({ key: seq.current++, title: row.title, lead: row.lead, support: row.support.join(", "), deadline: row.deadline, priority: row.priority }));
    setLines([...filled, ...added].slice(0, BULK_LIMIT));
    setPaste(""); setShowPaste(false); setError("");
  }
  const used = lines.filter((line) => line.title.trim());
  function problems(line: BulkLine) {
    const list: string[] = [];
    if (!line.lead) list.push("chưa có người chính");
    else if (!known.has(line.lead)) list.push(`không có "${line.lead}" trong dự án`);
    for (const name of line.support.split(/[,;]/).map((s) => s.trim()).filter(Boolean)) if (!known.has(name)) list.push(`không có "${name}"`);
    if (!(line.deadline || deadline)) list.push("chưa có hạn");
    return list;
  }
  async function submit() {
    if (!used.length) return setError("Nhập ít nhất một việc.");
    const bad = used.map((line, index) => ({ index, list: problems(line) })).filter((item) => item.list.length);
    if (bad.length) return setError(bad.slice(0, 4).map((item) => `Dòng ${item.index + 1}: ${item.list.join(", ")}`).join(" · "));
    const items = used.map((line) => ({
      title: line.title.trim(), deadline: line.deadline || deadline, priority: line.priority || priority,
      people: [{ name: line.lead, role: "lead" }, ...line.support.split(/[,;]/).map((s) => s.trim()).filter((s) => s && s !== line.lead).map((name) => ({ name, role: "support" }))],
    }));
    setBusy(true); setError("");
    try { const result = await apiAt<{ ids: string[] }>(project, "createTasks", { items }); onDone(result.ids); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  return (
    <Modal title="Giao nhiều việc" onClose={onClose} wide>
      <div className="tb-form">
        {choices.length > 1 ? (
          <label className="tb-project-pick">Dự án<select value={project} onChange={(event) => { setProject(event.target.value); setError(""); }}>{choices.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        ) : null}
        <div className="tb-form-row">
          <label>Hạn chung<input type="date" value={deadline} min={board.today} onChange={(event) => setDeadline(event.target.value)} /></label>
          <label>Ưu tiên chung<select value={priority} onChange={(event) => setPriority(event.target.value)}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></label>
          <div className="tb-actions"><button type="button" className="tb-secondary" onClick={() => setShowPaste((v) => !v)}>📋 Dán từ Excel</button></div>
        </div>
        {showPaste ? (
          <div className="tb-paste">
            <p className="tb-muted">Thứ tự cột: <b>Tên việc · Người chính · Phối hợp · Hạn (dd/mm/yyyy) · Ưu tiên</b>. Chỉ bắt buộc Tên việc.</p>
            <textarea rows={5} value={paste} onChange={(event) => setPaste(event.target.value)} placeholder={"Vệ sinh bể nước\tNguyễn Văn A\tTrần B\t20/12/2026\tCao"} />
            <div className="tb-actions end"><button type="button" className="tb-primary" onClick={fromPaste}>Thêm vào bảng</button></div>
          </div>
        ) : null}
        <datalist id="tb-names">{names.map((name) => <option key={name} value={name} />)}</datalist>
        <div className="tb-bulk-wrap">
          <table className="tb-bulk">
            <thead><tr><th>#</th><th>Tên việc</th><th>Người chính</th><th>Phối hợp</th><th>Hạn</th><th>Ưu tiên</th><th /></tr></thead>
            <tbody>
              {lines.map((line, index) => {
                const issues = line.title.trim() ? problems(line) : [];
                return (
                  <tr key={line.key} className={issues.length ? "bad" : ""} title={issues.join(", ")}>
                    <td>{index + 1}</td>
                    <td><input value={line.title} maxLength={120} aria-label={`Tên việc dòng ${index + 1}`} onChange={(event) => patch(line.key, { title: event.target.value })} /></td>
                    <td><select value={line.lead} aria-label={`Người chính dòng ${index + 1}`} onChange={(event) => patch(line.key, { lead: event.target.value })}><option value="">— Chọn —</option>{!known.has(line.lead) && line.lead ? <option value={line.lead}>{line.lead} (không có)</option> : null}{names.map((name) => <option key={name}>{name}</option>)}</select></td>
                    <td><input list="tb-names" value={line.support} placeholder="Tên, tên…" aria-label={`Phối hợp dòng ${index + 1}`} onChange={(event) => patch(line.key, { support: event.target.value })} /></td>
                    <td><input type="date" value={line.deadline} aria-label={`Hạn dòng ${index + 1}`} onChange={(event) => patch(line.key, { deadline: event.target.value })} placeholder={deadline} /></td>
                    <td><select value={line.priority} aria-label={`Ưu tiên dòng ${index + 1}`} onChange={(event) => patch(line.key, { priority: event.target.value })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></td>
                    <td><button type="button" className="tb-x" aria-label={`Xóa dòng ${index + 1}`} onClick={() => setLines((list) => list.filter((item) => item.key !== line.key))}>×</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="tb-actions">
          <button type="button" className="tb-plain" disabled={lines.length >= BULK_LIMIT} onClick={() => setLines((list) => [...list, blank(seq.current++, "", priority)])}>+ Thêm dòng</button>
          <span className="tb-muted">{used.length} việc · tối đa {BULK_LIMIT}</span>
        </div>
        {error ? <p className="tb-alert" role="alert">{error}</p> : null}
        <div className="tb-actions end"><button type="button" className="tb-secondary" onClick={onClose}>Hủy</button><button type="button" className="tb-primary" disabled={busy || !used.length} onClick={submit}>{busy ? "Đang giao…" : `Giao ${used.length} việc`}</button></div>
      </div>
    </Modal>
  );
}

function Body({ text }: { text: string }) {
  return <>{text.split("\n").map((line, index) => line.startsWith("/api/task-attachment?key=") ? <a key={index} href={line} target="_blank" rel="noreferrer">Mở tệp đính kèm</a> : <span key={index}>{line}<br /></span>)}</>;
}

function DetailPanel({ id, projectId, board, onClose, onChanged, onOpen, onSub }: { id: string; projectId: string; board: Board; onClose: () => void; onChanged: () => void; onOpen: (id: string) => void; onSub: (item: Item) => void }) {
  // Việc có thể thuộc dự án khác dự án đang chọn đầu trang (xem Mọi dự án).
  const pid = board.tasks.find((item) => item.id === id)?.projectId || board.project;
  const at = useCallback(<T,>(fn: string, ...args: unknown[]) => apiAt<T>(pid, fn, ...args), [pid]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState(() => board.tasks.find((item) => item.id === id)?.people.find((person) => person.name === board.me.name)?.progress ?? 0);
  const [note, setNote] = useState("");
  const [chat, setChat] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: "", description: "", deadline: "", priority: "" });
  const [editPeople, setEditPeople] = useState<Pick[] | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [upload, setUpload] = useState("");
  const load = useCallback(async () => {
    try {
      const next = await at<Detail>("openTask", id);
      setDetail(next); setError("");
      setMine(next.task.people.find((person) => person.name === board.me.name)?.progress ?? 0);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [id, board.me.name, at]);
  useEffect(() => { setDetail(null); setEditing(false); setEditPeople(null); void load(); }, [load]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await work(); await load(); onChanged(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  // Hiện ngay thông tin đã có trên bảng; trao đổi và việc con tải sau.
  const task = detail?.task || board.tasks.find((item) => item.id === id);
  async function attach(file: File | undefined) {
    if (!file || !task) return;
    if (file.size > 5 * 1024 * 1024) return setUpload("Tệp vượt 5 MB.");
    setUpload(`Đang tải ${file.name}…`);
    const form = new FormData();
    form.set("file", file); form.set("taskId", task.id);
    form.set("projectId", pid);
    try {
      const res = await fetch("/api/task-attachment", { method: "POST", body: form, credentials: "same-origin" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Chưa tải được tệp");
      setChat((value) => `${value.trim() ? value.trim() + "\n" : ""}Tệp: ${json.name}\n/api/task-attachment?key=${encodeURIComponent(json.key)}`.slice(0, 500));
      setUpload("Đã tải lên. Bấm Gửi.");
    } catch (e) { setUpload(e instanceof Error ? e.message : String(e)); }
  }
  const me = task?.people.find((person) => person.name === board.me.name);
  return (
    <div className="tb-overlay tb-side" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="tb-detail" role="dialog" aria-modal="true" aria-label={task ? task.title : "Chi tiết việc"}>
        <div className="tb-modal-head">
          <span className="tb-muted">{task?.parentTitle ? <button type="button" className="tb-plain" onClick={() => onOpen(task.parentId)} disabled={!task.parentId}>↑ {task.parentTitle}</button> : "Chi tiết việc"}</span>
          <button type="button" className="tb-x" aria-label="Đóng" onClick={onClose}>×</button>
        </div>
        {!task ? <p className="tb-muted">{error || "Đang tải…"}</p> : (
          <div className="tb-detail-body">
            {editing ? (
              <div className="tb-form">
                <label>Tên việc<input value={draft.title} maxLength={120} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
                <label>Mô tả<textarea className="tb-desc-input" rows={7} value={draft.description} maxLength={3000} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
                <div className="tb-form-row">
                  <label>Hạn<input type="date" value={draft.deadline} onChange={(event) => setDraft({ ...draft, deadline: event.target.value })} disabled={!task.canDeadline} /></label>
                  <label>Ưu tiên<select value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value })} disabled={!task.canEdit}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></label>
                </div>
                <div className="tb-actions end">
                  <button type="button" className="tb-secondary" onClick={() => setEditing(false)}>Hủy</button>
                  <button type="button" className="tb-primary" disabled={busy} onClick={() => run(async () => {
                    const patch: Record<string, unknown> = {};
                    if (task.canEdit) { patch.title = draft.title; patch.description = draft.description; patch.priority = draft.priority; }
                    if (task.canDeadline && draft.deadline !== task.deadline) patch.deadline = draft.deadline;
                    await at("updateWorkspaceTask", task.id, patch); setEditing(false);
                  })}>Lưu</button>
                </div>
              </div>
            ) : (
              <>
                {task.tag ? <span className="tb-card-tag">#{task.tag}</span> : null}
                <h2 className="tb-detail-title">{task.title}</h2>
                <div className="tb-tags">
                  <span className={`tb-status s-${task.bucket}`}>{BUCKET_LABEL[task.bucket]}</span>
                  <span className={`tb-prio p-${priorityClass(task.priority)}`}>{task.priority}</span>
                  <DueChip item={task} today={board.today} />
                  <span className="tb-muted">Giao bởi {task.assignedBy || "—"}</span>
                </div>
                {task.description ? <p className="tb-desc">{task.description}</p> : null}
                {detail?.managerNote ? <p className="tb-note">Ghi chú quản lý: {detail.managerNote}</p> : null}
              </>
            )}

            {task.canReview ? (
              <section className="tb-review">
                <strong>{task.stage === "reporter" ? "Đã qua kiểm tra. Xác nhận kết quả?" : "Đã báo xong. Xác nhận?"}</strong>
                <input value={reviewNote} maxLength={400} onChange={(event) => setReviewNote(event.target.value)} placeholder="Nhận xét (bắt buộc khi trả lại)" />
                {asking ? (
                  <div className="tb-ask" role="group" aria-label="Thông báo cho cấp trên">
                    <p>Thông báo cho cấp trên <b>{task.upName}</b>?{task.stage === "supervisor" && task.people.some((p) => p.role === "reporter" && p.name === task.upName) ? <small> Có: {task.upName} xác nhận tiếp. Không: xong luôn.</small> : null}</p>
                    <div className="tb-actions">
                      <button type="button" className="tb-primary" disabled={busy} onClick={() => run(async () => { await at("reviewTask", task.id, "approve", reviewNote, true); setReviewNote(""); setAsking(false); })}>Có, báo {task.upName}</button>
                      <button type="button" className="tb-secondary" disabled={busy} onClick={() => run(async () => { await at("reviewTask", task.id, "approve", reviewNote, false); setReviewNote(""); setAsking(false); })}>Không, chỉ xác nhận</button>
                      <button type="button" className="tb-plain" onClick={() => setAsking(false)}>Quay lại</button>
                    </div>
                  </div>
                ) : (
                  <div className="tb-actions">
                    <button type="button" className="tb-primary" disabled={busy} onClick={() => task.upName ? setAsking(true) : run(async () => { await at("reviewTask", task.id, "approve", reviewNote, false); setReviewNote(""); })}>✓ Xác nhận</button>
                    <button type="button" className="tb-secondary" disabled={busy || !reviewNote.trim()} onClick={() => run(async () => { await at("reviewTask", task.id, "return", reviewNote); setReviewNote(""); })}>↩ Trả lại</button>
                  </div>
                )}
              </section>
            ) : task.bucket === "review" && task.reviewer ? <p className="tb-note">Chờ <b>{task.reviewer}</b> xác nhận.</p> : null}

            <div className="tb-actions">
              {(task.canEdit || task.canDeadline) && !editing ? <button type="button" className="tb-secondary" onClick={() => { setDraft({ title: task.title, description: task.description, deadline: task.deadline, priority: task.priority }); setEditing(true); }}>✎ Sửa</button> : null}
              {task.canStatus && task.bucket !== "done" && task.bucket !== "review" && !task.canConfirm ? <button type="button" className="tb-secondary" disabled={busy} onClick={() => run(() => at("updateWorkspaceTask", task.id, { requestCompletion: true }))}>Báo xong</button> : null}
              {task.canStatus && task.canConfirm && task.bucket !== "done" && task.bucket !== "review" ? <button type="button" className="tb-secondary" disabled={busy} onClick={() => run(() => at("updateWorkspaceTask", task.id, { status: "done" }))}>✓ Đánh dấu xong</button> : null}
              {task.canStatus && task.bucket === "done" ? <button type="button" className="tb-secondary" disabled={busy} onClick={() => run(() => at("updateWorkspaceTask", task.id, { status: "doing" }))}>Mở lại</button> : null}
              {task.canStatus && task.bucket !== "pause" && !isClosed(task.bucket) ? <button type="button" className="tb-plain" disabled={busy} onClick={() => run(() => at("updateWorkspaceTask", task.id, { status: "pause" }))}>Tạm dừng</button> : null}
              {task.canStatus && task.bucket === "pause" ? <button type="button" className="tb-plain" disabled={busy} onClick={() => run(() => at("updateWorkspaceTask", task.id, { status: "doing" }))}>Làm tiếp</button> : null}
              {task.canEdit && !isClosed(task.bucket) ? <button type="button" className="tb-plain" disabled={busy} onClick={() => { if (confirm("Hủy việc này?")) void run(() => at("updateWorkspaceTask", task.id, { status: "cancel" })); }}>Hủy việc</button> : null}
              {task.canDelete ? <button type="button" className="tb-plain danger" disabled={busy || task.childCount > 0} title={task.childCount ? "Xóa việc con trước" : ""} onClick={() => { if (confirm(`Xóa hẳn "${task.title}" và toàn bộ trao đổi?`)) void run(async () => { await at("deleteWorkspaceTask", task.id); onClose(); }); }}>Xóa</button> : null}
            </div>
            {error ? <p className="tb-alert" role="alert">{error}</p> : null}

            <section>
              <div className="tb-section-head"><h3>Người làm · tiến độ chung {task.progress}%</h3>{task.canPeople && !editPeople ? <button type="button" className="tb-plain" onClick={() => setEditPeople(task.people.map((p) => ({ name: p.name, role: p.role })))}>Đổi người</button> : null}</div>
              {editPeople ? (
                <div className="tb-form">
                  <PeoplePicker directory={board.directories?.[pid] || board.directory} value={editPeople} onChange={setEditPeople} />
                  <div className="tb-actions end">
                    <button type="button" className="tb-secondary" onClick={() => setEditPeople(null)}>Hủy</button>
                    <button type="button" className="tb-primary" disabled={busy} onClick={() => run(async () => { await at("updateWorkspaceTask", task.id, { people: editPeople }); setEditPeople(null); })}>Lưu người nhận</button>
                  </div>
                </div>
              ) : (
                <ul className="tb-people">
                  {task.people.map((person) => (
                    <li key={person.name}>
                      <span className={person.role === "lead" ? "tb-av lead" : "tb-av"}>{initials(person.name)}</span>
                      <span className="tb-person"><b>{person.name}</b> <small>{ROLE_LABEL[person.role]}</small>{person.note ? <small className="tb-person-note">{person.note}</small> : null}</span>
                      {isWorker(person.role) ? <span className="tb-mini"><span className="tb-bar"><span style={{ width: `${person.progress}%` }} /></span>{person.progress}%</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {task.canProgress && me && !isClosed(task.bucket) ? (
              <section className="tb-mine">
                <h3>Tiến độ của tôi ({ROLE_LABEL[me.role]})</h3>
                <div className="tb-range"><input type="range" min={0} max={100} step={10} value={mine} onChange={(event) => setMine(Number(event.target.value))} aria-label="Tiến độ của tôi" /><b>{mine}%</b></div>
                <input value={note} maxLength={400} onChange={(event) => setNote(event.target.value)} placeholder="Ghi chú (không bắt buộc)" />
                <div className="tb-actions"><button type="button" className="tb-primary" disabled={busy} onClick={() => run(async () => { await at("myProgress", task.id, mine, note); setNote(""); })}>Cập nhật tiến độ</button>
                  {me.role === "lead" && mine === 100 && !task.canConfirm ? <span className="tb-muted">100% là báo xong.</span> : null}</div>
              </section>
            ) : null}

            <section>
              <div className="tb-section-head"><h3>Việc con{detail ? ` (${detail.children.length})` : ""}</h3>{task.canSub && !isClosed(task.bucket) ? <button type="button" className="tb-plain" onClick={() => onSub(task)}>+ Thêm việc con</button> : null}</div>
              {!detail ? <p className="tb-muted">Đang tải…</p> : detail.children.length ? (
                <ul className="tb-children">
                  {detail.children.map((child) => (
                    <li key={child.id}><button type="button" className="tb-link" onClick={() => onOpen(child.id)}>
                      <span className={`tb-dot s-${child.bucket}`} aria-hidden="true" />
                      <span>{child.title}</span><small>{lead(child)} · {vnDay(child.deadline)} · {child.progress}%</small>
                    </button></li>
                  ))}
                </ul>
              ) : <p className="tb-muted">Chưa có việc con.</p>}
            </section>

            <section>
              <h3>Trao đổi{detail ? ` (${detail.comments.length})` : ""}</h3>
              <ol className="tb-chat">
                {!detail ? <li className="tb-muted">Đang tải…</li> : null}
                {detail?.comments.map((item) => (
                  <li key={item.id} className={item.author === board.me.name ? "me" : ""}><small>{item.author} · {item.time}</small><p><Body text={item.body} /></p></li>
                ))}
                {detail && !detail.comments.length ? <li className="tb-muted">Chưa có trao đổi.</li> : null}
              </ol>
              {task.canChat ? (
                <form className="tb-chat-form" onSubmit={(event) => { event.preventDefault(); if (chat.trim()) void run(async () => { await at("postChat", task.id, chat.trim(), crypto.randomUUID()); setChat(""); setUpload(""); }); }}>
                  <textarea rows={2} value={chat} maxLength={500} onChange={(event) => setChat(event.target.value)} placeholder="Nhắn cho người cùng làm…" aria-label="Nội dung trao đổi" />
                  <div className="tb-actions">
                    <label className="tb-plain tb-file">📎 Đính kèm<input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,.xls,.xlsx,.csv" onChange={(event) => { void attach(event.target.files?.[0]); event.target.value = ""; }} /></label>
                    <span className="tb-muted" role="status">{upload}</span>
                    <button className="tb-primary" disabled={busy || !chat.trim()}>Gửi</button>
                  </div>
                </form>
              ) : null}
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}

function Group({ title, items, today, onOpen, empty, tone, showProject }: { title: string; items: Item[]; today: string; onOpen: (id: string) => void; empty?: string; tone?: string; showProject?: boolean }) {
  if (!items.length && !empty) return null;
  return (
    <section className={`tb-group ${tone || ""}`}>
      <h3>{title} <span className="tb-count">{items.length}</span></h3>
      {items.length ? <div className="tb-grid">{items.map((item) => <Card key={item.id} item={item} today={today} onOpen={onOpen} showProject={showProject} />)}</div> : <p className="tb-muted">{empty}</p>}
    </section>
  );
}

function byDeadline(a: Item, b: Item) {
  return (a.deadline || "9999").localeCompare(b.deadline || "9999") || a.title.localeCompare(b.title, "vi");
}

export function TaskBoard({ projectId, initialTask = "", initialPerson = "", initialBoard = "", legacy }: { projectId: string; initialTask?: string; initialPerson?: string; initialBoard?: string; legacy: React.ReactNode }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View | "legacy">(initialPerson ? "people" : initialBoard === "late" ? "due" : "mine");
  const [q, setQ] = useState("");
  const [person, setPerson] = useState(initialPerson);
  const [proj, setProj] = useState(""); // "" = Mọi dự án (mặc định)
  const [priority, setPriority] = useState("");
  const [showDone, setShowDone] = useState(initialBoard === "done");
  const [openId, setOpenId] = useState(initialTask);
  const [creating, setCreating] = useState<null | { parent: Item | null }>(null);
  const [bulk, setBulk] = useState(false);
  const [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState("");
  const [expanded, setExpanded] = useState<string>(initialPerson);

  const load = useCallback(async () => {
    try { setBoard(await api<Board>("loadAllBoards")); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    // Giao nhanh từ hộp thư: làm mới bảng đang mở.
    const changed = () => void load();
    window.addEventListener("hub:tasks-changed", changed);
    return () => window.removeEventListener("hub:tasks-changed", changed);
  }, [load]);

  const filtered = useMemo(() => {
    if (!board) return [] as Item[];
    const text = q.trim().toLocaleLowerCase("vi");
    return board.tasks.filter((item) => {
      if (item.bucket === "cancel" && !showDone) return false;
      if (proj && item.projectId !== proj) return false;
      if (person && !item.people.some((p) => p.name === person)) return false;
      if (priority && item.priority !== priority) return false;
      if (text && !`${item.title} ${item.description} ${item.people.map((p) => p.name).join(" ")} ${item.parentTitle}`.toLocaleLowerCase("vi").includes(text)) return false;
      return true;
    });
  }, [board, q, person, priority, showDone, proj]);

  const today = board?.today || "";
  const active = filtered.filter((item) => !isClosed(item.bucket));
  const counts = useMemo(() => {
    const all = (board?.tasks || []).filter((item) => !isClosed(item.bucket) && (!proj || item.projectId === proj));
    const minePending = all.filter((item) => item.myRole && isWorker(item.myRole));
    return {
      mine: minePending.length,
      late: all.filter((item) => dueGroup(item.deadline, today) === "late").length,
      today: all.filter((item) => dueGroup(item.deadline, today) === "today").length,
      review: all.filter((item) => item.canReview).length,
    };
  }, [board, today, proj]);

  function created(ids: string[]) {
    setCreating(null); setBulk(false);
    setNotice(ids.length > 1 ? `Đã giao ${ids.length} việc.` : "Đã giao việc.");
    void load();
    if (ids.length === 1) setOpenId(ids[0]);
  }

  async function drop(bucket: TaskBucket) {
    const item = board?.tasks.find((task) => task.id === dragging);
    setDragging("");
    if (!item || item.bucket === bucket) return;
    try {
      if (!item.canStatus) throw new Error("Bạn không có quyền đổi trạng thái việc này.");
      const at = item.projectId || board?.project || "";
      if (bucket === "review") await apiAt(at, "updateWorkspaceTask", item.id, { requestCompletion: true });
      else if (bucket === "done") await apiAt(at, "updateWorkspaceTask", item.id, item.canConfirm ? { status: "done" } : { requestCompletion: true });
      else await apiAt(at, "updateWorkspaceTask", item.id, { status: bucket });
      setNotice(`"${item.title}" → ${BUCKET_LABEL[bucket === "done" && !item.canConfirm ? "review" : bucket]}`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  if (view === "legacy") {
    return (
      <div className="tb-app legacy">
        <div className="tb-actions"><button type="button" className="tb-secondary" onClick={() => { setView("mine"); void load(); }}>← Bảng việc</button></div>
        {legacy}
      </div>
    );
  }

  const multi = Boolean(board && board.projects.length > 1 && !proj);
  const people = board ? [...new Set([...board.directory.map((p) => p.name), ...board.tasks.flatMap((t) => t.people.map((p) => p.name))])] : [];

  return (
    <div className="tb-app">
      <div className="tb-heading">
        <h1>Bảng việc</h1>
        <div className="tb-actions">
          {board?.me.canCreate ? <><button type="button" className="tb-primary" data-tour="tasks-create" onClick={() => setCreating({ parent: null })}>+ Giao việc</button><button type="button" className="tb-secondary" onClick={() => setBulk(true)}>Giao nhiều việc</button></> : null}
        </div>
      </div>

      {board ? (
        <div className="tb-stats" data-tour="tasks-stats">
          <button type="button" onClick={() => { setView("mine"); }}><b>{counts.mine}</b><span>Tôi đang làm</span></button>
          <button type="button" className={counts.late ? "late" : ""} onClick={() => setView("due")}><b>{counts.late}</b><span>Trễ hạn</span></button>
          <button type="button" className={counts.today ? "soon" : ""} onClick={() => setView("due")}><b>{counts.today}</b><span>Hạn hôm nay</span></button>
          <button type="button" className={counts.review ? "wait" : ""} onClick={() => setView("mine")}><b>{counts.review}</b><span>Chờ tôi duyệt</span></button>
        </div>
      ) : null}

      <div className="tb-bar-row">
        <nav className="tb-tabs" aria-label="Cách xem" data-tour="tasks-views">
          {VIEWS.map((item) => <button key={item.id} type="button" className={view === item.id ? "on" : ""} aria-pressed={view === item.id} onClick={() => setView(item.id)}>{item.label}</button>)}
          <button type="button" onClick={() => setView("legacy")}>Đội nhóm & báo cáo</button>
        </nav>
        <div className="tb-filters" data-tour="tasks-filters">
          <input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Tìm việc, người…" aria-label="Tìm việc" />
          {board && board.projects.length > 1 ? <select value={proj} onChange={(event) => setProj(event.target.value)} aria-label="Lọc theo dự án"><option value="">Mọi dự án</option>{board.projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select> : null}
          <select value={person} onChange={(event) => setPerson(event.target.value)} aria-label="Lọc theo người"><option value="">Mọi người</option>{people.map((name) => <option key={name}>{name}</option>)}</select>
          <select value={priority} onChange={(event) => setPriority(event.target.value)} aria-label="Lọc ưu tiên"><option value="">Mọi ưu tiên</option>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select>
          <label className="tb-check"><input type="checkbox" checked={showDone} onChange={(event) => setShowDone(event.target.checked)} />Hiện việc đã đóng</label>
        </div>
      </div>

      {notice ? <p className="tb-notice" role="status">{notice} <button type="button" className="tb-x" aria-label="Ẩn" onClick={() => setNotice("")}>×</button></p> : null}
      {error ? <p className="tb-alert" role="alert">{error} <button type="button" className="tb-plain" onClick={() => { setError(""); void load(); }}>Tải lại</button></p> : null}
      {!board && !error ? <p className="tb-muted">Đang tải…</p> : null}

      {board && view === "mine" ? (
        <div className="tb-mine-view" data-tour="tasks-list">
          {!filtered.some((i) => i.canReview) && !active.some((i) => i.myRole || i.iAssigned) && !showDone ? <p className="tb-empty">Chưa có việc nào.</p> : null}
          <Group title="Chờ tôi duyệt" tone="wait" items={filtered.filter((i) => i.canReview).sort(byDeadline)} today={today} onOpen={setOpenId} showProject={multi} />
          <Group title="Tôi chịu trách nhiệm chính" items={active.filter((i) => i.myRole === "lead" && !i.canReview).sort(byDeadline)} today={today} onOpen={setOpenId} showProject={multi} />
          <Group title="Tôi phối hợp" items={active.filter((i) => i.myRole === "support" && !i.canReview).sort(byDeadline)} today={today} onOpen={setOpenId} showProject={multi} />
          <Group title="Tôi kiểm tra / nhận báo cáo" items={active.filter((i) => (i.myRole === "supervisor" || i.myRole === "reporter") && !i.canReview).sort(byDeadline)} today={today} onOpen={setOpenId} showProject={multi} />
          <Group title="Tôi theo dõi" items={active.filter((i) => i.myRole === "watch" && !i.canReview).sort(byDeadline)} today={today} onOpen={setOpenId} showProject={multi} />
          <Group title="Tôi đã giao, đang làm" items={active.filter((i) => i.iAssigned && !i.myRole && !i.canReview).sort(byDeadline)} today={today} onOpen={setOpenId} showProject={multi} />
          {showDone ? <Group title="Đã xong" items={filtered.filter((i) => isClosed(i.bucket) && (i.myRole || i.iAssigned)).sort((a, b) => b.doneAt.localeCompare(a.doneAt))} today={today} onOpen={setOpenId} showProject={multi} /> : null}
        </div>
      ) : null}

      {board && view === "kanban" ? (
        <div className="tb-kanban" data-tour="tasks-list">
          {COLUMNS.map((bucket) => {
            const items = filtered.filter((item) => bucket === "doing" ? item.bucket === "doing" || item.bucket === "pause" : item.bucket === bucket);
            const shown = bucket === "done" ? items.sort((a, b) => b.doneAt.localeCompare(a.doneAt)).slice(0, showDone ? 200 : 20) : items.sort(byDeadline);
            return (
              <section key={bucket} className={`tb-col s-${bucket}${dragging ? " droppable" : ""}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void drop(bucket); }} aria-label={BUCKET_LABEL[bucket]}>
                <h3>{BUCKET_LABEL[bucket]} <span className="tb-count">{items.length}</span></h3>
                {shown.map((item) => <Card key={item.id} item={item} today={today} onOpen={setOpenId} draggable={item.canStatus} onDragStart={setDragging} showProject={multi} />)}
                {bucket === "done" && items.length > shown.length ? <p className="tb-muted">{shown.length} việc xong gần nhất.</p> : null}
                {!items.length ? <p className="tb-muted tb-col-empty">Trống</p> : null}
              </section>
            );
          })}
        </div>
      ) : null}

      {board && view === "people" ? (
        <div className="tb-table-wrap" data-tour="tasks-list">
          <table className="tb-table">
            <thead><tr><th>Người</th><th>Chính</th><th>Phối hợp</th><th>Trễ hạn</th><th>Chờ duyệt</th><th>Xong</th><th>Tiến độ TB</th></tr></thead>
            <tbody>
              {people.map((name) => {
                const theirs = filtered.filter((item) => item.people.some((p) => p.name === name && isWorker(p.role)));
                const open = theirs.filter((item) => !isClosed(item.bucket));
                if (!theirs.length && person !== name) return null;
                const late = open.filter((item) => dueGroup(item.deadline, today) === "late");
                const avg = open.length ? Math.round(open.reduce((sum, item) => sum + (item.people.find((p) => p.name === name)?.progress || 0), 0) / open.length) : 0;
                return [
                  <tr key={name} className={expanded === name ? "on" : ""}>
                    <td><button type="button" className="tb-link" aria-expanded={expanded === name} onClick={() => setExpanded(expanded === name ? "" : name)}><span className="tb-av">{initials(name)}</span><b>{name}</b></button></td>
                    <td>{open.filter((item) => item.people.find((p) => p.name === name)?.role === "lead").length}</td>
                    <td>{open.filter((item) => item.people.find((p) => p.name === name)?.role === "support").length}</td>
                    <td className={late.length ? "late" : ""}>{late.length}</td>
                    <td>{open.filter((item) => item.bucket === "review").length}</td>
                    <td>{theirs.filter((item) => item.bucket === "done").length}</td>
                    <td><span className="tb-mini"><span className="tb-bar"><span style={{ width: `${avg}%` }} /></span>{avg}%</span></td>
                  </tr>,
                  expanded === name ? <tr key={name + "-x"} className="tb-expand"><td colSpan={7}><div className="tb-grid">{open.sort(byDeadline).map((item) => <Card key={item.id} item={item} today={today} onOpen={setOpenId} showProject={multi} />)}{!open.length ? <p className="tb-muted">Không có việc đang làm.</p> : null}</div></td></tr> : null,
                ];
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {board && view === "due" ? (
        <div className="tb-mine-view" data-tour="tasks-list">
          {(["late", "today", "week", "later", "none"] as DueGroup[]).map((group) => (
            <Group key={group} title={DUE_LABEL[group]} tone={group === "late" ? "late" : group === "today" ? "soon" : ""} items={active.filter((item) => dueGroup(item.deadline, today) === group).sort(byDeadline)} today={today} onOpen={setOpenId} showProject={multi} />
          ))}
          {!active.length ? <p className="tb-empty">Chưa có việc nào.</p> : null}
        </div>
      ) : null}

      {board && openId ? <DetailPanel key={openId} id={openId} projectId={projectId} board={board} onClose={() => setOpenId("")} onChanged={load} onOpen={setOpenId} onSub={(item) => setCreating({ parent: item })} /> : null}
      {board && creating ? <CreateForm board={board} parent={creating.parent} defaultProject={proj} onDone={created} onClose={() => setCreating(null)} /> : null}
      {board && bulk ? <BulkForm board={board} defaultProject={proj} onDone={created} onClose={() => setBulk(false)} /> : null}
    </div>
  );
}
