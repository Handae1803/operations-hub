"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ONOFF_STANDARD as standard } from "@/lib/onoff-shared";
import {
  DEPARTMENTS, FAULT_ACTIONS, FAULT_SOURCE_LABEL, FAULT_STATUS_LABEL, OPEN_STATUSES, PERIODIC_ID, ROUND_STATE_LABEL, ROUNDS_WITH_PERIODIC,
  BACKFILL_HOURS, BACKFILL_NOTE, addDays, allItems, canBackfill, hoursLeft, isOverdue, itemsFor, patrolDate, roundState, roundWindow, vnClock,
  type CheckItem, type FaultAction, type FaultSource,
} from "@/lib/onoff-ops-shared";
import type { Fault, OpsState, Run } from "@/lib/onoff-ops";
import { preparePhoto } from "@/lib/photo-prepare";

type Result = { result?: "ok" | "ng" | "na"; description?: string; count?: number; photo?: string; priority?: "A" | "B" | "C" };
const dt = (value: string | null) => value ? new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value)) : "—";
const dmy = (date: string) => date.split("-").reverse().join("/");

async function uploadPhoto(projectId: string, file: File) {
  // Ảnh điện thoại thường quá 5 MB: thu nhỏ trước, giữ giờ chụp của ảnh gốc.
  const prepared = await preparePhoto(file);
  const form = new FormData(); form.set("projectId", projectId); form.set("file", prepared.blob, prepared.name);
  if (prepared.takenAt) form.set("takenAt", String(prepared.takenAt));
  const response = await fetch("/api/field-photo", { method: "POST", body: form });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Chưa tải được ảnh.");
  return String(body.key);
}
async function openPhoto(key: string) {
  const response = await fetch(`/api/field-photo?key=${encodeURIComponent(key)}`);
  const body = await response.json();
  if (response.ok && body.url) window.open(body.url, "_blank", "noopener");
}

function useNow() { const [now, setNow] = useState(() => new Date()); useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 30000); return () => window.clearInterval(id); }, []); return now; }

export function useOps(projectId: string, initial: OpsState) {
  const [ops, setOps] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function post(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const response = await fetch("/api/onoff/ops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, ...payload }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Chưa thực hiện được.");
      setOps(body.state as OpsState);
      return body.result;
    } finally { setBusy(false); }
  }
  return { ops, post, busy };
}

