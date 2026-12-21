"use client";
// Người nhận email tự động của Lịch ON/OFF (Memo 5.2.2, 5.3, 6.2) và nhật ký gửi gần đây.
import { useEffect, useState } from "react";

type Group = "bm" | "security" | "engineer" | "division";
type MailState = {
  recipients: Record<Group, string[]>; updatedAt: string | null; updatedName: string | null; canEdit: boolean; configured: boolean;
  log: { kind: string; subject: string; status: string; sent_at: string | null; updated_at: string }[];
};

const GROUPS: { id: Group; label: string; hint: string }[] = [
  { id: "bm", label: "Trưởng BQL (BM)", hint: "Nhận báo cáo 07:30, nhắc lượt bỏ sót, phiếu mức A, phiếu quá hạn." },
  { id: "security", label: "Trưởng ca An ninh", hint: "Nhận nhắc khi lượt TT1, TT2, TT3 quá hạn chưa gửi." },
  { id: "engineer", label: "Kỹ sư trưởng", hint: "Nhận nhắc lượt PM và việc định kỳ, phiếu mức A, phiếu quá hạn." },
  { id: "division", label: "Văn phòng Khối (đồng gửi)", hint: "Đồng gửi báo cáo ngày, phiếu A quá hạn, phiếu B/C trễ quá 24 giờ; nhận KPI ngày 01 hằng tháng." },
];
const KIND: Record<string, string> = { daily: "Báo cáo ngày", kpi: "KPI tháng", missed: "Lượt bỏ sót", fault_a: "Phiếu mức A", overdue: "Phiếu quá hạn", late24: "Trễ quá 24 giờ" };
const STATUS: Record<string, string> = { sent: "Đã gửi", failed: "Lỗi, sẽ thử lại", sending: "Đang gửi" };
const when = (iso: string) => new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
const toText = (list: string[]) => list.join(", ");

export function MailView({ projectId }: { projectId: string }) {
  const [state, setState] = useState<MailState | null>(null);
  const [draft, setDraft] = useState<Record<Group, string>>({ bm: "", security: "", engineer: "", division: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const apply = (next: MailState) => { setState(next); setDraft({ bm: toText(next.recipients.bm), security: toText(next.recipients.security), engineer: toText(next.recipients.engineer), division: toText(next.recipients.division) }); };
  useEffect(() => {
    let alive = true;
    fetch(`/api/onoff/ops?project=${encodeURIComponent(projectId)}&mail=1`, { cache: "no-store" })
      .then(async response => { const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.error || "Chưa tải được cài đặt email."); if (alive) apply(body); })
      .catch(cause => { if (alive) setError(cause instanceof Error ? cause.message : "Chưa tải được cài đặt email."); });
    return () => { alive = false; };
  }, [projectId]);

  async function save() {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/onoff/ops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "mail.save", projectId, recipients: draft }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Chưa lưu được.");
      apply(body); setMessage("Đã lưu danh sách nhận email.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Chưa lưu được."); }
    finally { setBusy(false); }
  }

  if (!state) return <section className="onoff-mail">{error ? <p className="onoff-message is-error" role="alert">{error}</p> : <p className="mut">Đang tải…</p>}</section>;
  return <section className="onoff-mail">
    <div className="onoff-today-head"><div><h2>Email tự động</h2><p>Hệ thống kiểm tra mỗi 10 phút và gửi theo Memo 5.2.2, 5.3 và 6.2. Mỗi email chỉ gửi một lần.</p></div></div>
    {!state.configured && <p className="onoff-message is-error" role="alert">Máy chủ chưa cấu hình hộp thư gửi, nên chưa gửi được email.</p>}
    <ul className="onoff-mail-rules">
      <li><b>07:30 hằng ngày:</b> báo cáo ngày hôm trước (lượt đã làm, bỏ sót; phiếu mới, hoàn thành, quá hạn).</li>
      <li><b>Khi lượt quá hạn chưa gửi:</b> nhắc BM và Trưởng ca An ninh (Kỹ sư trưởng với lượt PM).</li>
      <li><b>Phiếu mức A:</b> báo ngay khi tạo; quá hạn đồng gửi Khối.</li>
      <li><b>Phiếu B, C:</b> nhắc khi quá hạn; trễ quá 24 giờ đồng gửi Khối.</li>
      <li><b>Ngày 01 hằng tháng:</b> KPI tháng trước gửi Khối.</li>
    </ul>
    <div className="onoff-mail-groups">
      {GROUPS.map(group => <label key={group.id} className="onoff-field">
        <span>{group.label}</span>
        <input type="text" inputMode="email" value={draft[group.id]} disabled={!state.canEdit || busy} placeholder="email1@…, email2@…" onChange={event => setDraft(prev => ({ ...prev, [group.id]: event.target.value }))} />
        <small className="mut">{group.hint}</small>
      </label>)}
    </div>
    {error && <p className="onoff-message is-error" role="alert">{error}</p>}
    {message && <p className="onoff-message" role="status">{message}</p>}
    {state.canEdit ? <button type="button" onClick={save} disabled={busy}>{busy ? "Đang lưu…" : "Lưu danh sách"}</button> : <p className="mut">Chỉ Trưởng BQL, Kỹ sư trưởng hoặc Văn phòng Khối được sửa danh sách này.</p>}
    {state.updatedAt && <p className="mut">Sửa lần cuối: {state.updatedName} · {when(state.updatedAt)}</p>}
    <h3>Đã gửi 14 ngày gần đây</h3>
    {state.log.length ? <ul className="onoff-mail-log">{state.log.map((row, index) => <li key={index}>
      <span>{when(row.sent_at || row.updated_at)}</span><span>{KIND[row.kind] || row.kind}</span><span>{row.subject}</span><span className={row.status === "failed" ? "onoff-mail-failed" : ""}>{STATUS[row.status] || row.status}</span>
    </li>)}</ul> : <p className="mut">Chưa gửi email nào.</p>}
  </section>;
}
