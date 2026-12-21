"use client";

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { TotrinhDocument } from "./TotrinhDocument";
import {
  FAMILIES, FORMS, FULL_TRIGGERS, MAX_CUSTOM, arrange, canHide, customIds, isCustom, isHidden, linkData, resolveLinks, shiftLines, PROFILE_FIELDS, applyBudget, blockKey, applyProfile, blankChoices, budgetCalc, checks, cloneData, fill, fillBlank, fillTokens, fundInfo, pieces, plainLabel, fmt, gaps, grid3Calc, holds, inWords, initialData, list, money, revenueCalc, str, wizard,
  type Block, type BudgetLine, type Field, type FormCode, type FormDef, type Issue, type Profile, type Row, type TotrinhData, type Value, type WizardResult,
} from "@/lib/totrinh-forms";

type Status = "draft" | "done" | "approved" | "rejected";
type Rights = { canEdit: boolean; canApprove: boolean; canDelete: boolean; canWithdraw: boolean };
type Review = { reviewedName: string; reviewedAt: string; reviewNote: string };
type Summary = Rights & Review & { id: string; formCode: FormCode; refNo: string; subject: string; amount: number | null; status: Status; urgent: boolean; createdName: string; updatedName: string; updatedAt: string };
type Open = Rights & Review & { id: string; formCode: FormCode; data: TotrinhData; status: Status; urgent: boolean; updatedAt: string; createdName: string };
const STATUS_LABEL: Record<Status, string> = { draft: "Nháp", done: "Chờ duyệt", approved: "Đã duyệt", rejected: "Bị trả lại" };
const STATUS_CLASS: Record<Status, string> = { draft: "tt-tag", done: "tt-tag wait", approved: "tt-tag ok", rejected: "tt-tag warn" };
const NEW_RIGHTS: Rights & Review = { canEdit: true, canApprove: false, canDelete: false, canWithdraw: false, reviewedName: "", reviewedAt: "", reviewNote: "" };
type Props = { projectId: string; projectName: string; userName: string; canWrite: boolean; today: string; initialId?: string };
type ProfileView = { company: Partial<Profile>; project: Partial<Profile>; refCode: string; canManage: boolean };
type Call = (body?: Record<string, unknown>, query?: string) => Promise<Record<string, unknown> & { [key: string]: any }>;

function when(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).format(d);
}
const printUrl = (projectId: string, id: string) => `/totrinh/print?projectId=${encodeURIComponent(projectId)}&id=${encodeURIComponent(id)}`;