export function TodayView({ projectId, ops, post, busy, onFaults }: { projectId: string; ops: OpsState; post: (p: Record<string, unknown>) => Promise<unknown>; busy: boolean; onFaults: () => void }) {
  const now = useNow();
  const [running, setRunning] = useState<{ round: string; date: string; backfill?: boolean } | null>(null);
  const [notice, setNotice] = useState("");
  const list = ops.list;
  if (!list) return <div className="onoff-empty"><h3>Chưa có danh mục đang áp dụng</h3><p>Lượt kiểm tra hằng ngày bắt đầu khi danh mục đã được duyệt, xác nhận cài timer và đến ngày hiệu lực.</p></div>;
  if (running) return <RunForm projectId={projectId} ops={ops} round={running.round} date={running.date} backfill={!!running.backfill} busy={busy} onCancel={() => setRunning(null)} onSubmit={async payload => { const result = await post({ action: "run", round: running.round, date: running.date, backfill: !!running.backfill, ...payload }) as { run: Run; created: string[]; updated: string[] }; setRunning(null); setNotice(`Đã gửi ${running.round} · ${result.run.backfill ? "Cập nhật bù, chờ BQL xác nhận" : result.run.timing === "on_time" ? "Đúng giờ" : "Trễ"}${result.created.length ? ` · tạo phiếu ${result.created.join(", ")}` : ""}${result.updated.length ? ` · cập nhật ${result.updated.join(", ")}` : ""}.`); }} />;
  const today = vnClock(now).date;
  const runFor = (round: string, date: string) => ops.runs.find(run => run.round_id === round && run.run_date === date);
  const cards = ROUNDS_WITH_PERIODIC.flatMap(round => {
    if (round.id === PERIODIC_ID) {
      return [0, 1, 2].map(back => addDays(today, -back)).filter(date => date >= list.effective_from && itemsFor(list.data, PERIODIC_ID, date).length && (date === today || !runFor(PERIODIC_ID, date))).map(date => ({ round, date }));
    }
    const window = roundWindow(list.data, round.id);
    return itemsFor(list.data, round.id, today).length ? [{ round, date: patrolDate(window, now) }] : [];
  });
  const yesterday = addDays(today, -1);
  const missed = yesterday < list.effective_from ? [] : ROUNDS_WITH_PERIODIC.filter(round => round.id !== PERIODIC_ID && itemsFor(list.data, round.id, yesterday).length && !runFor(round.id, yesterday) && roundState(roundWindow(list.data, round.id), yesterday, now) === "late" && patrolDate(roundWindow(list.data, round.id), now) !== yesterday);
  const backfillable = missed.filter(round => canBackfill(roundWindow(list.data, round.id), yesterday, now));
  const waitingBackfill = ops.runs.filter(run => run.backfill && !run.backfill_confirmed_at);
  async function confirm(run: Run) {
    try { await post({ action: "run.confirm", id: run.id }); setNotice(`Đã xác nhận cập nhật bù lượt ${run.round_id} ngày ${dmy(run.run_date)}: tính đúng giờ.`); }
    catch (problem) { setNotice(problem instanceof Error ? problem.message : "Chưa xác nhận được."); }
  }
  const open = ops.faults.filter(f => OPEN_STATUSES.includes(f.status));
  const overdue = open.filter(f => isOverdue(f, now));
  const waiting = ops.faults.filter(f => f.status === "resolved");
  return <section className="onoff-today">
    {notice && <p className="onoff-message" role="status">{notice}</p>}
    <div className="onoff-today-head"><div><h2>Hôm nay · {dmy(today)}</h2><p>Danh mục phiên bản {list.version}. Mở nhận kết quả từ 30 phút trước giờ bắt đầu lượt.</p></div>
      <button type="button" className="onoff-fault-summary" onClick={onFaults}><b>{open.length}</b> phiếu đang mở{overdue.length ? <span className="lv-division"> · {overdue.length} quá hạn</span> : null}{waiting.length ? <span> · {waiting.length} chờ BQL xác nhận</span> : null}</button>
    </div>
    <div className="onoff-round-cards">{cards.map(({ round, date }) => {
      const window = roundWindow(list.data, round.id);
      const run = runFor(round.id, date);
      const state = roundState(window, date, now);
      const count = itemsFor(list.data, round.id, date).length;
      const canStart = ops.can.run && !run && state !== "upcoming";
      return <article key={round.id + date} className={`onoff-round-card ${run ? "is-done" : state}`}>
        <header><b>{round.id === PERIODIC_ID ? `Định kỳ · ${dmy(date)}` : `${round.id} · ${round.name}`}</b>
          <span className={`onoff-status ${run ? (run.timing === "on_time" ? "st-approved" : "st-submitted") : state === "late" ? "st-returned" : state === "open" || state === "grace" ? "st-draft" : ""}`}>{run ? (run.backfill ? (run.backfill_confirmed_at ? "Cập nhật bù · đã xác nhận" : "Cập nhật bù · chờ xác nhận") : run.timing === "on_time" ? "Đúng giờ" : "Trễ") : ROUND_STATE_LABEL[state]}</span></header>
        <p>{round.id === PERIODIC_ID ? "Trong ngày, tối đa 2 ngày" : `${window.start}–${window.end} · trễ ${window.grace} phút`} · {round.department} · {count} mục</p>
        {run ? <p className="mut">{run.actor_name} · {dt(run.submitted_at)} · Đ {run.ok} / KĐ {run.ng} / N/A {run.na}{run.bulk_ok ? " · có dùng “Đạt các mục còn lại”" : ""}</p>
          : canStart ? <div className="onoff-round-actions"><button type="button" className="primary" onClick={() => setRunning({ round: round.id, date })}>Bắt đầu kiểm tra</button>
            {round.id !== PERIODIC_ID && canBackfill(window, date, now) && <button type="button" className="secondary" onClick={() => setRunning({ round: round.id, date, backfill: true })}>Cập nhật bù do sự cố hệ thống</button>}</div>
          : <p className="mut">{state === "upcoming" ? `Mở lúc ${window.start}` : "Bạn chỉ có quyền xem."}</p>}
      </article>;
    })}</div>
    {missed.length > 0 && <div className="onoff-message is-error">Hôm qua ({dmy(yesterday)}) bỏ sót: {missed.map(r => `${r.id} · ${r.name}`).join("; ")}. Trưởng BQL ghi lý do và chỉ đạo thực hiện bù (Memo 5.2.2).
      {ops.can.run && backfillable.length > 0 && <span className="onoff-backfill-row">Nếu bỏ sót do hệ thống gặp sự cố, cập nhật bù trong {BACKFILL_HOURS} giờ sau hạn (Memo 5.2.3): {backfillable.map(round => <button key={round.id} type="button" className="secondary" onClick={() => setRunning({ round: round.id, date: yesterday, backfill: true })}>Cập nhật bù {round.id}</button>)}</span>}</div>}
    {waitingBackfill.length > 0 && <div className="onoff-message"><b>Lượt cập nhật bù chờ BQL xác nhận</b>
      <ul className="onoff-backfill-list">{waitingBackfill.map(run => <li key={run.id}><span>{run.round_id} · {dmy(run.run_date)} · {run.actor_name} · gửi {dt(run.submitted_at)}<small>{run.note}</small></span>
        {ops.can.manage ? <button type="button" className="secondary" disabled={busy} onClick={() => void confirm(run)}>Xác nhận sự cố, tính đúng giờ</button> : <small>Chờ Trưởng BQL xác nhận</small>}</li>)}</ul></div>}
  </section>;
}

