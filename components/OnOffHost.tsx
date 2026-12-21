"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LEVEL_LABEL, ONOFF_ROUNDS, ONOFF_STANDARD as standard, PEAK, PEAK_CODES, RULE_TYPES, WEEKDAYS,
  analyzeList, deviation, effectiveRule, itemsForRound, onOffSearch, ruleLabel, standardSlots, formatMinutes, validateList,
  type CustomItem, type Level, type ListData, type ProjectItem, type Rule, type StdItem,
} from "@/lib/onoff-shared";
import type { OnOffList, OnOffState } from "@/lib/onoff";
import type { OpsState } from "@/lib/onoff-ops";
import { FaultsView, TodayView, useOps } from "@/components/OnOffOps";
import { KpiView } from "@/components/OnOffKpi";
import { MailView } from "./OnOffMail";
import { formatVnDateTime } from "@/lib/vn-date";

type Tab = "today" | "faults" | "kpi" | "mail" | "list" | "approval" | "preview" | "standard";
type Filter = "all" | "pending" | "changed" | "skip";
const STATUS_LABEL: Record<string, string> = { draft: "Đang soạn", submitted: "Chờ duyệt", returned: "Bị trả lại", approved: "Đã duyệt", superseded: "Đã thay thế" };
const dateTime = (value: string | null) => formatVnDateTime(value) || "—";
const dateOnly = (value: string | null) => value ? value.split("-").reverse().join("/") : "—";
const levelClass = (level: Level) => level === "site" ? "lv-site" : level === "dept" ? "lv-dept" : level === "division" ? "lv-division" : "lv-info";