export function TotrinhHost({ projectId, projectName, userName, canWrite, today, initialId = "" }: Props) {
  const [view, setView] = useState<"list" | "wizard" | "edit">("list");
  const [items, setItems] = useState<Summary[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<Open | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [session, setSession] = useState(0); // đổi khi mở tờ trình khác, để form điền làm mới; không đổi khi lưu lần đầu

  const opened = useRef(false);
  // Bản mới nhất của tờ trình đang mở, để lưu tiếp sau khi tải tệp (tránh tạo trùng khi closure còn bản cũ).
  const latest = useRef<Open | null>(null);
  latest.current = open;

  const call = useCallback(async (body?: Record<string, unknown>, query = "") => {
    const res = await fetch(`/api/totrinh?projectId=${encodeURIComponent(projectId)}${query}`, body
      ? { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ projectId, ...body }) }
      : { credentials: "same-origin" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Không xử lý được yêu cầu.");
    return json;
  }, [projectId]);

  const load = useCallback(async () => {
    setLoading(true);
    try { const json = await call(); setItems(json.items || []); if (json.profile) setProfile(json.profile); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [call]);

  const openItem = useCallback(async (id: string) => {
    setBusy(true);
    try {
      const { item } = await call(undefined, `&id=${encodeURIComponent(id)}`);
      setOpen(openOf(item, canWrite));
      setDirty(false); setSession(k => k + 1); setView("edit"); setError(""); setNotice("");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }, [call, canWrite]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (initialId && !opened.current) { opened.current = true; openItem(initialId); } }, [initialId, openItem]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const merged = useMemo(() => ({ ...(profile?.company || {}), ...(profile?.project || {}) }), [profile]);
  function start(code: FormCode, urgent: boolean) {
    const data = applyProfile(initialData(FORMS[code], { project: projectName, userName, today }), merged, profile?.refCode || "");
    if (urgent) { data.v["h.priority"] = "urgent"; data.v["h.priorityWhy"] = "Kênh K – sự cố khẩn cấp: đã xin chấp thuận Phó Giám đốc ngày [dd/mm/yyyy] qua [điện thoại / email / Zalo]; hợp thức hóa trong 03 ngày làm việc."; }
    setOpen({ ...NEW_RIGHTS, id: "", formCode: code, data, status: "draft", urgent, updatedAt: "", createdName: userName });
    setDirty(true); setSession(k => k + 1); setView("edit"); setNotice(""); setError("");
  }

  async function copyOf(item: Summary) {
    setBusy(true);
    try {
      const { item: full } = await call(undefined, `&id=${encodeURIComponent(item.id)}`);
      const form = FORMS[full.formCode as FormCode];
      const data = applyProfile(cloneData(form, full.data, { project: projectName, userName, today }), merged, profile?.refCode || "");
      setOpen({ ...NEW_RIGHTS, id: "", formCode: full.formCode, data, status: "draft", urgent: Boolean(full.urgent), updatedAt: "", createdName: userName });
      setDirty(true); setSession(k => k + 1); setView("edit"); setError("");
      setNotice(`Đã chép từ ${item.refNo || "tờ trình cũ"}: sửa giá, ngày và nội dung thay đổi rồi Lưu nháp. Số tờ trình mới được cấp khi lưu.`);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function save(status?: "draft" | "done", override?: Open): Promise<Open | null> {
    const current = override || open;
    if (!current) return null;
    setBusy(true); setError("");
    try {
      const { item } = current.id
        ? await call({ action: "update", id: current.id, data: current.data, status: status || current.status, updatedAt: current.updatedAt })
        : await call({ action: "create", formCode: current.formCode, data: current.data, urgent: current.urgent });
      // Số tờ trình được cấp ở máy chủ khi lưu lần đầu.
      const data = item.refNo && item.refNo !== str(current.data, "ref") ? { ...current.data, v: { ...current.data.v, ref: item.refNo } } : current.data;
      const next: Open = { ...current, data, id: item.id, status: item.status, updatedAt: item.updatedAt,
        canEdit: item.status === "draft" || item.status === "rejected", canWithdraw: item.status === "done", canDelete: item.status === "draft" || item.status === "rejected" || current.canDelete };
      latest.current = next;
      setOpen(next); setDirty(false);
      setNotice(status === "done" ? "Đã trình duyệt. Người duyệt tài chính (mã F4) sẽ duyệt hoặc trả lại." : "Đã lưu.");
      load();
      return next;
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); return null; }
    finally { setBusy(false); }
  }

  async function remove(item: { id: string; subject?: string; refNo?: string }) {
    if (!window.confirm(`Xóa tờ trình "${item.subject || item.refNo || "chưa đặt tên"}"? Tờ trình và hồ sơ đính kèm bị xóa hẳn, không khôi phục được.`)) return;
    setBusy(true);
    try {
      await call({ action: "delete", id: item.id });
      if (open?.id === item.id) { setOpen(null); setDirty(false); setView("list"); }
      setNotice("Đã xóa tờ trình."); await load();
    }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  // Duyệt / trả lại (người duyệt tài chính) và rút về nháp (người lập): tải lại tờ trình từ máy chủ sau khi đổi.
  async function act(body: Record<string, unknown>, done: string) {
    if (!open?.id) return;
    setBusy(true); setError("");
    try {
      await call({ ...body, id: open.id });
      const { item } = await call(undefined, `&id=${encodeURIComponent(open.id)}`);
      setOpen(openOf(item, canWrite)); setDirty(false); setSession(k => k + 1); setNotice(done); load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  function close() {
    if (dirty && !window.confirm("Tờ trình có thay đổi chưa lưu. Bỏ thay đổi và đóng?")) return;
    setOpen(null); setDirty(false); setView("list"); setNotice("");
  }

  return <div className="tt-app">
    {error ? <p className="tt-alert" role="alert">{error}</p> : null}
    {notice ? <p className="tt-notice" role="status">{notice}</p> : null}
    {view === "list" ? <>
      <ListView items={items} loading={loading} busy={busy} canWrite={canWrite} projectId={projectId} projectName={projectName} onNew={() => { setError(""); setNotice(""); setView("wizard"); }} onOpen={openItem} onDelete={remove} onCopy={copyOf} />
      {profile ? <ProfilePanel profile={profile} call={call} onSaved={next => { setProfile(next); setNotice("Đã lưu thông tin tự điền. Áp dụng cho tờ trình lập từ bây giờ."); }} /> : null}
    </> : null}
    {view === "wizard" ? <WizardView onPick={start} onCancel={() => setView("list")} /> : null}
    {view === "edit" && open ? <EditView key={session} open={open} projectId={projectId} projectName={projectName} busy={busy} dirty={dirty} call={call}
      onReview={(decision, note) => act({ action: "review", decision, note }, decision === "approved" ? "Đã duyệt tờ trình." : "Đã trả lại tờ trình cho người lập.")}
      onWithdraw={() => act({ action: "withdraw" }, "Đã rút về nháp: sửa xong bấm Trình duyệt lại.")}
      onDelete={() => remove({ id: open.id, subject: str(open.data, "h.subject"), refNo: str(open.data, "ref") })}
      onChange={data => { setOpen({ ...open, data }); setDirty(true); }} onSave={save} onClose={close}
      onFiles={async data => { const base = latest.current || open; const next = { ...base, data }; setOpen(next); return save(undefined, next); }} /> : null}
  </div>;
}

// ---------- danh sách ----------
function ListView({ items, loading, busy, canWrite, projectId, projectName, onNew, onOpen, onDelete, onCopy }: { items: Summary[]; loading: boolean; busy: boolean; canWrite: boolean; projectId: string; projectName: string; onNew: () => void; onOpen: (id: string) => void; onDelete: (item: Summary) => void; onCopy: (item: Summary) => void }) {
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<Status | "">("");
  const counts = items.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {} as Record<string, number>);
  const toReview = items.filter(item => item.canApprove).length;
  const shown = items.filter(item => (!only || item.status === only) && (!q || `${item.refNo} ${item.subject} ${item.createdName}`.toLowerCase().includes(q.toLowerCase())));
  return <section>
    <div className="tt-heading">
      <div><span className="tt-eyebrow">Tờ trình · {projectName}</span><h1>Lập tờ trình</h1><p>Chọn mẫu theo Mẫu 00, điền theo từng mục, xem trước và in hoặc lưu PDF.</p></div>
      {canWrite ? <button type="button" className="tt-primary" onClick={onNew}>+ Lập tờ trình mới</button> : null}
    </div>
    {toReview ? <p className="tt-notice">Có {toReview} tờ trình chờ bạn duyệt. Mở từng tờ trình để đọc rồi bấm Duyệt hoặc Trả lại.</p> : null}
    <div className="tt-toolbar"><input type="search" placeholder="Tìm theo số, về việc, người lập" value={q} onChange={e => setQ(e.target.value)} aria-label="Tìm tờ trình" />
      <div className="tt-filter" role="group" aria-label="Lọc theo trạng thái">{(["", "draft", "done", "rejected", "approved"] as const).map(status => <button type="button" key={status || "all"} className={only === status ? "on" : ""} onClick={() => setOnly(status)}>{status ? STATUS_LABEL[status] : "Tất cả"} <b>{status ? counts[status] || 0 : items.length}</b></button>)}</div></div>
    {loading ? <p className="tt-muted">Đang tải…</p> : !shown.length ? <div className="tt-empty"><strong>{items.length ? "Không có tờ trình khớp bộ lọc." : "Chưa có tờ trình nào ở dự án này."}</strong>{canWrite && !items.length ? <p>Bấm “Lập tờ trình mới” để bắt đầu: Hub hỏi vài câu để chọn đúng mẫu.</p> : null}</div> :
      <div className="tt-table-wrap"><table className="tt-list"><thead><tr><th>Số / Về việc</th><th>Mẫu</th><th className="r">Giá trị (VNĐ)</th><th>Người lập</th><th>Cập nhật</th><th>Trạng thái</th><th /></tr></thead>
        <tbody>{shown.map(item => <tr key={item.id}>
          <td><button type="button" className="tt-link" onClick={() => onOpen(item.id)} disabled={busy}><strong>{item.refNo || "(chưa có số)"}</strong><span>{item.subject || "(chưa ghi về việc)"}</span></button></td>
          <td>{FORMS[item.formCode]?.name.split(" · ")[0] || item.formCode}{item.urgent ? <span className="tt-tag warn">Kênh K</span> : null}</td>
          <td className="r">{item.amount == null ? "—" : fmt(item.amount)}</td>
          <td>{item.createdName}</td><td>{when(item.updatedAt)}<small>{item.updatedName}</small></td>
          <td><span className={STATUS_CLASS[item.status]}>{STATUS_LABEL[item.status]}</span>{item.reviewedName && (item.status === "approved" || item.status === "rejected") ? <small>{item.reviewedName} · {when(item.reviewedAt)}</small> : null}</td>
          <td className="tt-row-actions">{item.status === "approved" ? <a href={printUrl(projectId, item.id)} target="_blank" rel="noopener">In / PDF</a> : null}{canWrite ? <button type="button" className="tt-copy" onClick={() => onCopy(item)} disabled={busy} title="Tạo tờ trình mới từ bản này (gia hạn, lặp lại)">Chép</button> : null}{item.canApprove ? <button type="button" className="tt-approve" onClick={() => onOpen(item.id)} disabled={busy}>Duyệt</button> : null}{item.canDelete ? <button type="button" onClick={() => onDelete(item)} disabled={busy}>Xóa</button> : null}</td>
        </tr>)}</tbody></table></div>}
  </section>;
}

// ---------- chọn mẫu ----------
function WizardView({ onPick, onCancel }: { onPick: (code: FormCode, urgent: boolean) => void; onCancel: () => void }) {
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const [order, setOrder] = useState<string[]>([]);
  const result: WizardResult = wizard(answers);
  function answer(id: string, yes: boolean) { setAnswers({ ...answers, [id]: yes }); setOrder([...order, id]); }
  function back() { const last = order[order.length - 1]; if (!last) return; const next = { ...answers }; delete next[last]; setAnswers(next); setOrder(order.slice(0, -1)); }
  const asked = order.map(id => ({ id, yes: answers[id] }));
  const suggested = result.kind === "form" ? result.code : "";
  return <section className="tt-wizard">
    <div className="tt-heading"><div><span className="tt-eyebrow">Bước 1 / 2</span><h1>Chọn mẫu tờ trình</h1><p>Chọn nhóm theo nguồn tiền, rồi chọn bản rút gọn hoặc đầy đủ. Chưa chắc thì trả lời vài câu ở cuối trang.</p></div><button type="button" className="tt-secondary" onClick={onCancel}>Hủy</button></div>
    <div className="tt-families">{FAMILIES.map(info => {
      const variant = (code: FormCode, label: string, note: string) => <button type="button" className={`tt-variant${suggested === code ? " is-suggested" : ""}`} onClick={() => onPick(code, result.kind === "form" && result.urgent)}>
        <b>{label}</b><span>{note}</span>{suggested === code ? <em>Gợi ý</em> : null}
      </button>;
      return <article key={info.family} className="tt-family">
        <span className="tt-fam-code">{info.family}</span>
        <div className="tt-fam-info"><h2>{info.title}</h2><p>{info.use}</p><small>{info.to}</small></div>
        <div className="tt-variants">
          {variant(`${info.family}-R` as FormCode, "Rút gọn", "Kênh B · tối đa 3 trang")}
          {variant(`${info.family}-D` as FormCode, "Đầy đủ", "Kênh C · kèm Phụ lục 01")}
        </div>
      </article>;
    })}</div>
    <details className="tt-card tt-compare"><summary>Bản rút gọn và bản đầy đủ khác nhau thế nào?</summary>
      <div className="tt-table-wrap"><table className="tt-compare-table"><thead><tr><th>Nhóm</th><th>Rút gọn (7 mục)</th><th>Đầy đủ thêm</th></tr></thead>
        <tbody>{FAMILIES.map(info => <tr key={info.family}><th scope="row">{info.family} · {info.title}</th><td><ul>{info.short.map(item => <li key={item}>{item}</li>)}</ul></td><td><ul>{info.full.map(item => <li key={item}>{item}</li>)}</ul></td></tr>)}</tbody></table></div>
    </details>
    <details className="tt-card tt-when-full"><summary>Khi nào bắt buộc dùng bản đầy đủ?</summary><ul className="tt-triggers">{FULL_TRIGGERS.map(item => <li key={item}>{item}</li>)}</ul><p className="tt-muted">Các trường hợp còn lại dùng bản rút gọn.</p></details>
    <div className="tt-card tt-wizard-ask">
      <h3>Chưa biết dùng mẫu nào? Trả lời theo Mẫu 00</h3>
      <p className="tt-muted">Trả lời lần lượt, dừng ở câu “Có” đầu tiên. Hub sẽ đánh dấu mẫu phù hợp ở trên.</p>
      {asked.map(({ id, yes }) => { const step = wizardStep(id); return <p key={id} className="tt-answered"><span>{step}</span><b>{yes ? "Có" : "Không"}</b></p>; })}
      {result.kind === "ask" ? <div className="tt-question">
        <h2>{result.step.q}</h2>
        {result.step.detail ? <p className="tt-muted">{result.step.detail}</p> : null}
        {result.step.id === "q7" ? <ul className="tt-triggers">{FULL_TRIGGERS.map(item => <li key={item}>{item}</li>)}</ul> : null}
        <div className="tt-actions"><button type="button" className="tt-primary" onClick={() => answer(result.step.id, true)}>Có</button><button type="button" className="tt-secondary" onClick={() => answer(result.step.id, false)}>Không</button>{order.length ? <button type="button" className="tt-plain" onClick={back}>← Câu trước</button> : null}</div>
      </div> : <div className="tt-question">
        {result.urgent ? <p className="tt-alert">Kênh K: xin chấp thuận Phó Giám đốc trước (điện thoại / email / Zalo), báo cáo sự việc trong 24 giờ, hợp thức hóa bằng mẫu dưới đây trong 03 ngày làm việc.</p> : null}
        {result.kind === "form" ? <><h2>Dùng {FORMS[result.code].name}</h2><p className="tt-muted">{FORMS[result.code].full ? "Kênh C – tờ trình đầy đủ." : "Kênh B – tờ trình rút gọn, tối đa 03 trang."}</p>
          <div className="tt-actions"><button type="button" className="tt-primary" onClick={() => onPick(result.code, result.urgent)}>Dùng mẫu này</button><button type="button" className="tt-plain" onClick={back}>← Câu trước</button></div></>
          : <><h2>{result.kind === "none" ? "Không cần lập tờ trình" : result.kind === "ttns" ? "Lập Đề xuất tăng ngân sách (TT.NS)" : "Dùng Mẫu A – Email trình duyệt"}</h2><p>{result.text}</p><div className="tt-actions"><button type="button" className="tt-plain" onClick={back}>← Câu trước</button></div></>}
      </div>}
    </div>
    <p className="tt-muted">Mẫu A (email) và TT.NS (tăng ngân sách) chưa có trên Hub.</p>
  </section>;
}
function wizardStep(id: string) { return ({ q1: "Khẩn cấp?", q2: "Đã có HĐ / kế hoạch còn hạn mức?", q3: "Chi phí định kỳ, EB không đủ?", q4: "Thu từ khai thác sở hữu chung?", q5: "Quỹ bảo trì / hoàn trả / kết dư?", q6: "≤ 10 triệu, EB đủ?", q7: "Bắt buộc tờ trình đầy đủ?" } as Record<string, string>)[id] || id; }

// ---------- điền tờ trình ----------
type Edit = {
  data: TotrinhData; shown: TotrinhData; set: (key: string, value: Value) => void; setTable: (key: string, rows: string[][]) => void; replace: (data: TotrinhData) => void;
  project: string; readOnly: boolean; form: FormDef; call: Call; projectId: string; files: { id: string; save: (data: TotrinhData) => Promise<Open | null> };
};

function EditView({ open, projectId, projectName, busy, dirty, call, onChange, onSave, onClose, onFiles, onReview, onWithdraw, onDelete }: { open: Open; projectId: string; projectName: string; busy: boolean; dirty: boolean; call: Call; onChange: (data: TotrinhData) => void; onSave: (status?: "draft" | "done") => Promise<Open | null>; onClose: () => void; onFiles: (data: TotrinhData) => Promise<Open | null>; onReview: (decision: "approved" | "rejected", note: string) => void; onWithdraw: () => void; onDelete: () => void }) {
  const base = FORMS[open.formCode];
  const data = open.data;
  // Mẫu theo các mục đang dùng: mục tự thêm, số mục đánh lại khi bỏ bớt mục.
  const arranged = useMemo(() => arrange(base, data), [base, data]);
  const form = arranged.form;
  const readOnly = !open.canEdit;
  const [showGaps, setShowGaps] = useState(false);
  const [preview, setPreview] = useState(true);
  const editorRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const missing = useMemo(() => gaps(base, data), [base, data]);
  // Đánh dấu chỗ đang điền trên bản xem trước (khung nét đứt + mũi tên), làm lại mỗi khi nội dung đổi.
  useEffect(() => {
    const box = previewRef.current;
    if (!box) return;
    box.querySelectorAll(".tt-mark").forEach(el => el.classList.remove("tt-mark"));
    const found = spot ? findSpot(box, spot) : null;
    // Lớp bọc "display: contents" không có khung: đánh dấu các phần tử con của nó.
    const marks = found && getComputedStyle(found).display === "contents" ? Array.from(found.children) as HTMLElement[] : found ? [found] : [];
    const target = marks[0] || null;
    const arrow = arrowRef.current;
    const tip = box.querySelector(".tt-preview-tip");
    if (tip) tip.textContent = spot && !target ? "Ô này không in ra ở mẫu và lựa chọn hiện tại (ví dụ người ký không có trong mẫu này)." : "Bấm vào ô nhập bên trái để thấy vị trí trên tờ trình; bấm vào tờ trình để nhảy về ô nhập.";
    if (!target) { if (arrow) arrow.hidden = true; return; }
    marks.forEach(el => el.classList.add("tt-mark"));
    const t = target.getBoundingClientRect(), frame = box.getBoundingClientRect();
    const top = t.top - frame.top + box.scrollTop;
    if (arrow) { arrow.hidden = false; arrow.style.top = `${top + Math.min(t.height, 40) / 2 - 12}px`; arrow.style.left = `${Math.max(2, t.left - frame.left + box.scrollLeft - 30)}px`; }
    if (spot?.scroll) {
      const visible = t.top >= frame.top + 40 && t.bottom <= frame.bottom - 20;
      if (!visible) box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "smooth" });
    }
  }, [spot, data, preview]);
  function onFocusIn(event: React.FocusEvent<HTMLDivElement>) {
    const next = spotOf(event.target as HTMLElement);
    if (next) setSpot({ ...next, scroll: true });
  }
  // Bấm vào bản xem trước: nhảy về đúng ô nhập tương ứng.
  function onPreviewClick(event: React.MouseEvent<HTMLDivElement>) {
    const from = spotOf(event.target as HTMLElement);
    const editor = editorRef.current;
    if (!from || !editor) return;
    const target = findSpot(editor, from);
    if (!target) return;
    (getComputedStyle(target).display === "contents" ? (target.firstElementChild as HTMLElement | null) || target : target).scrollIntoView({ block: "center", behavior: "smooth" });
    const input = target.matches("input, textarea, select") ? target as HTMLElement : target.querySelector<HTMLElement>("input:not([type=radio]):not([type=checkbox]), textarea, select, input");
    input?.focus({ preventScroll: true });
    target.classList.add("tt-flash");
    window.setTimeout(() => target.classList.remove("tt-flash"), 1400);
    setSpot({ ...from, scroll: false });
  }
  const issues = useMemo(() => checks(base, data, { files: (data.t.att || []).length }), [base, data]);
  const errors = issues.filter(issue => issue.level === "error"), warns = issues.filter(issue => issue.level === "warn");
  const edit: Edit = {
    data, shown: resolveLinks(form, data), project: projectName, readOnly, form, call, projectId, files: { id: open.id, save: onFiles },
    set: (key, value) => onChange(linkData(form, { ...data, v: { ...data.v, [key]: value } })),
    setTable: (key, rows) => onChange(linkData(form, { ...data, t: { ...data.t, [key]: rows } })),
    replace: next => onChange(linkData(form, next)),
  };
  function toggleSection(id: string, on: boolean) { onChange({ ...data, off: on ? data.off.filter(item => item !== id) : [...data.off, id] }); }
  async function finish() {
    if (errors.length) { setShowGaps(true); window.alert(`Chưa trình duyệt được: còn ${errors.length} lỗi cần sửa.\n\n${errors.map(issue => "• " + issue.text).join("\n")}`); return; }
    if (warns.length && !window.confirm(`Còn ${warns.length} điểm cần xem lại:\n\n${warns.map(issue => "• " + issue.text).join("\n")}\n\nVẫn trình duyệt?`)) return;
    if (!window.confirm("Trình tờ trình này cho người duyệt? Sau khi trình, muốn sửa phải rút về nháp.")) return;
    await onSave("done");
  }
  const approved = open.status === "approved" && Boolean(open.id);
  const rootRef = useStickyOffsets();
  return <section ref={rootRef} className={approved ? "tt-edit" : "tt-edit is-locked"}>
    <div className="tt-edit-bar">
      <div><span className="tt-eyebrow">{form.name}{open.urgent ? " · Kênh K" : ""}</span><strong>{str(data, "h.subject").split("\n")[0].slice(0, 120) || "Tờ trình mới"}</strong></div>
      <div className="tt-actions">
        <button type="button" className={errors.length ? "tt-gap-btn warn" : warns.length ? "tt-gap-btn note" : "tt-gap-btn"} onClick={() => setShowGaps(!showGaps)} aria-expanded={showGaps}>{issues.length ? `Kiểm tra: ${errors.length} lỗi · ${warns.length} lưu ý` : "Kiểm tra: đạt"}</button>
        <label className="tt-switch"><input type="checkbox" checked={preview} onChange={e => setPreview(e.target.checked)} /> Xem trước</label>
        {!readOnly ? <button type="button" className="tt-secondary" disabled={busy || (!dirty && Boolean(open.id))} onClick={() => onSave()}>{busy ? "Đang lưu…" : dirty || !open.id ? "Lưu nháp" : "Đã lưu"}</button> : null}
        {!readOnly && open.id ? <button type="button" className="tt-secondary" disabled={busy} onClick={finish}>{open.status === "rejected" ? "Trình duyệt lại" : "Trình duyệt"}</button> : null}
        {open.canWithdraw ? <button type="button" className="tt-secondary" disabled={busy} onClick={() => { if (window.confirm("Rút tờ trình về nháp để sửa? Người duyệt sẽ không thấy nó trong danh sách chờ duyệt nữa.")) onWithdraw(); }}>Rút về nháp</button> : null}
        {open.id && open.canDelete ? <button type="button" className="tt-danger" disabled={busy} onClick={onDelete}>Xóa</button> : null}
        {approved ? <a className="tt-primary" href={printUrl(projectId, open.id)} target="_blank" rel="noopener">In / lưu PDF</a> : <span className="tt-print-wait" title="Tờ trình chỉ in được sau khi được duyệt">In sau khi duyệt</span>}
        <button type="button" className="tt-plain" onClick={onClose}>Đóng</button>
      </div>
    </div>
    {open.id ? <StatusBar open={open} busy={busy} onReview={onReview} /> : null}
    {readOnly && open.status !== "done" && open.status !== "approved" ? <p className="tt-notice">Bạn chỉ xem được tờ trình này. Chỉ người lập hoặc quản lý dự án được sửa.</p> : null}
    {showGaps ? <IssuePanel issues={issues} gaps={missing} /> : null}
    <div className={preview ? "tt-split" : "tt-split single"}>
      <div className="tt-editor" ref={editorRef} onFocusCapture={onFocusIn}>
        <nav className="tt-nav" aria-label="Các mục của tờ trình">{navItems(form, data, missing).map(item => <button type="button" key={item.id} className={item.off ? "off" : item.gaps ? "todo" : "done"} title={item.title}
          onClick={() => document.getElementById(`tt-sec-${item.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" })}>{item.label}{item.off ? null : item.gaps ? <b>{item.gaps}</b> : <i>✓</i>}</button>)}</nav>
        <fieldset disabled={readOnly}>
          <div className="tt-card tt-sec" id="tt-sec-head"><h3 className="tt-sec-head"><span className="tt-sec-no">✎</span><span>Thông tin chung</span></h3>
            <label className="tt-field" data-k="ref"><span>Số / Ref No.</span><input value={str(data, "ref")} onChange={e => edit.set("ref", e.target.value)} /><small>{str(data, "ref").includes("[số TT]") ? "Số thứ tự được cấp tự động khi Lưu nháp lần đầu." : "Ví dụ: PRJ101-BMB-TT.QVH 05-12.2026."}</small></label>
            {form.header.map((row, i) => <RowEditor key={i} row={row} edit={edit} />)}
          </div>
          {form.sections.map(section => {
            const off = isHidden(section, data);
            const custom = isCustom(section);
            const ids = customIds(data);
            return <Fragment key={section.id}>
            {section.id === "ask" && !readOnly && ids.length < MAX_CUSTOM ? <button type="button" className="tt-add tt-add-sec" onClick={() => { const id = Array.from({ length: MAX_CUSTOM }, (_, i) => `x${i + 1}`).find(item => !ids.includes(item)) || "x1"; edit.set("x.list", [...ids, id]); }}>+ Thêm mục (in trước Kiến nghị)</button> : null}
            <div className={off ? "tt-card tt-sec off" : custom ? "tt-card tt-sec custom" : "tt-card tt-sec"} id={`tt-sec-${section.id}`}>
              <h3 className="tt-sec-head"><span className="tt-sec-no">{off ? "–" : section.no || "•"}</span><span>{section.vi}<em>{section.en}</em></span>{canHide(section) && !readOnly ? <label className="tt-sec-use" title="Bỏ tích nếu không cần mục này; số các mục sau tự đánh lại."><input type="checkbox" role="switch" checked={!off} onChange={e => toggleSection(section.id, e.target.checked)} /><span>{off ? "Đã bỏ" : "Dùng"}</span></label> : null}{custom && !readOnly ? <button type="button" className="tt-sec-del" onClick={() => { if (window.confirm("Xóa mục này khỏi tờ trình?")) { const rest = ids.filter(item => item !== section.id); const v: Record<string, Value> = { ...data.v, "x.list": rest }; delete v[`${section.id}.title`]; delete v[`${section.id}.body`]; edit.replace({ ...data, v }); } }}>Xóa mục</button> : null}</h3>
              {off ? <p className="tt-sec-note">Mục này không in. Số các mục sau đã tự lùi lên.</p> : section.opt ? <p className="tt-sec-note">{section.opt}</p> : null}
              {custom ? <label className="tt-field" data-k={`${section.id}.title`}><span>Tên mục</span><input value={str(data, `${section.id}.title`)} placeholder="VD: Ý KIẾN CỦA BAN QUẢN TRỊ" maxLength={120} onChange={e => edit.set(`${section.id}.title`, e.target.value)} /></label> : null}
              {off ? null : section.blocks.map((block, i) => <div key={i} data-k={blockKey(block)}><BlockEditor block={block} edit={edit} shift={arranged.numbers[section.id]} /></div>)}
              {!off && section.id === "files" ? <Attachments edit={edit} /> : null}
            </div>
            </Fragment>;
          })}
        </fieldset>
      </div>
      {preview ? <div className="tt-preview" ref={previewRef} aria-label="Xem trước bản in" onClick={onPreviewClick}>
        <p className="tt-preview-tip">Bấm vào ô nhập bên trái để thấy vị trí trên tờ trình; bấm vào tờ trình để nhảy về ô nhập.</p>
        <div className="tt-arrow" ref={arrowRef} hidden aria-hidden="true">➜</div>
        <div className={approved ? "tt-preview-page" : "tt-preview-page is-draft"}><TotrinhDocument form={base} data={data} project={projectName} /></div>
      </div> : null}
    </div>
  </section>;
}

function RowEditor({ row, edit }: { row: Row; edit: Edit }) {
  return <div className="tt-row"><div className="tt-row-label">{row.vi}{row.en ? <em>{row.en}</em> : null}</div><div className="tt-row-items">{row.items.map((item, i) => <div key={i} data-k={"key" in item ? item.key : undefined}><FieldEditor field={item} edit={edit} /></div>)}</div></div>;
}

function MoneyInput({ value, onChange, label, words, k }: { value: string; onChange: (v: string) => void; label?: string; words?: boolean; k?: string }) {
  const n = money(value);
  return <label className="tt-field" data-k={k}><span>{label || "Số tiền"}</span><input inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} placeholder="VD: 125.000.000" />
    {value ? <small className={n == null ? "bad" : undefined}>{n == null ? "Chưa đọc được số" : `${fmt(n)} VNĐ${words ? ` · ${inWords(n)}` : ""}`}</small> : null}</label>;
}

function FieldEditor({ field, edit }: { field: Field; edit: Edit }) {
  const { data, set, project } = edit;
  if (field.kind === "static") return <p className="tt-static">{plainLabel(fillTokens(field.vi, data, project))}</p>;
  const value = str(data, field.key);
  if (field.kind === "radio") return <div className="tt-field">{field.label ? <span>{plainLabel(field.label)}</span> : null}<div className="tt-choices">{field.opts.map(o => <label key={o.v}><input type="radio" name={field.key} checked={value === o.v} onChange={() => set(field.key, o.v)} /> {fill(o.vi, { project })}</label>)}</div>{field.hint ? <small>{field.hint}</small> : null}</div>;
  if (field.kind === "checks") {
    const values = list(data, field.key);
    return <div className="tt-field">{field.label ? <span>{plainLabel(field.label)}</span> : null}<div className="tt-choices col">{field.opts.map(o => <label key={o.v}><input type="checkbox" checked={values.includes(o.v)} onChange={e => set(field.key, e.target.checked ? [...values, o.v] : values.filter(v => v !== o.v))} /> {fill(o.vi, { project })}</label>)}
      {list(data, `${field.key}.extra`).map((item, i) => <span key={i} className="tt-extra"><input type="checkbox" checked readOnly tabIndex={-1} /> <span>{item}</span>{edit.readOnly ? null : <button type="button" className="tt-x" aria-label={`Bỏ ${item}`} onClick={() => set(`${field.key}.extra`, list(data, `${field.key}.extra`).filter((_, j) => j !== i))}>×</button>}</span>)}
      {field.other ? <label className="tt-other">{plainLabel(field.other)}: <input value={str(data, `${field.key}.other`)} onChange={e => set(`${field.key}.other`, e.target.value)} /></label> : null}
      {edit.readOnly ? null : <AddChoice onAdd={item => set(`${field.key}.extra`, [...list(data, `${field.key}.extra`), item])} />}</div>{field.hint ? <small>{field.hint}</small> : null}</div>;
  }
  if (field.kind === "money") return <MoneyInput label={field.label && plainLabel(field.label)} value={value} onChange={v => set(field.key, v)} words={field.key === "h.amount"} />;
  if (field.kind === "date") return <label className="tt-field"><span>{field.label ? plainLabel(field.label) : "Ngày"}</span><input type="date" value={value} onChange={e => set(field.key, e.target.value)} /></label>;
  const title = field.label ? <span>{plainLabel(field.label)}</span> : null;
  // Ô chỉ chứa chữ mẫu "[…]": để trống, chữ mẫu thành gợi ý mờ. Có chữ mẫu giữa câu: điền vào chỗ trống.
  const only = /^\[[^\]\n]*\]$/.test(value.trim());
  const hintText = only ? value.trim().slice(1, -1) : field.hint;
  if (!only && value.includes("[")) return <div className="tt-field">{title}<BlankText value={value} onChange={v => set(field.key, v)} readOnly={edit.readOnly} /></div>;
  if (field.kind === "long") return <label className="tt-field">{title}<AutoText value={only ? "" : value} onChange={v => set(field.key, v)} placeholder={hintText} /></label>;
  return <label className="tt-field">{title}<input value={only ? "" : value} onChange={e => set(field.key, e.target.value)} placeholder={hintText} title={hintText} /></label>;
}

/** Thêm một lựa chọn riêng vào danh sách tích chọn (in ra như ô đã tích). */
function AddChoice({ onAdd }: { onAdd: (item: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const add = () => { const clean = text.replace(/\s+/g, " ").trim().slice(0, 200); if (clean) onAdd(clean); setText(""); setOpen(false); };
  if (!open) return <button type="button" className="tt-add" onClick={() => setOpen(true)}>+ Thêm lựa chọn</button>;
  return <span className="tt-add-row"><input autoFocus value={text} placeholder="Nội dung lựa chọn" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } if (e.key === "Escape") setOpen(false); }} /><button type="button" className="tt-secondary" onClick={add}>Thêm</button><button type="button" className="tt-plain" onClick={() => setOpen(false)}>Hủy</button></span>;
}

function AutoText({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const rows = Math.min(18, Math.max(2, value.split("\n").reduce((total, line) => total + Math.ceil((line.length + 1) / 90), 0)));
  return <textarea rows={rows} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />;
}

function Hint({ text }: { text?: string }) { return text ? <p className="tt-hint">{text}</p> : null; }

function TableEditor({ rows, cols, labels, add, onChange, readOnly }: { rows: string[][]; cols: { vi: string; kind?: "text" | "money" }[]; labels?: string[]; add?: boolean; onChange: (rows: string[][]) => void; readOnly: boolean }) {
  const width = labels ? cols.length - 1 : cols.length;
  const body = labels ? labels.map((_, i) => rows[i] || new Array(width).fill("")) : rows;
  const setCell = (r: number, c: number, value: string) => onChange(body.map((row, i) => i === r ? Object.assign([...row], { [c]: value }) : row));
  return <div className="tt-table-wrap"><table className="tt-edit-table"><thead><tr>{cols.map((col, i) => <th key={i}>{col.vi}</th>)}{add ? <th /> : null}</tr></thead>
    <tbody>{body.map((row, r) => <tr key={r} data-row={r}>{labels ? <th>{labels[r]}</th> : null}{Array.from({ length: width }, (_, c) => {
      const kind = cols[labels ? c + 1 : c]?.kind;
      return <td key={c}><textarea rows={Math.min(5, Math.max(1, Math.ceil((row[c] || "").length / 28)))} className={kind === "money" ? "r" : undefined} value={row[c] || ""} onChange={e => setCell(r, c, e.target.value)} /></td>;
    })}{add ? <td><button type="button" className="tt-x" aria-label="Xóa dòng" onClick={() => onChange(body.filter((_, i) => i !== r))}>×</button></td> : null}</tr>)}</tbody></table>
    {add && !readOnly ? <button type="button" className="tt-plain" onClick={() => onChange([...body, new Array(width).fill("")])}>+ Thêm dòng</button> : null}</div>;
}

/** Cột có tiêu đề gộp (ví dụ Nhà thầu 1 → Đơn giá) hiện tên gộp ở form điền. */
function editorCols(block: Extract<Block, { t: "table" }>) {
  if (!block.groups) return block.cols;
  const lead = block.cols.length - block.groups.reduce((total, g) => total + g.span, 0);
  const names = block.groups.flatMap(g => new Array(g.span).fill(g.vi));
  return block.cols.map((col, i) => i < lead ? col : { ...col, vi: `${names[i - lead]} · ${col.vi}` });
}

function BlockEditor({ block, edit, shift }: { block: Block; edit: Edit; shift?: { from: number; to: number } }) {
  const { data, set, setTable, readOnly } = edit;
  if (!holds(data, block.when)) return null;
  const hint = <Hint text={block.hint} />;
  switch (block.t) {
    case "heading": return <h4>{block.vi}</h4>;
    case "text": return <p className="tt-static">{block.vi}</p>;
    case "para": return <div className="tt-field">{block.vi ? <span>{block.vi}</span> : null}<BlankText value={shift ? shiftLines(str(edit.shown, block.key), shift.from, shift.to) : str(edit.shown, block.key)} onChange={v => set(block.key, shift ? shiftLines(v, shift.to, shift.from) : v)} readOnly={readOnly} />{hint}</div>;
    case "rows": return <>{block.rows.map((row, i) => <RowEditor key={i} row={row} edit={edit} />)}{hint}</>;
    case "field": return <div>{block.vi ? <h4>{block.vi}</h4> : null}<FieldEditor field={block.field} edit={edit} />{hint}</div>;
    case "table": return <div>{block.vi ? <h4>{block.vi}</h4> : null}<TableEditor rows={data.t[block.key] || []} cols={editorCols(block)} labels={block.labels} add={block.add} readOnly={readOnly} onChange={rows => setTable(block.key, rows)} />{block.note ? <p className="tt-hint">{block.note}</p> : null}{hint}</div>;
    case "quotes": return <div><TableEditor rows={data.t.q || []} cols={[{ vi: "Đơn vị cung cấp" }, { vi: "Giá trị (chưa VAT)", kind: "money" }, { vi: "Đánh giá chính" }]} add readOnly={readOnly} onChange={rows => setTable("q", rows)} />{hint}<p className="tt-hint">Cột “So với ngân sách” tự tính từ (a) ở mục 4.3.</p></div>;
    case "grid3": {
      const head = data.t["g.head"] || [["", "", ""], ["", "", ""]];
      const setHead = (r: number, c: number, value: string) => setTable("g.head", head.map((row, i) => i === r ? Object.assign([...row], { [c]: value }) : row));
      const calc = grid3Calc(data);
      return <div>
        <div className="tt-three">{[0, 1, 2].map(i => <div key={i}><label className="tt-field"><span>Nhà thầu {i + 1}</span><input value={head[0]?.[i] || ""} onChange={e => setHead(0, i, e.target.value)} /></label><label className="tt-field"><span>Đánh giá chính</span><input value={head[1]?.[i] || ""} onChange={e => setHead(1, i, e.target.value)} /></label></div>)}</div>
        <TableEditor rows={data.t.g || []} cols={[{ vi: "Hạng mục / Phạm vi" }, { vi: "Nhà thầu 1", kind: "money" }, { vi: "Nhà thầu 2", kind: "money" }, { vi: "Nhà thầu 3", kind: "money" }]} add readOnly={readOnly} onChange={rows => setTable("g", rows)} />
        <label className="tt-field inline"><span>Thuế VAT</span><select value={str(data, "g.vat") || "10"} onChange={e => set("g.vat", e.target.value)}><option value="8">8%</option><option value="10">10%</option></select></label>
        <p className="tt-calc">Tổng đã gồm VAT: {calc.totals.map((t, i) => calc.used[i] ? `NT${i + 1} ${fmt(t)}` : null).filter(Boolean).join(" · ") || "—"}</p>{hint}</div>;
    }
    case "budget": {
      const short = Boolean(block.short);
      const c = budgetCalc(data, short);
      return <div>
        {readOnly ? null : <BudgetPicker edit={edit} />}
        <div className="tt-three">
          <MoneyInput k="b.a" label="(a) Ngân sách được duyệt" value={str(data, "b.a")} onChange={v => set("b.a", v)} />
          {short ? <MoneyInput k="b.c" label="(c) Còn lại theo FAST" value={str(data, "b.c")} onChange={v => set("b.c", v)} /> : <MoneyInput k="b.b" label="(b) Đã sử dụng lũy kế" value={str(data, "b.b")} onChange={v => set("b.b", v)} />}
          <MoneyInput k="b.d" label="(d) Đề nghị lần này (chưa VAT)" value={str(data, "b.d")} onChange={v => set("b.d", v)} />
          <label className="tt-field"><span>Ghi chú (a)</span><input value={str(data, "b.n.a")} placeholder="Theo Phụ lục … HĐ … / Nghị quyết … ngày …" onChange={e => set("b.n.a", e.target.value)} /></label>
          {short ? null : <label className="tt-field"><span>Ghi chú (b)</span><input value={str(data, "b.n.b")} placeholder="Dịch vụ định kỳ hàng tháng: Không áp dụng" onChange={e => set("b.n.b", e.target.value)} /></label>}
          <label className="tt-field"><span>Ghi chú (d)</span><input value={str(data, "b.n.d")} placeholder="Tên đơn vị đề xuất" onChange={e => set("b.n.d", e.target.value)} /></label>
          <label className="tt-field"><span>Kỳ ngân sách</span><input value={str(data, "b.period")} onChange={e => set("b.period", e.target.value)} /></label>
          <label className="tt-field"><span>Mã hạng mục</span><input value={str(data, "b.code")} onChange={e => set("b.code", e.target.value)} /></label>
        </div>
        <p className={c.e != null && c.e < 0 ? "tt-calc bad" : "tt-calc"}>{short ? "" : `(c) = ${fmt(c.c) || "—"} · `}(e) còn lại sau duyệt = {c.e == null ? "—" : fmt(c.e)}{!short && c.f != null ? ` · (f) = ${c.f.toFixed(1)}%` : ""}{c.e != null && c.e < 0 ? " · Thâm hụt: chọn “EB không đủ / vượt” ở 4.2" : ""}</p>{hint}</div>;
    }
    case "deficit": return <div className="tt-three">
      <label className="tt-field"><span>Dòng 3 – nguồn bù đắp thực tế</span><input value={str(data, "d.3l")} onChange={e => set("d.3l", e.target.value)} /></label>
      <MoneyInput label="Số tiền dòng 3" value={str(data, "d.3")} onChange={v => set("d.3", v)} />
      <label className="tt-field"><span>Dòng 4 – nguồn bù đắp theo dự toán</span><input value={str(data, "d.4l")} onChange={e => set("d.4l", e.target.value)} /></label>
      <MoneyInput label="Số tiền dòng 4" value={str(data, "d.4")} onChange={v => set("d.4", v)} />
      <label className="tt-field wide"><span>Kết luận</span><AutoText value={str(data, "d.end")} onChange={v => set("d.end", v)} /></label>
      <p className="tt-hint wide">Dòng 1, 2 lấy từ (a), (d) ở mục 4.3; A và B tự tính.</p></div>;
    case "revenue": {
      const r = revenueCalc(data);
      return <div><div className="tt-three">
        <MoneyInput label="(a) Doanh thu dự kiến / tháng" value={str(data, "r.a")} onChange={v => set("r.a", v)} />
        <label className="tt-field"><span>Số tháng khai thác</span><input inputMode="numeric" value={str(data, "r.n")} onChange={e => set("r.n", e.target.value)} /></label>
        <MoneyInput label="(c) Chi phí quỹ chịu (cả thời hạn)" value={str(data, "r.c")} onChange={v => set("r.c", v)} />
        <MoneyInput label="(d) Phí quản lý khai thác AP" value={str(data, "r.d")} onChange={v => set("r.d", v)} />
        <label className="tt-field"><span>(g) Chênh lệch so với HĐ hiện hữu</span><input value={str(data, "r.g")} onChange={e => set("r.g", e.target.value)} /></label>
        <label className="tt-field"><span>(h) Tiền đặt cọc</span><input value={str(data, "r.h")} onChange={e => set("r.h", e.target.value)} /></label>
        <label className="tt-field"><span>Ghi chú (a)</span><input value={str(data, "r.na")} placeholder="đã/chưa gồm VAT, tiền điện" onChange={e => set("r.na", e.target.value)} /></label>
        <label className="tt-field"><span>Ghi chú (d)</span><input value={str(data, "r.nd")} placeholder="… % doanh thu theo HĐ QLVH" onChange={e => set("r.nd", e.target.value)} /></label>
      </div><p className="tt-calc">(b) = {fmt(r.b) || "—"} · (e) thu ròng = {fmt(r.e) || "—"} · (f) / tháng = {fmt(r.f) || "—"}</p>{hint}</div>;
    }
  }
}

// ---------- điền vào chỗ trống ----------
/** Đoạn văn mẫu: mỗi "[…]" là một ô để điền ngay trong câu; dòng không áp dụng bấm × để bỏ. */
function BlankText({ value, onChange, readOnly }: { value: string; onChange: (v: string) => void; readOnly: boolean }) {
  const [raw, setRaw] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const nextFocus = useRef<number | null>(null);
  // Điền xong một ô bằng Tab / Enter: ô đó biến thành chữ, con trỏ sang ô trống kế tiếp (cùng thứ tự).
  useEffect(() => {
    if (nextFocus.current == null) return;
    const inputs = box.current?.querySelectorAll<HTMLInputElement>(".tt-blank input");
    inputs?.[Math.min(nextFocus.current, inputs.length - 1)]?.focus();
    nextFocus.current = null;
  }, [value]);
  const hasBlank = /\[[^\]\n]*\]/.test(value);
  if (raw || !hasBlank || readOnly) return <>
    <AutoText value={value} onChange={onChange} />
    {raw && !readOnly ? <button type="button" className="tt-plain tt-mode" onClick={() => setRaw(false)}>Điền vào chỗ trống</button> : null}
  </>;
  const lines = value.split("\n");
  const setLine = (i: number, line: string) => onChange(lines.map((item, j) => (j === i ? line : item)).join("\n"));
  const order = (target: HTMLInputElement) => Array.from(box.current?.querySelectorAll(".tt-blank input") || []).indexOf(target);
  return <div className="tt-blanks" ref={box}>
    {lines.map((line, i) => <div className="tt-bline" key={i} data-line={i}>
      <p>{pieces(line).map((piece, j) => piece.blank ? <Blank key={`${j}:${piece.text}`} n={piece.n} text={piece.text} onCommit={(v, from) => { if (from) nextFocus.current = order(from); setLine(i, fillBlank(line, piece.n, v)); }} /> : <span key={j}>{piece.text}</span>)}</p>
      {lines.length > 1 ? <button type="button" className="tt-x" title="Bỏ dòng này (không áp dụng)" aria-label="Bỏ dòng này" onClick={() => onChange(lines.filter((_, j) => j !== i).join("\n"))}>×</button> : null}
    </div>)}
    <div className="tt-blank-tools"><button type="button" className="tt-add" onClick={() => onChange(`${value}\n[Nội dung thêm]`)}>+ Thêm dòng</button><button type="button" className="tt-plain tt-mode" onClick={() => setRaw(true)}>Sửa dạng văn bản</button></div>
  </div>;
}
function Blank({ text, n, onCommit }: { text: string; n: number; onCommit: (value: string, from?: HTMLInputElement) => void }) {
  const [value, setValue] = useState("");
  const listId = useId();
  const choices = blankChoices(text);
  const hint = text.slice(1, -1) || "…";
  const commit = (from?: HTMLInputElement) => { const clean = value.trim(); if (clean) onCommit(clean, from); return Boolean(clean); };
  return <span className="tt-blank" data-b={n}>
    <input value={value} placeholder={hint} title={hint} size={Math.min(48, Math.max(8, hint.length))} list={choices.length ? listId : undefined}
      onChange={e => setValue(e.target.value)} onBlur={() => commit()}
      onKeyDown={e => {
        if ((e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) && value.trim()) { e.preventDefault(); commit(e.currentTarget); }
        else if (e.key === "Enter") e.preventDefault();
        if (e.key === "Escape") setValue("");
      }} />
    {choices.length ? <datalist id={listId}>{choices.map(choice => <option key={choice} value={choice} />)}</datalist> : null}
  </span>;
}

// ---------- kiểm tra trước khi trình ----------
function IssuePanel({ issues, gaps: missing }: { issues: Issue[]; gaps: { where: string; text: string }[] }) {
  if (!issues.length) return <div className="tt-gaps ok"><strong>Đạt: không còn lỗi hay lưu ý nào.</strong></div>;
  return <div className="tt-gaps">
    <strong>Kiểm tra trước khi trình</strong>
    <ul>{issues.map((issue, i) => <li key={i} className={issue.level}><b>{issue.level === "error" ? "Lỗi" : "Lưu ý"}</b>: {issue.text}</li>)}</ul>
    {missing.length ? <details><summary>Xem {missing.length} chỗ chưa điền</summary><ul>{missing.slice(0, 60).map((gap, i) => <li key={i}><b>{gap.where}</b>: {gap.text}</li>)}</ul></details> : null}
    <p className="tt-muted">Lỗi phải sửa trước khi đánh dấu hoàn tất. Lưu ý chỉ để xem lại.</p>
  </div>;
}

// ---------- ngân sách Hub ----------
function BudgetPicker({ edit }: { edit: Edit }) {
  const { data, form, call, replace } = edit;
  const [year, setYear] = useState((str(data, "h.date") || new Date().toISOString()).slice(0, 4));
  const [lines, setLines] = useState<BudgetLine[] | null>(null);
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  async function load() {
    setState("Đang tải…");
    try { const json = await call(undefined, `&budget=${encodeURIComponent(year)}`); setLines(json.lines || []); setState(""); }
    catch (e) { setState(e instanceof Error ? e.message : String(e)); }
  }
  const wanted = form.family === "02" ? /DOANH THU/i : /CHI PH/i;
  const shown = (lines || []).filter(line => !line.kind || wanted.test(line.kind)).filter(line => !q || `${line.code} ${line.name}`.toLowerCase().includes(q.toLowerCase()));
  if (!lines) return <div className="tt-budget-pick"><button type="button" className="tt-secondary" onClick={load}>Lấy từ ngân sách Hub</button>
    <label className="tt-field inline"><span>Năm</span><input value={year} onChange={e => setYear(e.target.value)} inputMode="numeric" size={5} /></label>{state ? <small>{state}</small> : null}</div>;
  return <div className="tt-budget-pick open">
    <div className="tt-budget-head"><strong>Ngân sách {year} đã duyệt</strong><input type="search" placeholder="Tìm mã hoặc tên hạng mục" value={q} onChange={e => setQ(e.target.value)} /><button type="button" className="tt-plain" onClick={() => setLines(null)}>Đóng</button></div>
    {!shown.length ? <p className="tt-muted">{lines.length ? "Không có mã khớp." : `Dự án chưa có ngân sách ${year} được duyệt trên Hub. Nhập tay (a), (b) bên dưới.`}</p> :
      <div className="tt-budget-list">{shown.slice(0, 80).map(line => {
        const info = fundInfo(line.fund, line.kind);
        return <button type="button" key={line.code} onClick={() => { replace(applyBudget(form, data, line)); setLines(null); }}>
          <span><b>{line.code}</b> {line.name}</span>
          <small>{info.label}{info.family && info.family !== form.family ? ` · hợp mẫu ${info.family}` : ""} · (a) {fmt(line.a)} · đã dùng {fmt(line.b)} · còn {fmt(line.a - line.b)}</small>
        </button>;
      })}</div>}
    <p className="tt-hint">(a) = tổng ngân sách năm đã duyệt của mã; đã dùng = chi đã duyệt và đang chờ duyệt trong năm trên Hub. Kiểm tra lại với EB trên FAST.</p>
  </div>;
}

// ---------- hồ sơ đính kèm ----------
function Attachments({ edit }: { edit: Edit }) {
  const { data, projectId, files, readOnly } = edit;
  const rows = data.t.att || [];
  const [state, setState] = useState("");
  async function upload(list: FileList | null) {
    if (!list?.length) return;
    let id = files.id;
    let current = data;
    if (!id) { setState("Đang lưu nháp để đính kèm…"); const saved = await files.save(data); if (!saved?.id) { setState("Cần lưu nháp được trước khi đính kèm."); return; } id = saved.id; current = saved.data; }
    const added: string[][] = [];
    for (const file of Array.from(list)) {
      setState(`Đang tải ${file.name}…`);
      const body = new FormData();
      body.set("projectId", projectId); body.set("id", id); body.set("file", file);
      const res = await fetch("/api/totrinh/file", { method: "POST", body, credentials: "same-origin" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setState(`${file.name}: ${json.error || "chưa tải được"}`); break; }
      added.push([json.name, json.key, String(json.size)]);
    }
    if (added.length) { await files.save({ ...current, t: { ...current.t, att: [...(current.t.att || []), ...added] } }); if (!added.length || added.length === list.length) setState(`Đã đính kèm ${added.length} tệp.`); }
  }
  async function remove(i: number) {
    const row = rows[i];
    if (!row || !window.confirm(`Xóa tệp "${row[0]}" khỏi tờ trình?`)) return;
    const res = await fetch(`/api/totrinh/file?key=${encodeURIComponent(row[1])}`, { method: "DELETE", credentials: "same-origin" });
    if (!res.ok) { const json = await res.json().catch(() => ({})); setState(json.error || "Chưa xóa được tệp."); return; }
    await files.save({ ...data, t: { ...data.t, att: rows.filter((_, j) => j !== i) } });
    setState("Đã xóa tệp.");
  }
  return <div className="tt-files" data-k="att">
    <h4>Tệp đính kèm trên Hub</h4>
    {rows.length ? <ul>{rows.map((row, i) => <li key={row[1] || i}>
      <a href={`/api/totrinh/file?key=${encodeURIComponent(row[1])}&inline=1`} target="_blank" rel="noopener">{row[0]}</a>
      <small>{Math.max(1, Math.round(Number(row[2] || 0) / 1024))} KB</small>
      {readOnly ? null : <button type="button" className="tt-x" aria-label={`Xóa ${row[0]}`} onClick={() => remove(i)}>×</button>}
    </li>)}</ul> : <p className="tt-muted">Chưa có tệp. Báo giá, ảnh hiện trạng, biên bản, nghị quyết… tải lên tại đây; tên tệp được liệt kê trong bản in.</p>}
    {readOnly ? null : <label className="tt-upload"><input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.xls,.xlsx,.csv" onChange={e => { upload(e.target.files); e.target.value = ""; }} /> + Tải tệp lên <small>PDF, ảnh, Excel; tối đa 8 MB mỗi tệp</small></label>}
    {state ? <p className="tt-muted" role="status">{state}</p> : null}
  </div>;
}

// ---------- thông tin tự điền ----------
function ProfilePanel({ profile, call, onSaved }: { profile: ProfileView; call: Call; onSaved: (next: ProfileView) => void }) {
  const [openPanel, setOpenPanel] = useState(false);
  const [company, setCompany] = useState<Partial<Profile>>(profile.company);
  const [project, setProject] = useState<Partial<Profile>>(profile.project);
  const [state, setState] = useState("");
  const filled = PROFILE_FIELDS.filter(field => (field.scope === "company" ? profile.company : profile.project)[field.key]).length;
  async function save() {
    setState("Đang lưu…");
    try { const json = await call({ action: "profile", profile: { company, project } }); onSaved(json.profile); setState(""); setOpenPanel(false); }
    catch (e) { setState(e instanceof Error ? e.message : String(e)); }
  }
  const field = (scope: "company" | "project") => PROFILE_FIELDS.filter(item => item.scope === scope).map(item => {
    const values = scope === "company" ? company : project;
    const setter = scope === "company" ? setCompany : setProject;
    return <label className="tt-field" key={item.key}><span>{item.label}</span>
      {item.key === "to" ? <select value={values.to || ""} disabled={!profile.canManage} onChange={e => setter({ ...values, to: e.target.value })}><option value="">(chọn khi lập)</option><option value="bqt">Ban Quản trị</option><option value="cdt">Chủ đầu tư</option></select>
        : <input value={values[item.key] || ""} disabled={!profile.canManage} placeholder={item.key === "refCode" ? profile.refCode : undefined} onChange={e => setter({ ...values, [item.key]: e.target.value })} />}
      {item.hint ? <small>{item.hint}</small> : null}</label>;
  });
  return <section className="tt-card tt-profile">
    <div className="tt-profile-head"><div><h3>Thông tin tự điền</h3><p className="tt-muted">Tên người ký, Chủ đầu tư, hợp đồng QLVH, mã dự án trên số tờ trình. Điền một lần, mọi tờ trình mới tự lấy. Đã có {filled}/{PROFILE_FIELDS.length} mục.</p></div>
      <button type="button" className="tt-secondary" onClick={() => setOpenPanel(!openPanel)}>{openPanel ? "Thu gọn" : profile.canManage ? "Xem / sửa" : "Xem"}</button></div>
    {openPanel ? <>
      <h4>Riêng dự án này</h4><div className="tt-three">{field("project")}</div>
      <h4>Chung toàn công ty</h4><div className="tt-three">{field("company")}</div>
      {profile.canManage ? <div className="tt-actions"><button type="button" className="tt-primary" onClick={save}>Lưu thông tin</button>{state ? <small>{state}</small> : null}</div> : <p className="tt-muted">Chỉ quản lý dự án sửa được thông tin này.</p>}
    </> : null}
  </section>;
}

// ---------- vị trí ô nhập <-> bản xem trước ----------
type Spot = { keys: string[]; line?: string; b?: string; row?: string; scroll?: boolean };
/** Đọc vị trí từ phần tử được bấm / focus: các data-k từ trong ra ngoài, dòng, chỗ trống, hàng bảng. */
function spotOf(el: HTMLElement): Spot | null {
  const keys: string[] = [];
  for (let node: HTMLElement | null = el.closest<HTMLElement>("[data-k]"); node; node = node.parentElement?.closest<HTMLElement>("[data-k]") || null) {
    if (node.dataset.k) keys.push(node.dataset.k);
  }
  if (!keys.length) return null;
  const line = el.closest<HTMLElement>("[data-line]");
  let b = el.closest<HTMLElement>("[data-b]")?.dataset.b;
  // Bấm vào chữ mẫu "[…]" trên bản xem trước: lấy thứ tự của nó trong dòng.
  const ph = el.closest<HTMLElement>(".tt-ph");
  if (b == null && ph && line) { const index = Array.from(line.querySelectorAll(".tt-ph")).indexOf(ph); if (index >= 0) b = String(index); }
  return { keys, line: line?.dataset.line, b, row: el.closest<HTMLElement>("[data-row]")?.dataset.row };
}
/** Tìm chỗ tương ứng trong vùng còn lại: khóa trong cùng trước, rồi tới dòng / chỗ trống / hàng. */
function findSpot(root: HTMLElement, spot: Spot): HTMLElement | null {
  for (const key of spot.keys) {
    const base = root.querySelector<HTMLElement>(`[data-k="${CSS.escape(key)}"]`);
    if (!base) continue;
    if (key !== spot.keys[0]) return base;
    let target = base;
    if (spot.row != null) target = base.querySelector<HTMLElement>(`[data-row="${spot.row}"]`) || target;
    if (spot.line != null) {
      const line = base.querySelector<HTMLElement>(`[data-line="${spot.line}"]`);
      if (line) {
        target = line;
        if (spot.b != null) target = line.querySelector<HTMLElement>(`[data-b="${spot.b}"] input`) || line.querySelectorAll<HTMLElement>(".tt-ph")[Number(spot.b)] || line.querySelector<HTMLElement>(".tt-blank input") || line;
      }
    }
    return target;
  }
  return null;
}

/** Thanh nút và mục lục dính dưới thanh menu của Hub: đo chiều cao thật vì thanh có thể xuống dòng. */
function useStickyOffsets() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = ref.current;
    const bar = root?.querySelector<HTMLElement>(".tt-edit-bar");
    if (!root || !bar) return;
    const measure = () => {
      const heads = Array.from(document.querySelectorAll<HTMLElement>(".topnav, .chrome"));
      const top = heads.reduce((max, el) => { const style = getComputedStyle(el); return (style.position === "sticky" || style.position === "fixed") && style.display !== "none" ? Math.max(max, el.getBoundingClientRect().height) : max; }, 0);
      root.style.setProperty("--tt-top", `${Math.round(top)}px`);
      root.style.setProperty("--tt-bar", `${Math.round(bar.getBoundingClientRect().height)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar, { box: "border-box" });
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, []);
  return ref;
}

/** Thanh mục lục: mỗi mục một nút, kèm số chỗ còn chữ mẫu. */
function navItems(form: FormDef, data: TotrinhData, missing: { where: string }[]) {
  const headRows = new Set(["Số tờ trình", ...form.header.map(row => row.vi)]);
  const items = [{ id: "head", label: "Chung", title: "Thông tin chung", gaps: missing.filter(gap => headRows.has(gap.where)).length, off: false }];
  for (const section of form.sections) {
    const title = section.no && section.no !== "PL01" ? `Mục ${section.no}` : section.vi;
    const count = missing.filter(gap => gap.where === title || gap.where.startsWith(`${title} · `)).length;
    const label = section.id === "sign" ? "Ký" : section.no === "PL01" ? "PL01" : section.no || section.vi.slice(0, 8);
    items.push({ id: section.id, label: isHidden(section, data) ? `${section.no || section.vi.slice(0, 6)} ✕` : label, title: section.vi, gaps: count, off: isHidden(section, data) });
  }
  return items;
}

function openOf(item: Open & { canEdit: boolean }, canWrite: boolean): Open {
  return {
    id: item.id, formCode: item.formCode, data: item.data, status: item.status, urgent: item.urgent, updatedAt: item.updatedAt, createdName: item.createdName,
    canEdit: item.canEdit && canWrite, canApprove: item.canApprove, canDelete: item.canDelete, canWithdraw: item.canWithdraw,
    reviewedName: item.reviewedName || "", reviewedAt: item.reviewedAt || "", reviewNote: item.reviewNote || "",
  };
}

/** Trạng thái duyệt của tờ trình đang mở; người duyệt (mã F4) có ô ý kiến và nút Duyệt / Trả lại. */
function StatusBar({ open, busy, onReview }: { open: Open; busy: boolean; onReview: (decision: "approved" | "rejected", note: string) => void }) {
  const [note, setNote] = useState("");
  const by = open.reviewedName ? `${open.reviewedName} · ${when(open.reviewedAt)}` : "";
  return <div className={`tt-review ${open.status}`}>
    <div className="tt-review-head">
      <span className={STATUS_CLASS[open.status]}>{STATUS_LABEL[open.status]}</span>
      <p>{open.status === "draft" ? "Bản nháp: điền xong bấm Trình duyệt để gửi người duyệt tài chính."
        : open.status === "done" ? (open.canApprove ? `Tờ trình của ${open.createdName} đang chờ bạn duyệt. Đọc bản xem trước rồi quyết định.` : "Đã trình, đang chờ người duyệt tài chính (mã F4) duyệt. Muốn sửa thì Rút về nháp.")
        : open.status === "approved" ? `Đã duyệt${by ? ` bởi ${by}` : ""}. Tờ trình đã khóa, không sửa được.`
        : `Bị trả lại${by ? ` bởi ${by}` : ""}: sửa theo ý kiến dưới đây rồi Trình duyệt lại.`}</p>
    </div>
    {open.reviewNote && open.status !== "done" ? <blockquote>{open.reviewNote}</blockquote> : null}
    {open.canApprove ? <div className="tt-review-act">
      <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="Ý kiến người duyệt (bắt buộc khi trả lại)" aria-label="Ý kiến người duyệt" />
      <div className="tt-actions">
        <button type="button" className="tt-primary" disabled={busy} onClick={() => { if (window.confirm("Duyệt tờ trình này? Sau khi duyệt, tờ trình bị khóa.")) onReview("approved", note); }}>Duyệt</button>
        <button type="button" className="tt-secondary" disabled={busy} onClick={() => { if (!note.trim()) { window.alert("Ghi lý do trả lại để người lập biết cần sửa gì."); return; } onReview("rejected", note); }}>Trả lại</button>
      </div>
    </div> : null}
  </div>;
}