function RunForm({ projectId, ops, round, date, backfill, busy, onCancel, onSubmit }: { projectId: string; ops: OpsState; round: string; date: string; backfill: boolean; busy: boolean; onCancel: () => void; onSubmit: (payload: Record<string, unknown>) => Promise<void> }) {
  const list = ops.list!;
  const items = useMemo(() => itemsFor(list.data, round, date), [list, round, date]);
  const key = `ap-onoff-run-${projectId}-${round}-${date}`;
  const [results, setResults] = useState<Record<string, Result>>(() => { try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch { return {}; } });
  const [note, setNote] = useState("");
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkUsed, setBulkUsed] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState("");
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(results)); } catch { /* nháp chỉ là tiện ích */ } }, [key, results]);
  const openFaults = new Map(ops.faults.filter(f => OPEN_STATUSES.includes(f.status)).map(f => [f.code, f]));
  const set = (code: string, patch: Result) => setResults(prev => ({ ...prev, [code]: { ...prev[code], ...patch } }));
  const done = items.filter(item => results[item.code]?.result).length;
  const groups = standard.groups.filter(g => items.some(item => item.group === g.id));
  async function photo(code: string, file: File | undefined) {
    if (!file) return;
    setUploading(code); setError("");
    try { set(code, { photo: await uploadPhoto(projectId, file) }); } catch (problem) { setError(problem instanceof Error ? problem.message : "Chưa tải được ảnh."); } finally { setUploading(""); }
  }
  function markRest() {
    if (!bulkConfirm) { setError("Đánh dấu xác nhận đã kiểm tra thực tế trước khi dùng nút này (Memo 5.2.1)."); return; }
    setResults(prev => ({ ...prev, ...Object.fromEntries(items.filter(item => !prev[item.code]?.result).map(item => [item.code, { result: "ok" as const }])) }));
    setBulkUsed(true);
  }
  async function submit() {
    setError("");
    if (backfill && !note.trim()) { setError("Cập nhật bù: ghi sự cố hệ thống và lý do gửi chậm (Memo 5.2.3)."); return; }
    const missing = items.find(item => !results[item.code]?.result);
    if (missing) { setError(`${missing.code}: chưa có kết quả.`); return; }
    for (const item of items) {
      const row = results[item.code];
      if (row.result !== "ok" && !row.description?.trim()) { setError(`${item.code}: ${row.result === "ng" ? "mô tả hư hỏng" : "ghi lý do N/A"}.`); return; }
      if (row.result === "ng" && (item.priority === "A" || item.photo) && !row.photo) { setError(`${item.code}: cần ảnh hiện trạng.`); return; }
    }
    try {
      await onSubmit({ results: items.map(item => ({ code: item.code, ...results[item.code] })), note, bulkOk: bulkUsed });
      try { localStorage.removeItem(key); } catch { /* không bắt buộc */ }
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Chưa gửi được."); }
  }
  return <section className="onoff-run">
    <header className="onoff-run-head"><div><h2>{round === PERIODIC_ID ? "Việc định kỳ" : round} · {dmy(date)}</h2><p>{done}/{items.length} mục đã chấm · bản nháp tự lưu trên máy này</p>{backfill && <p className="onoff-backfill-tag">{BACKFILL_NOTE} · gửi xong chờ Trưởng BQL xác nhận để không tính trễ</p>}</div><button type="button" className="secondary" onClick={onCancel}>Quay lại</button></header>
    <div className="onoff-progress-bar"><span style={{ width: `${(done / items.length) * 100}%` }} /></div>
    {groups.map(g => <div key={g.id} className="onoff-run-group"><h3>{g.id} · {g.name}</h3>
      {items.filter(item => item.group === g.id).map(item => <RunItem key={item.code} item={item} row={results[item.code] || {}} fault={openFaults.get(item.code)} uploading={uploading === item.code} onChange={patch => set(item.code, patch)} onPhoto={file => void photo(item.code, file)} />)}
    </div>)}
    <div className="onoff-run-foot">
      <label className="onoff-check"><input type="checkbox" checked={bulkConfirm} onChange={event => setBulkConfirm(event.target.checked)} />Tôi đã kiểm tra thực tế các mục còn lại</label>
      <button type="button" className="secondary" disabled={done === items.length} onClick={markRest}>Đạt các mục còn lại</button>
      <label className="onoff-field block"><span>{backfill ? "Sự cố hệ thống và lý do gửi chậm (bắt buộc)" : "Ghi chú lượt"}</span><input id="onoff-run-note" maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></label>
      {error && <p className="onoff-message is-error" role="alert">{error}</p>}
      <button type="button" className="primary" disabled={busy || !!uploading} onClick={() => void submit()}>{busy ? "Đang gửi…" : `Gửi kết quả${done < items.length ? ` (còn ${items.length - done} mục)` : ""}`}</button>
    </div>
  </section>;
}