export function OnOffHost({ projectId, projectName, initialState, initialOps }: { projectId: string; projectName: string; initialState: OnOffState; initialOps: OpsState }) {
  const [state, setState] = useState(initialState);
  const { ops, post, busy: opsBusy } = useOps(projectId, initialOps);
  const editable = state.can.propose && (!state.open || state.open.status === "draft" || state.open.status === "returned");
  const base = state.open || state.upcoming || state.current;
  const [data, setData] = useState<ListData>(() => base?.data || validateList({ items: {} }));
  const [savedText, setSavedText] = useState(() => JSON.stringify(base?.data || validateList({ items: {} })));
  const dirty = JSON.stringify(data) !== savedText;
  const [tab, setTab] = useState<Tab>(initialOps.list ? "today" : state.open?.status === "submitted" ? "approval" : "list");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // UX-19: bulk "apply standard" can be undone until the next change.
  const [undoItems, setUndoItems] = useState<Record<string, ProjectItem> | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [group, setGroup] = useState("");
  const [search, setSearch] = useState("");
  const [code, setCode] = useState("");
  const month = Number(state.today.slice(5, 7));
  const report = useMemo(() => analyzeList(data, month), [data, month]);
  const changedCodes = useMemo(() => new Set(report.changes.filter(c => c.level !== "info").map(c => c.code)), [report]);
  const draftKey = `ap-onoff-v2-${projectId}`;

  useEffect(() => { try { const text = sessionStorage.getItem(draftKey); if (text && editable) { const draft = JSON.parse(text); if (draft.base === (state.open?.updated_at || "new")) { setData(validateList(draft.data)); setMessage("Đã khôi phục thay đổi chưa lưu trong tab này."); } } } catch { /* bản lưu tạm hỏng không thay dữ liệu trên hệ thống */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { if (dirty && editable) sessionStorage.setItem(draftKey, JSON.stringify({ base: state.open?.updated_at || "new", data })); else sessionStorage.removeItem(draftKey); } catch { /* vẫn lưu được lên hệ thống */ } }, [data, dirty, editable, draftKey, state.open?.updated_at]);
  useEffect(() => { if (!dirty) return; const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; }; window.addEventListener("beforeunload", guard); return () => window.removeEventListener("beforeunload", guard); }, [dirty]);

  function adopt(next: OnOffState, note: string) {
    setState(next);
    const fresh = next.open || next.upcoming || next.current;
    const nextData = fresh?.data || validateList({ items: {} });
    setData(nextData); setSavedText(JSON.stringify(nextData)); setMessage(note); setError("");
    try { sessionStorage.removeItem(draftKey); } catch { /* không bắt buộc */ }
  }
  async function act(action: string, extra: Record<string, unknown> = {}, note = "") {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/onoff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, projectId, id: state.open?.id || extra.id || "", updatedAt: state.open?.updated_at || extra.updatedAt || "", ...extra }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Chưa thực hiện được.");
      adopt(body as OnOffState, note);
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Chưa thực hiện được."); }
    finally { setBusy(false); }
  }
  async function save() { try { validateList(data); } catch (problem) { setError(problem instanceof Error ? problem.message : "Kiểm tra lại nội dung."); return; } await act("save", { data }, `Đã lưu bản soạn cho ${projectName}.`); }
  async function submit() {
    if (dirty) { setError("Lưu bản soạn trước khi gửi duyệt."); return; }
    try { validateList(data, true); } catch (problem) { setError(problem instanceof Error ? problem.message : "Kiểm tra lại nội dung."); return; }
    await act("submit", {}, "Đã gửi duyệt. Người duyệt sẽ thấy bản này trong tab Duyệt & phiên bản.");
    setTab("approval");
  }
  function setItem(itemCode: string, patch: Partial<ProjectItem>) { setUndoItems(null); setData(previous => ({ ...previous, items: { ...previous.items, [itemCode]: { ...previous.items[itemCode], ...patch } } })); }
  function applyGroupAsStandard() {
    const targets = standard.items.filter(item => (!group || item.group === group) && data.items[item.code].status === "pending");
    if (!targets.length) return;
    if (!window.confirm(`Đánh dấu ${targets.length} hạng mục là "Áp dụng theo chuẩn"? Bạn vẫn cần kiểm tra thực tế từng hạng mục trước khi gửi duyệt.`)) return;
    setUndoItems(Object.fromEntries(targets.map(item => [item.code, data.items[item.code]])));
    setData(previous => ({ ...previous, items: { ...previous.items, ...Object.fromEntries(targets.map(item => [item.code, { ...previous.items[item.code], status: "apply" as const }])) } }));
    setMessage(`Đã đánh dấu ${targets.length} hạng mục "Áp dụng theo chuẩn". Kiểm tra thực tế trước khi gửi duyệt.`);
  }

  const items = standard.items.filter(item => {
    const row = data.items[item.code];
    if (group && item.group !== group) return false;
    if (filter === "pending" && row.status !== "pending") return false;
    if (filter === "skip" && row.status !== "skip") return false;
    if (filter === "changed" && !changedCodes.has(item.code)) return false;
    return !search || onOffSearch([item.code, item.name, item.location, row.location].join(" ")).includes(onOffSearch(search.trim()));
  });
  const selected = standard.items.find(item => item.code === code);
  const open = state.open;

  return <div className="onoff-host">
    <Workflow state={state} dirty={dirty} />
    {error && <div className="onoff-message is-error" role="alert">{error}</div>}
    {message && <p className="onoff-message" role="status">{message}{undoItems ? <> <button type="button" className="text-button" onClick={() => { const restore = undoItems; setUndoItems(null); setData(previous => ({ ...previous, items: { ...previous.items, ...restore } })); setMessage("Đã hoàn tác đánh dấu hàng loạt."); }}>Hoàn tác</button></> : null}</p>}
    <nav className="onoff-tabs" aria-label="Chức năng Lịch ON/OFF">
      {([["today", "Hôm nay"], ["faults", "Phiếu hư hỏng"], ["kpi", "KPI tháng"], ["mail", "Email tự động"], ["list", "Danh mục dự án"], ["approval", "Duyệt & phiên bản"], ["preview", "Xem trước lượt"], ["standard", "Bộ chuẩn PL1"]] as [Tab, string][]).map(([id, label]) =>
        <button key={id} type="button" data-tour={`onoff-tab-${id}`} className={tab === id ? "on" : ""} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
          {label}{id === "approval" && open?.status === "submitted" ? <span className="onoff-dot" aria-label="có bản chờ duyệt" /> : null}
        </button>)}
    </nav>

    {tab === "today" && <TodayView projectId={projectId} ops={ops} post={post} busy={opsBusy} onFaults={() => setTab("faults")} />}
    {tab === "faults" && <FaultsView projectId={projectId} ops={ops} post={post} busy={opsBusy} />}
    {tab === "kpi" && <KpiView projectId={projectId} />}
    {tab === "mail" && <MailView projectId={projectId} />}
    {tab === "list" && <section className="onoff-list">
      <p className="onoff-legend">Ký hiệu: <b>TT1/TT2/TT3</b> lượt kiểm tra 1, 2, 3 trong ngày · <b>PM</b> bảo trì định kỳ · <b>BMS</b> hệ thống quản lý tòa nhà · <b>PL1</b> bộ hạng mục chuẩn của công ty (Phụ lục 1).</p>
      <div className="onoff-progress">
        <div><strong>{report.reviewed}/{standard.items.length}</strong><span>Đã rà soát</span></div>
        <div><strong>{report.applied}</strong><span>Áp dụng{data.custom.length ? ` (gồm ${data.custom.length} mục riêng)` : ""}</span></div>
        <div><strong>{report.skipped}</strong><span>Không áp dụng</span></div>
        <div><strong>{changedCodes.size}</strong><span>Khác chuẩn, cần duyệt</span></div>
        <div className="onoff-progress-bar" role="progressbar" aria-label="Tiến độ rà soát" aria-valuemin={0} aria-valuemax={standard.items.length} aria-valuenow={report.reviewed}><span style={{ width: `${(report.reviewed / standard.items.length) * 100}%` }} /></div>
      </div>
      {!editable && <p className="onoff-readonly">{!state.can.propose ? "Bạn có quyền xem. Trưởng BQL hoặc Kỹ sư trưởng soạn danh mục." : open?.status === "submitted" ? "Bản này đang chờ duyệt nên không sửa được. Người duyệt có thể trả lại để sửa." : "Đang xem bản đã duyệt."}</p>}
      {report.warnings.length > 0 && <div className="onoff-message is-warn">{report.warnings.map(text => <p key={text}>{text}</p>)}</div>}
      <div className="onoff-toolbar">
        <div className="onoff-chips" role="group" aria-label="Lọc theo trạng thái">
          {([["all", "Tất cả"], ["pending", `Chưa rà soát (${report.pending.length})`], ["changed", `Khác chuẩn (${changedCodes.size})`], ["skip", `Không áp dụng (${report.skipped})`]] as [Filter, string][]).map(([id, label]) =>
            <button key={id} type="button" aria-pressed={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{label}</button>)}
        </div>
        <label className="onoff-field"><span>Nhóm hệ thống</span><select id="onoff-group" value={group} onChange={event => setGroup(event.target.value)}><option value="">Tất cả 12 nhóm</option>{standard.groups.map(item => <option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}</select></label>
        <label className="onoff-field grow"><span>Tìm hạng mục</span><input id="onoff-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Mã, tên thiết bị, vị trí…" /></label>
        {editable && report.pending.length > 0 && <button type="button" className="secondary onoff-bulk" onClick={applyGroupAsStandard}>{group ? "Áp dụng theo chuẩn cho nhóm này" : "Áp dụng theo chuẩn cho mục chưa rà soát"}</button>}
      </div>
      <div className="onoff-table" role="table" aria-label="Danh mục hạng mục">
        <div className="onoff-row head" role="row"><span role="columnheader">Mã</span><span role="columnheader">Hạng mục</span><span role="columnheader">Bật / tắt</span><span role="columnheader">Kiểm tra</span><span role="columnheader">Trạng thái</span></div>
        {standard.groups.filter(g => items.some(item => item.group === g.id)).map(g => <div key={g.id} role="rowgroup">
          <div className="onoff-group-row" role="row"><span role="cell">{g.id} · {g.name}</span></div>
          {items.filter(item => item.group === g.id).map(item => <ItemRow key={item.code} item={item} row={data.items[item.code]} changed={changedCodes.has(item.code)} level={report.changes.filter(c => c.code === item.code && c.level !== "info").map(c => c.level)} month={month} onOpen={() => setCode(item.code)} />)}
        </div>)}
        {!items.length && <div className="onoff-empty"><p>Không có hạng mục phù hợp bộ lọc.</p><button type="button" className="secondary" onClick={() => { setFilter("all"); setGroup(""); setSearch(""); }}>Xóa bộ lọc</button></div>}
      </div>
      <CustomItems data={data} editable={editable} onChange={custom => setData(previous => ({ ...previous, custom }))} />
      <RoundWindows data={data} editable={editable} onChange={rounds => setData(previous => ({ ...previous, rounds }))} />
      <label className="onoff-field block"><span>Ghi chú của dự án</span><textarea id="onoff-note" maxLength={2000} disabled={!editable} value={data.note} onChange={event => setData(previous => ({ ...previous, note: event.target.value }))} /></label>
      {editable && <div className="onoff-actions sticky">
        <span className="onoff-actions-state">{dirty ? "Có thay đổi chưa lưu" : open ? `Bản soạn phiên bản ${open.version} · lưu ${dateTime(open.updated_at)}` : "Chưa có bản soạn"}</span>
        <button type="button" className="secondary" disabled={busy || !dirty} onClick={() => void save()}>{busy ? "Đang lưu…" : "Lưu bản soạn"}</button>
        <button type="button" className="primary" disabled={busy || dirty || !open || report.pending.length > 0} title={report.pending.length ? "Rà soát hết các hạng mục trước khi gửi duyệt" : undefined} onClick={() => void submit()}>Gửi duyệt</button>
      </div>}
    </section>}

    {tab === "approval" && <Approval state={state} busy={busy} projectId={projectId} onAct={act} month={month} />}
    {tab === "preview" && <Preview data={data} />}
    {tab === "standard" && <StandardRef month={month} />}

    {selected && <ItemEditor key={selected.code} item={selected} row={data.items[selected.code]} editable={editable} month={month} onClose={() => setCode("")} onSave={patch => { setItem(selected.code, patch); setCode(""); setMessage(`Đã cập nhật ${selected.code} vào bản soạn. Bấm "Lưu bản soạn" để lưu lên hệ thống.`); }} />}
  </div>;
}

function Workflow({ state, dirty }: { state: OnOffState; dirty: boolean }) {
  const open = state.open, upcoming = state.upcoming, current = state.current;
  const steps = [
    { id: "draft", label: "Soạn danh mục", done: !!open && open.status !== "draft" && open.status !== "returned" || (!open && !!(upcoming || current)) },
    { id: "submit", label: "Gửi duyệt", done: !!open && open.status === "submitted" || (!open && !!(upcoming || current)) },
    { id: "approve", label: "Duyệt theo phân cấp", done: !open && !!(upcoming || current) },
    { id: "timer", label: "Cài timer / BMS", done: !open && !!(upcoming?.timer_confirmed_at || (!upcoming && current)) },
    { id: "active", label: "Đang áp dụng", done: !!current && !open && !upcoming },
  ];
  const activeIndex = steps.findIndex(step => !step.done);
  return <section className="onoff-workflow" aria-label="Tiến trình danh mục">
    <div className="onoff-workflow-head">
      <div>
        <strong>{current ? `Đang áp dụng phiên bản ${current.version}` : "Dự án chưa có danh mục đang áp dụng"}</strong>
        <p>{current ? `Hiệu lực từ ${dateOnly(current.effective_from)} · cài timer ${dateTime(current.timer_confirmed_at)} · bộ chuẩn ${current.standard_version}` : `Bộ chuẩn ${standard.version} · ${standard.items.length} hạng mục · ${standard.groups.length} nhóm. Lượt kiểm tra hằng ngày chỉ bắt đầu khi có danh mục đang áp dụng.`}</p>
      </div>
      {open ? <span className={`onoff-status st-${open.status}`}>Phiên bản {open.version} · {STATUS_LABEL[open.status]}{dirty ? " · chưa lưu" : ""}</span> : upcoming ? <span className="onoff-status st-approved">Phiên bản {upcoming.version} · {upcoming.timer_confirmed_at ? `hiệu lực ${dateOnly(upcoming.effective_from)}` : "chờ cài timer"}</span> : null}
    </div>
    <ol className="onoff-steps">{steps.map((step, index) => <li key={step.id} className={step.done ? "done" : index === activeIndex ? "now" : ""}><span>{index + 1}</span>{step.label}</li>)}</ol>
    {open?.status === "returned" && <p className="onoff-message is-error">Trả lại bởi {open.returned_name} lúc {dateTime(open.returned_at)}: {open.returned_reason}</p>}
  </section>;
}

function ItemRow({ item, row, changed, level, month, onOpen }: { item: StdItem; row: ProjectItem; changed: boolean; level: Level[]; month: number; onOpen: () => void }) {
  const show = (value: string, stdText: string) => value || (standardSlots(stdText, month)?.map(formatMinutes).join(" / ") ?? stdText.split("\n")[0]);
  const top: Level | undefined = level.includes("division") ? "division" : level.includes("dept") ? "dept" : level.includes("site") ? "site" : undefined;
  return <button type="button" role="row" className={`onoff-row st-${row.status}`} onClick={onOpen}>
    <span role="cell" className="mono">{item.code}{item.locked ? <small className="onoff-lock" title="Hạng mục an toàn">An toàn</small> : null}</span>
    <span role="cell" className="name"><b>{item.name}</b><small>{row.location || item.location}</small></span>
    <span role="cell" className="times"><span className={row.on ? "adj" : ""}><em>Bật</em>{show(row.on, item.on)}</span><span className={row.off ? "adj" : ""}><em>Tắt</em>{show(row.off, item.off)}</span></span>
    <span role="cell" className="rule">{ruleLabel(effectiveRule(item, row))}<small className={`pri pri-${item.priority}`}>Ưu tiên {item.priority} · {item.hours} giờ</small></span>
    <span role="cell" className="state">
      <span className={`onoff-badge b-${row.status}`}>{row.status === "pending" ? "Chưa rà soát" : row.status === "skip" ? "Không áp dụng" : changed ? "Có điều chỉnh" : "Áp dụng"}</span>
      {top ? <small className={levelClass(top)}>{LEVEL_LABEL[top as Exclude<Level, "info">]}</small> : null}
    </span>
  </button>;
}

function RuleEditor({ rule, onChange, disabled }: { rule: Rule; onChange: (rule: Rule) => void; disabled: boolean }) {
  const toggle = (id: string) => {
    const rounds = rule.rounds || [];
    const next = rule.type === "daily" ? [id] : rounds.includes(id) ? rounds.filter(x => x !== id) : [...rounds, id];
    onChange({ ...rule, rounds: ONOFF_ROUNDS.map(r => r.id).filter(x => next.includes(x)) });
  };
  return <fieldset className="onoff-rule" disabled={disabled}>
    <legend>Quy tắc kiểm tra</legend>
    <div className="onoff-chips">{RULE_TYPES.map(type => <button key={type.id} type="button" aria-pressed={rule.type === type.id} className={rule.type === type.id ? "on" : ""} onClick={() => onChange(type.id === "weekly" ? { type: "weekly", weekday: rule.weekday ?? 1, extra: rule.extra } : type.id === "monthly" ? { type: "monthly", day: rule.day ?? 5, extra: rule.extra } : { type: type.id, rounds: type.id === "daily" ? [(rule.rounds || ["PM"])[0]] : rule.rounds?.length ? rule.rounds : type.id === "shift" ? ["TT1", "TT2", "TT3"] : ["TT2"], extra: rule.extra })}>{type.label}</button>)}</div>
    {(rule.type === "round" || rule.type === "shift" || rule.type === "daily") && <div className="onoff-round-checks">{ONOFF_ROUNDS.map(round => <label key={round.id}><input type={rule.type === "daily" ? "radio" : "checkbox"} name="onoff-rule-round" checked={(rule.rounds || []).includes(round.id)} onChange={() => toggle(round.id)} />{round.id} · {round.name}</label>)}</div>}
    {rule.type === "weekly" && <label className="onoff-field"><span>Thứ trong tuần</span><select value={rule.weekday ?? 1} onChange={event => onChange({ ...rule, weekday: Number(event.target.value) })}>{WEEKDAYS.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label>}
    {rule.type === "monthly" && <label className="onoff-field"><span>Ngày trong tháng (1–28)</span><input type="number" min={1} max={28} value={rule.day ?? 5} onChange={event => onChange({ ...rule, day: Number(event.target.value) })} /></label>}
  </fieldset>;
}

function ItemEditor({ item, row, editable, month, onClose, onSave }: { item: StdItem; row: ProjectItem; editable: boolean; month: number; onClose: () => void; onSave: (patch: ProjectItem) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<ProjectItem>(() => ({ ...row, status: row.status === "pending" && editable ? "apply" : row.status }));
  const [problem, setProblem] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  const rule = draft.rule || (item.rule as Rule);
  const single = analyzeList({ ...validateList({ items: {} }), items: { ...validateList({ items: {} }).items, [item.code]: draft } }, month);
  const levels = single.changes.filter(change => change.code === item.code && change.level !== "info");
  const devText = (value: string, stdText: string) => { if (!value) return ""; const dev = deviation(stdText, value, month); return dev === null ? "Không so được với giờ chuẩn → Trưởng phòng duyệt" : `Lệch ${dev} phút → ${dev <= 30 ? "Trưởng BQL" : "Trưởng phòng"} duyệt`; };
  function confirm() {
    try {
      const test = validateList({ items: { [item.code]: draft } });
      const clean = test.items[item.code];
      if (levels.length && !clean.reason) throw new Error("Ghi lý do cho thay đổi này.");
      if (clean.status === "skip" && !clean.reason) throw new Error("Ghi lý do không áp dụng.");
      onSave(clean);
    } catch (error) { setProblem(error instanceof Error ? error.message : "Kiểm tra lại nội dung."); }
  }
  return <dialog ref={dialog} className="onoff-dialog" aria-labelledby="onoff-item-title" onClose={onClose}>
    <header><div><small>{item.code} · {standard.groups.find(g => g.id === item.group)?.name}</small><h2 id="onoff-item-title">{item.name}</h2></div><button type="button" aria-label="Đóng" onClick={() => dialog.current?.close()}>×</button></header>
    <div className="onoff-dialog-body">
      <dl className="onoff-specs">{[["Vị trí chuẩn", item.location], ["Giờ bật chuẩn", item.on], ["Giờ tắt chuẩn", item.off], ["Giảm tải", item.saving], ["Chế độ", item.mode], ["Thông số", item.settings], ["Thực hiện", item.operator], ["Kiểm tra", item.inspector], ["Kiểm tra theo PL1", item.roundsText], ["Ưu tiên", `${item.priority} · hạn xử lý ${item.hours} giờ`]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="pre">{value || "—"}</dd></div>)}</dl>
      {item.note && <p className="onoff-note">{item.note}</p>}
      {item.locked && <p className="onoff-message is-warn">Hạng mục PCCC, an toàn (Memo 5.1.2): không đổi giờ, không bỏ giảm tải. Chỉ không áp dụng khi dự án không có thiết bị, cần Văn phòng Khối duyệt.</p>}
      {PEAK_CODES.includes(item.code) && <p className="onoff-message is-warn">Không chạy trong giờ cao điểm {PEAK.label}, trừ khi thiếu nước sinh hoạt.</p>}
      <fieldset className="onoff-edit" disabled={!editable}>
        <legend>Áp dụng tại dự án</legend>
        <div className="onoff-chips" role="group" aria-label="Áp dụng">{(["apply", "skip"] as const).map(value => <button key={value} type="button" aria-pressed={draft.status === value} className={draft.status === value ? "on" : ""} onClick={() => setDraft({ ...draft, status: value })}>{value === "apply" ? "Áp dụng" : "Không áp dụng"}</button>)}</div>
        {draft.status === "apply" && <>
          <label className="onoff-field block"><span>Vị trí thực tế tại dự án</span><input id="onoff-item-location" maxLength={240} value={draft.location} placeholder={item.location} onChange={event => setDraft({ ...draft, location: event.target.value })} /></label>
          <div className="onoff-two">
            <label className="onoff-field"><span>Giờ bật của dự án</span><input id="onoff-item-on" maxLength={40} value={draft.on} disabled={item.locked} placeholder="Để trống = theo chuẩn" onChange={event => setDraft({ ...draft, on: event.target.value })} /><small>{devText(draft.on, item.on) || "Dạng HH:MM; nhiều mốc cách nhau bằng \" / \""}</small></label>
            <label className="onoff-field"><span>Giờ tắt của dự án</span><input id="onoff-item-off" maxLength={40} value={draft.off} disabled={item.locked} placeholder="Để trống = theo chuẩn" onChange={event => setDraft({ ...draft, off: event.target.value })} /><small>{devText(draft.off, item.off) || " "}</small></label>
          </div>
          <label className="onoff-field block"><span>Khung giảm tải của dự án</span><input id="onoff-item-dimming" maxLength={300} value={draft.dimming} disabled={draft.dimmingOff || item.locked} placeholder={item.saving} onChange={event => setDraft({ ...draft, dimming: event.target.value })} /></label>
          {!item.locked && <label className="onoff-check"><input type="checkbox" checked={draft.dimmingOff} onChange={event => setDraft({ ...draft, dimmingOff: event.target.checked })} />Bỏ khung giảm tải (Trưởng phòng duyệt)</label>}
          <RuleEditor rule={rule} disabled={!editable} onChange={next => setDraft({ ...draft, rule: next })} />
          {draft.rule && <button type="button" className="text-button" onClick={() => setDraft({ ...draft, rule: null })}>Dùng lại quy tắc chuẩn ({ruleLabel(item.rule as Rule)})</button>}
          <label className="onoff-field block"><span>Người phụ trách tại dự án</span><input id="onoff-item-assignee" maxLength={120} value={draft.assignee} placeholder={item.operator} onChange={event => setDraft({ ...draft, assignee: event.target.value })} /></label>
        </>}
        <label className="onoff-field block"><span>Lý do {draft.status === "skip" ? "không áp dụng" : "điều chỉnh"}{levels.length || draft.status === "skip" ? " (bắt buộc)" : ""}</span><textarea id="onoff-item-reason" maxLength={1200} value={draft.reason} onChange={event => setDraft({ ...draft, reason: event.target.value })} /></label>
      </fieldset>
      {levels.length > 0 && <ul className="onoff-levels">{levels.map(change => <li key={change.field} className={levelClass(change.level)}><b>{change.label}</b>: {change.to} · {LEVEL_LABEL[change.level as Exclude<Level, "info">]}{change.note ? ` · ${change.note}` : ""}</li>)}</ul>}
      {problem && <p className="onoff-message is-error" role="alert">{problem}</p>}
    </div>
    <footer>{editable ? <><button type="button" className="secondary" onClick={() => dialog.current?.close()}>Hủy</button><button type="button" className="primary" onClick={confirm}>Cập nhật vào bản soạn</button></> : <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Đóng</button>}</footer>
  </dialog>;
}

function CustomItems({ data, editable, onChange }: { data: ListData; editable: boolean; onChange: (custom: CustomItem[]) => void }) {
  const [groupId, setGroupId] = useState(standard.groups[0].id);
  function add() {
    const used = data.custom.filter(row => row.group === groupId).map(row => Number(row.code.split("-P")[1]));
    const next = (used.length ? Math.max(...used) : 0) + 1;
    onChange([...data.custom, { code: `${groupId}-P${String(next).padStart(2, "0")}`, group: groupId, name: "", location: "", on: "", off: "", mode: "", priority: "B", rule: { type: "round", rounds: ["TT2"] }, reason: "" }]);
  }
  const update = (index: number, patch: Partial<CustomItem>) => onChange(data.custom.map((row, i) => i === index ? { ...row, ...patch } : row));
  if (!editable && !data.custom.length) return null;
  return <details className="onoff-panel" open={data.custom.length > 0}>
    <summary>Hạng mục riêng của dự án <small>{data.custom.length ? `${data.custom.length} mục · Trưởng phòng duyệt` : "Dòng dự phòng theo Memo 5.1.1"}</small></summary>
    {data.custom.map((row, index) => <fieldset key={row.code} className="onoff-custom" disabled={!editable}>
      <legend>{row.code}</legend>
      <label className="onoff-field grow"><span>Tên hạng mục</span><input value={row.name} maxLength={200} onChange={event => update(index, { name: event.target.value })} /></label>
      <label className="onoff-field"><span>Vị trí</span><input value={row.location} maxLength={240} onChange={event => update(index, { location: event.target.value })} /></label>
      <label className="onoff-field"><span>Giờ bật</span><input value={row.on} maxLength={40} placeholder="HH:MM" onChange={event => update(index, { on: event.target.value })} /></label>
      <label className="onoff-field"><span>Giờ tắt</span><input value={row.off} maxLength={40} placeholder="HH:MM" onChange={event => update(index, { off: event.target.value })} /></label>
      <label className="onoff-field"><span>Ưu tiên</span><select value={row.priority} onChange={event => update(index, { priority: event.target.value as CustomItem["priority"] })}><option value="A">A · 4 giờ</option><option value="B">B · 24 giờ</option><option value="C">C · 72 giờ</option></select></label>
      <RuleEditor rule={row.rule} disabled={!editable} onChange={rule => update(index, { rule })} />
      <label className="onoff-field block"><span>Lý do bổ sung</span><input value={row.reason} maxLength={1200} onChange={event => update(index, { reason: event.target.value })} /></label>
      {editable && <button type="button" className="text-button danger" onClick={() => onChange(data.custom.filter((_, i) => i !== index))}>Bỏ hạng mục này</button>}
    </fieldset>)}
    {editable && <div className="onoff-add"><label className="onoff-field"><span>Nhóm</span><select value={groupId} onChange={event => setGroupId(event.target.value)}>{standard.groups.map(g => <option key={g.id} value={g.id}>{g.id} · {g.name}</option>)}</select></label><button type="button" className="secondary" onClick={add}>+ Thêm hạng mục riêng</button></div>}
  </details>;
}

function RoundWindows({ data, editable, onChange }: { data: ListData; editable: boolean; onChange: (rounds: ListData["rounds"]) => void }) {
  const changed = ONOFF_ROUNDS.filter(round => { const row = data.rounds[round.id]; return row.start !== round.start || row.end !== round.end || row.grace !== round.grace; }).length;
  return <details className="onoff-panel">
    <summary>Khung giờ lượt kiểm tra <small>{changed ? `${changed} lượt khác chuẩn` : "Theo Memo 5.2"}</small></summary>
    <div className="onoff-rounds">{ONOFF_ROUNDS.map(round => { const row = data.rounds[round.id]; const set = (patch: Partial<typeof row>) => onChange({ ...data.rounds, [round.id]: { ...row, ...patch } }); return <fieldset key={round.id} disabled={!editable}>
      <legend>{round.id} · {round.name} <small>{round.department} · chuẩn {round.start}–{round.end}, trễ {round.grace} phút</small></legend>
      <label className="onoff-field"><span>Bắt đầu</span><input type="time" value={row.start} onChange={event => set({ start: event.target.value })} /></label>
      <label className="onoff-field"><span>Kết thúc</span><input type="time" value={row.end} onChange={event => set({ end: event.target.value })} /></label>
      <label className="onoff-field"><span>Cho phép trễ (phút)</span><input type="number" min={0} max={180} value={row.grace} onChange={event => set({ grace: Number(event.target.value) })} /></label>
    </fieldset>; })}</div>
  </details>;
}

function Approval({ state, busy, projectId, onAct, month }: { state: OnOffState; busy: boolean; projectId: string; onAct: (action: string, extra?: Record<string, unknown>, note?: string) => Promise<void>; month: number }) {
  const open = state.open, upcoming = state.upcoming;
  const [reason, setReason] = useState("");
  const [effective, setEffective] = useState(state.today);
  const [timerNote, setTimerNote] = useState("");
  const focus: OnOffList | null = open || upcoming || state.current;
  const report = focus ? analyzeList(focus.data, month) : null;
  const byLevel = (level: Level) => report?.changes.filter(change => change.level === level) || [];
  const levels: { id: "site" | "dept" | "division"; needed: boolean; at: string | null; name: string | null; can: boolean }[] = focus ? [
    { id: "site", needed: focus.needs_site, at: focus.site_approved_at, name: focus.site_approved_name, can: state.can.approveSite || state.can.approveDept },
    { id: "dept", needed: true, at: focus.dept_approved_at, name: focus.dept_approved_name, can: state.can.approveDept },
    { id: "division", needed: focus.needs_division, at: focus.division_approved_at, name: focus.division_approved_name, can: state.can.approveDivision },
  ] : [];
  const canReturn = open?.status === "submitted" && (state.can.approveSite || state.can.approveDept || state.can.approveDivision);
  return <section className="onoff-approval">
    {!focus && <div className="onoff-empty"><h3>Chưa có phiên bản nào</h3><p>Trưởng BQL hoặc Kỹ sư trưởng rà soát danh mục ở tab Danh mục dự án, lưu và gửi duyệt.</p></div>}
    {focus && report && <>
      <div className="onoff-approval-head">
        <div><h2>Phiên bản {focus.version} · {STATUS_LABEL[focus.status]}</h2><p>Soạn bởi {focus.created_name} · {focus.submitted_at ? `gửi duyệt ${dateTime(focus.submitted_at)} bởi ${focus.submitted_name}` : "chưa gửi duyệt"}</p></div>
        <a className="secondary" href={`/api/onoff?project=${encodeURIComponent(projectId)}&download=timer&id=${focus.id}`}>Tải bảng cài timer (CSV)</a>
      </div>
      <div className="onoff-signoff">{levels.filter(level => level.needed).map(level => <div key={level.id} className={level.at ? "done" : ""}>
        <strong>{LEVEL_LABEL[level.id]}</strong>
        <span>{level.at ? `Đã duyệt bởi ${level.name} · ${dateTime(level.at)}` : `${byLevel(level.id).length} thay đổi${level.id === "dept" ? " · gồm danh sách áp dụng" : ""}`}</span>
        {focus.status === "submitted" && !level.at && level.can && <div className="onoff-signoff-act">
          {level.id === "dept" && <label className="onoff-field"><span>Hiệu lực từ ngày</span><input type="date" min={state.today} value={effective} onChange={event => setEffective(event.target.value)} /></label>}
          <button type="button" className="primary" disabled={busy} onClick={() => void onAct("approve", { level: level.id, effectiveFrom: effective }, `${LEVEL_LABEL[level.id]}: đã duyệt phiên bản ${focus.version}.`)}>Duyệt</button>
        </div>}
      </div>)}</div>
      {report.warnings.length > 0 && <div className="onoff-message is-warn">{report.warnings.map(text => <p key={text}>{text}</p>)}</div>}
      {(["division", "dept", "site"] as const).map(level => byLevel(level).length > 0 && <details key={level} className="onoff-panel" open>
        <summary>{LEVEL_LABEL[level]} <small>{byLevel(level).length} thay đổi</small></summary>
        <div className="onoff-changes">{byLevel(level).map(change => <div key={change.code + change.field}>
          <span className="mono">{change.code}</span><span><b>{change.name}</b><small>{change.label}{change.note ? ` · ${change.note}` : ""}</small></span>
          <span className="from">{change.from || "—"}</span><span className="to">{change.to}</span>
          <span className="why">{change.code.length <= 3 ? "" : focus.data.items[change.code]?.reason || focus.data.custom.find(row => row.code === change.code)?.reason || ""}</span>
        </div>)}</div>
      </details>)}
      {canReturn && <div className="onoff-return"><label className="onoff-field block"><span>Lý do trả lại</span><textarea id="onoff-return-reason" maxLength={1200} value={reason} onChange={event => setReason(event.target.value)} placeholder="Ví dụ: CT-04 lệch 45 phút chưa có biên bản khảo sát độ sáng." /></label><button type="button" className="secondary danger" disabled={busy || !reason.trim()} onClick={() => void onAct("return", { reason }, "Đã trả lại để sửa.")}>Trả lại để sửa</button></div>}
      {focus.status === "approved" && !focus.timer_confirmed_at && <div className="onoff-timer">
        <h3>Cài timer / BMS và đối chiếu (Memo 5.1.3)</h3>
        <p>Kỹ sư trưởng cài theo bảng đã duyệt, lập biên bản đối chiếu, rồi xác nhận tại đây. Danh mục chỉ áp dụng từ ngày {dateOnly(focus.effective_from)} sau khi xác nhận.</p>
        {state.can.timer ? <><label className="onoff-field block"><span>Số biên bản / nội dung đã cài</span><input id="onoff-timer-note" maxLength={1200} value={timerNote} onChange={event => setTimerNote(event.target.value)} placeholder="Ví dụ: BB-ĐC-01/12/2026, đã cài 64 timer và lịch BMS" /></label><button type="button" className="primary" disabled={busy || !timerNote.trim()} onClick={() => void onAct("timer", { id: focus.id, updatedAt: focus.updated_at, note: timerNote }, "Đã xác nhận cài đặt timer/BMS.")}>Xác nhận đã cài đặt</button></> : <p className="mut">Chờ Kỹ sư trưởng / Trưởng BQL xác nhận.</p>}
      </div>}
      {open && (open.status === "draft" || open.status === "returned") && state.can.propose && <button type="button" className="text-button danger" disabled={busy} onClick={() => void onAct("discard", {}, "Đã bỏ bản soạn.")}>Bỏ bản soạn phiên bản {open.version}</button>}
    </>}
    <details className="onoff-panel">
      <summary>Lịch sử phiên bản <small>{state.history.length} phiên bản</small></summary>
      <div className="onoff-history">{state.history.map(row => <div key={row.id}><span className="mono">V{row.version}</span><span className={`onoff-status st-${row.status}`}>{row.id === state.current?.id ? "Đang áp dụng" : STATUS_LABEL[row.status]}</span><span>{row.effective_from ? `Hiệu lực ${dateOnly(row.effective_from)}` : "—"}</span><span>Sửa {dateTime(row.updated_at)} · {row.updated_name}</span><a href={`/api/onoff?project=${encodeURIComponent(projectId)}&download=timer&id=${row.id}`}>CSV</a></div>)}</div>
    </details>
    {state.events.length > 0 && <details className="onoff-panel"><summary>Nhật ký thao tác <small>phiên bản {focus?.version}</small></summary><ul className="onoff-events">{state.events.map(event => <li key={event.at + event.action}><b>{event.action}</b> · {event.actor_name} · {dateTime(event.at)}{event.note ? <span>{event.note}</span> : null}</li>)}</ul></details>}
  </section>;
}

function Preview({ data }: { data: ListData }) {
  const [round, setRound] = useState("TT2");
  const list = itemsForRound(data, round);
  const periodic = standard.items.filter(item => data.items[item.code].status !== "skip" && ["weekly", "monthly"].includes(effectiveRule(item, data.items[item.code]).type));
  return <section className="onoff-preview">
    <p className="mut">Danh sách hạng mục mỗi lượt sinh ra từ danh mục đang xem. Lượt thật bắt đầu ở giai đoạn 2, khi danh mục đã được duyệt và cài timer.</p>
    <div className="onoff-round-pick">{ONOFF_ROUNDS.map(r => <button key={r.id} type="button" aria-pressed={round === r.id} className={round === r.id ? "on" : ""} onClick={() => setRound(r.id)}><b>{r.id} · {r.name}</b><span>{data.rounds[r.id].start}–{data.rounds[r.id].end} · {itemsForRound(data, r.id).length} mục</span></button>)}</div>
    <ol className="onoff-preview-list">{list.map(item => <li key={item.code}><span className="mono">{item.code}</span>{item.name}<small className={`pri pri-${item.priority}`}>{item.priority}</small></li>)}</ol>
    <h3>Việc định kỳ tuần / tháng</h3>
    <ul className="onoff-preview-list">{periodic.map(item => <li key={item.code}><span className="mono">{item.code}</span>{item.name}<small>{ruleLabel(effectiveRule(item, data.items[item.code]))}</small></li>)}</ul>
  </section>;
}

function StandardRef({ month }: { month: number }) {
  const [query, setQuery] = useState("");
  const rows = standard.items.filter(item => !query || onOffSearch(`${item.code} ${item.name} ${item.location}`).includes(onOffSearch(query)));
  return <section className="onoff-standard">
    <p className="mut">{standard.version} · nguồn {standard.source}. Chỉ Văn phòng Khối được sửa bộ chuẩn, Phó Giám đốc phụ trách QLBĐS duyệt (Memo 5.1.2). Giờ hiển thị theo mùa {month >= 4 && month <= 9 ? "hè (T4–T9)" : "đông (T10–T3)"}.</p>
    <label className="onoff-field grow"><span>Tìm trong bộ chuẩn</span><input id="onoff-std-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Mã, tên, vị trí…" /></label>
    <div className="onoff-std-table"><table><thead><tr><th>Mã</th><th>Hạng mục</th><th>Bật</th><th>Tắt</th><th>Giảm tải</th><th>Kiểm tra</th><th>Ưu tiên</th></tr></thead><tbody>{rows.map(item => <tr key={item.code}><td className="mono">{item.code}{item.locked ? <small className="onoff-lock">An toàn</small> : null}</td><td>{item.name}<small>{item.location}</small></td><td className="pre">{item.on}</td><td className="pre">{item.off}</td><td>{item.saving}</td><td>{ruleLabel(item.rule as Rule)}{(item.rule as Rule).extra ? <small>{(item.rule as Rule).extra}</small> : null}</td><td>{item.priority}</td></tr>)}</tbody></table></div>
    <h3>Chế độ vận hành đặc biệt (PL1, sheet 4)</h3>
    {standard.special.map(mode => <details key={mode.name} className="onoff-panel"><summary>{mode.name}</summary><p><b>Hạng mục:</b> {mode.items}</p><p>{mode.instruction}</p><p><b>Người phê duyệt:</b> {mode.approver}</p>{mode.notice && <p>{mode.notice}</p>}</details>)}
  </section>;
}