function RunItem({ item, row, fault, uploading, onChange, onPhoto }: { item: CheckItem; row: Result; fault?: Fault; uploading: boolean; onChange: (patch: Result) => void; onPhoto: (file: File | undefined) => void }) {
  const needPhoto = item.priority === "A" || item.photo;
  return <div className={`onoff-run-item r-${row.result || "none"}`}>
    <div className="onoff-run-item-head"><span className="mono">{item.code}</span><div><b>{item.name}</b><small>{item.location} · Bật {item.on.split("\n")[0]} · Tắt {item.off.split("\n")[0]}</small>{fault && <small className="lv-dept">Đang có phiếu {fault.fault_no} · {FAULT_STATUS_LABEL[fault.status]}</small>}</div><span className={`pri pri-${item.priority}`}>{item.priority}</span></div>
    <div className="onoff-seg" role="group" aria-label={`Kết quả ${item.code}`}>{(["ok", "ng", "na"] as const).map(value => <button key={value} type="button" aria-pressed={row.result === value} className={row.result === value ? `on v-${value}` : ""} onClick={() => onChange({ result: value })}>{value === "ok" ? "Đạt" : value === "ng" ? "Không đạt" : "N/A"}</button>)}</div>
    {row.result === "ng" && <div className="onoff-run-detail">
      <label className="onoff-field block"><span>Mô tả hư hỏng</span><textarea maxLength={1000} value={row.description || ""} onChange={event => onChange({ description: event.target.value })} placeholder="Ví dụ: 3 đèn downlight tầng 12 không sáng" /></label>
      <label className="onoff-field"><span>Số điểm hỏng</span><input type="number" min={1} value={row.count || ""} onChange={event => onChange({ count: Number(event.target.value) || undefined })} /></label>
      <label className="onoff-field"><span>Ưu tiên</span><select value={row.priority || item.priority} onChange={event => onChange({ priority: event.target.value as Result["priority"] })}>{(["A", "B", "C"] as const).filter(p => p <= item.priority).map(p => <option key={p} value={p}>{p}{p === item.priority ? " (theo PL1)" : " (nâng mức)"}</option>)}</select></label>
      <label className="onoff-field"><span>Ảnh hiện trạng{needPhoto ? " (bắt buộc)" : ""}</span><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => onPhoto(event.target.files?.[0])} /><small>{uploading ? "Đang tải ảnh…" : row.photo ? "Đã có ảnh" : " "}</small></label>
    </div>}
    {row.result === "na" && <label className="onoff-field block"><span>Lý do không kiểm tra được</span><input maxLength={1000} value={row.description || ""} onChange={event => onChange({ description: event.target.value })} /></label>}
  </div>;
}

type FaultFilter = "open" | "overdue" | "resolved" | "closed";
export function FaultsView({ projectId, ops, post, busy }: { projectId: string; ops: OpsState; post: (p: Record<string, unknown>) => Promise<unknown>; busy: boolean }) {
  const now = useNow();
  const [filter, setFilter] = useState<FaultFilter>("open");
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const rows = ops.faults.filter(f => filter === "open" ? OPEN_STATUSES.includes(f.status) : filter === "overdue" ? isOverdue(f, now) : filter === "resolved" ? f.status === "resolved" : f.status === "closed" || f.status === "cancelled");
  const counts = { open: ops.faults.filter(f => OPEN_STATUSES.includes(f.status)).length, overdue: ops.faults.filter(f => isOverdue(f, now)).length, resolved: ops.faults.filter(f => f.status === "resolved").length, closed: ops.faults.filter(f => f.status === "closed" || f.status === "cancelled").length };
  const fault = ops.faults.find(f => f.id === selected);
  return <section className="onoff-faults">
    {notice && <p className="onoff-message" role="status">{notice}</p>}
    <div className="onoff-toolbar">
      <div className="onoff-chips" role="group" aria-label="Lọc phiếu">{([["open", `Đang mở (${counts.open})`], ["overdue", `Quá hạn (${counts.overdue})`], ["resolved", `Chờ BQL xác nhận (${counts.resolved})`], ["closed", `Đã đóng 30 ngày (${counts.closed})`]] as [FaultFilter, string][]).map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{label}</button>)}</div>
      {ops.can.run && ops.list && <button type="button" className="primary" onClick={() => setCreating(true)}>+ Báo hư hỏng</button>}
    </div>
    <div className="onoff-fault-list">{rows.length ? rows.map(f => { const left = hoursLeft(f.due_at, now); return <button type="button" key={f.id} className="onoff-fault-row" onClick={() => setSelected(f.id)}>
      <span className="mono">{f.fault_no}</span>
      <span><b>{f.code} · {f.item_name}</b><small>{f.description}</small></span>
      <span className={`pri pri-${f.priority}`}>Ưu tiên {f.priority}</span>
      <span><span className={`onoff-status st-${f.status === "resolved" ? "submitted" : f.status === "closed" ? "approved" : f.status === "cancelled" ? "" : isOverdue(f, now) ? "returned" : "draft"}`}>{FAULT_STATUS_LABEL[f.status]}</span><small>{OPEN_STATUSES.includes(f.status) ? (left < 0 ? `Quá hạn ${Math.abs(left)} giờ` : `Còn ${left} giờ`) : f.timing ? (f.timing === "on_time" ? "Xử lý đúng hạn" : "Xử lý trễ hạn") : ""}</small></span>
    </button>; }) : <div className="onoff-empty"><p>Không có phiếu trong mục này.</p></div>}</div>
    {creating && ops.list && <CreateFault projectId={projectId} items={allItems(ops.list.data)} busy={busy} onClose={() => setCreating(false)} onCreate={async fault => { const created = await post({ action: "fault.create", fault }) as Fault; setCreating(false); setNotice(`Đã tạo phiếu ${created.fault_no}, hạn ${dt(created.due_at)}.`); }} />}
    {fault && <FaultDialog key={fault.id + fault.updated_at} projectId={projectId} fault={fault} ops={ops} busy={busy} onClose={() => setSelected("")} onAct={async (op, input) => { await post({ action: "fault.update", id: fault.id, op, input, updatedAt: fault.updated_at }); setNotice(`${FAULT_ACTIONS[op].label}: ${fault.fault_no}.`); }} />}
  </section>;
}

function Modal({ title, sub, onClose, children, footer }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="onoff-dialog" onClose={onClose} aria-label={title}><header><div>{sub && <small>{sub}</small>}<h2>{title}</h2></div><button type="button" aria-label="Đóng" onClick={() => ref.current?.close()}>×</button></header><div className="onoff-dialog-body">{children}</div>{footer && <footer>{footer}</footer>}</dialog>;
}

function CreateFault({ projectId, items, busy, onClose, onCreate }: { projectId: string; items: CheckItem[]; busy: boolean; onClose: () => void; onCreate: (fault: Record<string, unknown>) => Promise<void> }) {
  const [code, setCode] = useState(""); const [source, setSource] = useState<FaultSource>("resident"); const [description, setDescription] = useState(""); const [priority, setPriority] = useState(""); const [photo, setPhoto] = useState(""); const [error, setError] = useState(""); const [uploading, setUploading] = useState(false);
  const item = items.find(row => row.code === code);
  return <Modal title="Báo hư hỏng ngoài lượt" sub="Memo 5.3 · Lễ tân tạo phiếu cư dân phản ánh trong 30 phút" onClose={onClose} footer={<button type="button" className="primary" disabled={busy || uploading} onClick={() => { setError(""); onCreate({ code, source, description, priority: priority || undefined, photo: photo || undefined }).catch(problem => setError(problem instanceof Error ? problem.message : "Chưa tạo được phiếu.")); }}>Tạo phiếu</button>}>
    <label className="onoff-field block"><span>Hạng mục</span><select value={code} onChange={event => setCode(event.target.value)}><option value="">Chọn hạng mục</option>{items.map(row => <option key={row.code} value={row.code}>{row.code} · {row.name}</option>)}</select></label>
    <label className="onoff-field block"><span>Nguồn phát hiện</span><select value={source} onChange={event => setSource(event.target.value as FaultSource)}>{(Object.keys(FAULT_SOURCE_LABEL) as FaultSource[]).filter(s => s !== "patrol").map(s => <option key={s} value={s}>{FAULT_SOURCE_LABEL[s]}</option>)}</select></label>
    <label className="onoff-field block"><span>Mô tả hư hỏng</span><textarea maxLength={1000} value={description} onChange={event => setDescription(event.target.value)} placeholder="Không ghi tên, số điện thoại, biển số xe của cư dân." /></label>
    {item && <label className="onoff-field"><span>Ưu tiên</span><select value={priority || item.priority} onChange={event => setPriority(event.target.value)}>{(["A", "B", "C"] as const).filter(p => p <= item.priority).map(p => <option key={p} value={p}>{p}{p === item.priority ? " (theo PL1)" : " (nâng mức)"}</option>)}</select></label>}
    <label className="onoff-field"><span>Ảnh hiện trạng</span><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={async event => { const file = event.target.files?.[0]; if (!file) return; setUploading(true); try { setPhoto(await uploadPhoto(projectId, file)); } catch (problem) { setError(problem instanceof Error ? problem.message : "Chưa tải được ảnh."); } finally { setUploading(false); } }} /><small>{uploading ? "Đang tải…" : photo ? "Đã có ảnh" : " "}</small></label>
    {error && <p className="onoff-message is-error" role="alert">{error}</p>}
  </Modal>;
}

function FaultDialog({ projectId, fault, ops, busy, onClose, onAct }: { projectId: string; fault: Fault; ops: OpsState; busy: boolean; onClose: () => void; onAct: (op: FaultAction, input: Record<string, unknown>) => Promise<void> }) {
  const [op, setOp] = useState<FaultAction | "">("");
  const [input, setInput] = useState<Record<string, unknown>>({ department: fault.department || "Kỹ thuật", assignee: fault.assignee });
  const [error, setError] = useState(""); const [uploading, setUploading] = useState(false);
  const now = useNow();
  const actions = (Object.keys(FAULT_ACTIONS) as FaultAction[]).filter(key => {
    const spec = FAULT_ACTIONS[key];
    if (!(spec.from as readonly string[]).includes(fault.status)) return false;
    if (spec.manage && !ops.can.manage) return false;
    if (!ops.can.run) return false;
    if ((key === "explain" || key === "judge") && fault.source !== "resident") return false;
    if (key === "judge" && !fault.explanation) return false;
    return true;
  });
  const history = ops.events.filter(event => event.fault_id === fault.id);
  const field = (name: string, label: string, multiline = false, placeholder = "") => <label className="onoff-field block"><span>{label}</span>{multiline ? <textarea maxLength={1500} value={String(input[name] || "")} placeholder={placeholder} onChange={event => setInput({ ...input, [name]: event.target.value })} /> : <input maxLength={200} value={String(input[name] || "")} placeholder={placeholder} onChange={event => setInput({ ...input, [name]: event.target.value })} />}</label>;
  return <Modal title={`${fault.code} · ${fault.item_name}`} sub={`${fault.fault_no} · ${FAULT_SOURCE_LABEL[fault.source]} · ${FAULT_STATUS_LABEL[fault.status]}`} onClose={onClose}>
    <dl className="onoff-specs">{[["Ưu tiên", `${fault.priority} · hạn ${dt(fault.due_at)}${isOverdue(fault, now) ? " · ĐÃ QUÁ HẠN" : ""}`], ["Phát hiện", `${dt(fault.detected_at)} · ${fault.created_name}`], ["Vị trí", fault.location || "—"], ["Bộ phận / người xử lý", [fault.department, fault.assignee].filter(Boolean).join(" · ") || "Chưa phân công"], ["Kế hoạch", fault.plan || "—"], ["Biện pháp đã xử lý", fault.action_taken || "—"], ["Kết quả thời hạn", fault.timing ? (fault.timing === "on_time" ? "Đúng hạn" : "Trễ hạn") : "—"], ["Giải trình (cư dân phản ánh)", fault.source === "resident" ? `${fault.explanation || "Chưa có"}${fault.explanation_accepted === null || !fault.explanation ? "" : fault.explanation_accepted ? " · BQL chấp nhận" : " · BQL không chấp nhận"}` : "Không áp dụng"]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p className="onoff-note">{fault.description}</p>
    <div className="onoff-photo-row">{fault.photo_before && <button type="button" className="secondary" onClick={() => void openPhoto(fault.photo_before!)}>Xem ảnh hiện trạng</button>}{fault.photo_after && <button type="button" className="secondary" onClick={() => void openPhoto(fault.photo_after!)}>Xem ảnh sau xử lý</button>}</div>
    {actions.length > 0 && <div className="onoff-fault-actions">
      <div className="onoff-chips">{actions.map(key => <button key={key} type="button" aria-pressed={op === key} className={op === key ? "on" : ""} onClick={() => { setOp(key); setError(""); }}>{FAULT_ACTIONS[key].label}</button>)}</div>
      {op && <div className="onoff-fault-form">
        {op === "assign" && <><label className="onoff-field"><span>Bộ phận xử lý</span><select value={String(input.department)} onChange={event => setInput({ ...input, department: event.target.value })}>{DEPARTMENTS.map(d => <option key={d}>{d}</option>)}</select></label>{field("assignee", "Người xử lý")}</>}
        {op === "wait" && field("plan", "Kế hoạch, ngày dự kiến hoàn thành", true, "Ví dụ: chờ nhà thầu thay driver LED, dự kiến 03/12")}
        {op === "resolve" && <>{field("action_taken", "Biện pháp đã xử lý", true)}<label className="onoff-field"><span>Ảnh sau xử lý{fault.priority === "A" ? " (bắt buộc)" : ""}</span><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={async event => { const file = event.target.files?.[0]; if (!file) return; setUploading(true); try { setInput({ ...input, photo_after: await uploadPhoto(projectId, file) }); } catch (problem) { setError(problem instanceof Error ? problem.message : "Chưa tải được ảnh."); } finally { setUploading(false); } }} /><small>{uploading ? "Đang tải…" : input.photo_after ? "Đã có ảnh" : " "}</small></label></>}
        {op === "explain" && field("explanation", "Giải trình của nhân sự tuần tra", true, "Ví dụ: hư hỏng phát sinh sau lượt TT3 gần nhất")}
        {op === "judge" && <div className="onoff-chips">{[true, false].map(value => <button key={String(value)} type="button" aria-pressed={input.accepted === value} className={input.accepted === value ? "on" : ""} onClick={() => setInput({ ...input, accepted: value })}>{value ? "Chấp nhận giải trình" : "Không chấp nhận"}</button>)}</div>}
        {(op === "reopen" || op === "cancel" || op === "note" || op === "close") && field("note", op === "close" ? "Ghi chú khi đóng (không bắt buộc)" : op === "note" ? "Ghi chú" : "Lý do", true)}
        {op !== "close" && op !== "cancel" && fault.priority !== "A" && <label className="onoff-field"><span>Nâng mức ưu tiên</span><select value={String(input.priority || "")} onChange={event => setInput({ ...input, priority: event.target.value || undefined })}><option value="">Giữ {fault.priority}</option>{(["A", "B"] as const).filter(p => p < fault.priority).map(p => <option key={p} value={p}>{p}</option>)}</select></label>}
        {error && <p className="onoff-message is-error" role="alert">{error}</p>}
        <button type="button" className="primary" disabled={busy || uploading} onClick={() => { setError(""); onAct(op, input).catch(problem => setError(problem instanceof Error ? problem.message : "Chưa cập nhật được.")); }}>{FAULT_ACTIONS[op].label}</button>
      </div>}
    </div>}
    <h3 className="onoff-sub">Lịch sử phiếu</h3>
    <ul className="onoff-events">{history.map(event => <li key={event.at + event.action}><b>{event.action}</b> · {event.actor_name} · {dt(event.at)}{event.note ? <span>{event.note}</span> : null}</li>)}</ul>
  </Modal>;
}
