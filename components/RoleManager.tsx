"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { ROLE_DEFINITIONS, ROLE_LEVELS, type RoleLevel } from "@/lib/role-levels";
import type { HubUser } from "@/lib/types";
import { formatVnDateTime } from "@/lib/vn-date";

type Account = HubUser & { active: boolean; level: RoleLevel | null; assigned: boolean; version: string | null };
type Audit = { id: string; name: string; previous: string; level: string; actor: string; at: string };
export function RoleManager({ accounts, actorId, audit }: { accounts: Account[]; actorId: string; audit: Audit[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [review, setReview] = useState<{ account: Account; level: RoleLevel } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const rows = accounts.filter(account => (!filter || (filter === "unassigned" ? !account.level : account.level === filter)) && normalize(`${account.name} ${account.account}`).includes(normalize(search.trim())));
  function openReview(account: Account, level: RoleLevel) { setReview({ account, level }); setError(""); setNotice(""); dialog.current?.showModal(); }
  async function save() {
    if (!review || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/roles", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: review.account.id, roleLevel: review.level, version: review.account.version }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Không lưu được vai trò.");
      setNotice(`Đã gán ${review.level} cho ${review.account.name}. Tài khoản cần đăng nhập lại để dùng vai trò mới.`);
      dialog.current?.close(); setReview(null); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không lưu được vai trò."); }
    finally { setBusy(false); }
  }
  return <>
    <section className="role-definitions" aria-label="Bốn cấp vai trò">{ROLE_LEVELS.map(level => <article className={`role-definition role-${level.toLowerCase()}`} key={level}><span className="role-level-badge">{level}</span><h2>{ROLE_DEFINITIONS[level].name}</h2><p>{ROLE_DEFINITIONS[level].description}</p><small>{ROLE_DEFINITIONS[level].scope}</small><b>{accounts.filter(account => account.active && account.level === level).length} tài khoản đang hoạt động</b></article>)}</section>
    <section className="panel pad role-model"><h2>Vai trò, phạm vi và quyền</h2><div><p><b>1. Cấp vai trò</b><span>ADMIN / R3 / R2 / R1 xác định cấp truy cập trong công ty.</span></p><p><b>2. Phạm vi dự án</b><span>R2 và R1 chỉ truy cập dự án được cấp. ADMIN và R3 truy cập tất cả dự án.</span></p><p><b>3. Quyền nghiệp vụ</b><span>Với R2, R1: cấp riêng quyền xem, tạo, sửa, xóa, giao việc, duyệt… tại mục Phân quyền.</span></p></div><p className="hint-line">R2 và R1 chưa có bộ quyền mặc định mới. Tài khoản chưa gán cấp tiếp tục dùng quyền hiện tại. Quy tắc kiểm tra dữ liệu và quy trình duyệt của từng nghiệp vụ vẫn được áp dụng.</p><Link href="/admin/permissions" className="secondary">Mở Phân quyền nghiệp vụ →</Link></section>
    <section className="panel pad role-accounts"><h2>Gán vai trò cho tài khoản</h2><p className="hint-line">Chọn cấp mới rồi xem lại phạm vi trước khi lưu. Chỉ ADMIN được thay đổi vai trò.</p><div className="role-filters"><label className="labeled"><span>Tìm tài khoản</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Tên hoặc tài khoản" /></label><label className="labeled"><span>Cấp vai trò hiện tại</span><select value={filter} onChange={event => setFilter(event.target.value)}><option value="">Tất cả</option>{ROLE_LEVELS.map(level => <option key={level}>{level}</option>)}<option value="unassigned">Chưa gán cấp</option></select></label><span role="status">{rows.length} tài khoản</span></div>
      {notice && <p className="role-notice" role="status">{notice}</p>}
      <div className="role-account-list">{rows.map(account => <RoleAccountRow key={`${account.id}:${account.version || "legacy"}`} account={account} self={account.id === actorId} busy={busy} onReview={level => openReview(account, level)} />)}{!rows.length && <p>Không có tài khoản phù hợp.</p>}</div>
    </section>
    <section className="panel pad role-history"><h2>Lịch sử thay đổi vai trò</h2>{!audit.length ? <p className="hint-line">Chưa có thay đổi vai trò.</p> : <ol>{audit.map(item => <li key={item.id}><div><b>{item.name}</b><span>{item.previous} → {item.level}</span></div><small>{item.actor} · {formatVnDateTime(item.at)}</small></li>)}</ol>}</section>
    <dialog ref={dialog} className="role-review" aria-labelledby={titleId} onCancel={event => { if (busy) event.preventDefault(); }}>
      <h2 id={titleId}>Kiểm tra thay đổi vai trò</h2>{review && <><p><b>{review.account.name}</b><br /><small>{review.account.account}</small></p><p className="role-change">{review.account.level || "Chưa gán cấp"} → <b>{review.level}</b></p><p>{ROLE_DEFINITIONS[review.level].description}</p><p><b>Phạm vi:</b> {ROLE_DEFINITIONS[review.level].scope}.</p>{(review.level === "R2" || review.level === "R1") && <p>Các quyền tại dự án đã cấp được giữ nguyên. Cấp vai trò này không tự cấp thêm quyền.</p>}<p>Những phiên đăng nhập hiện tại của tài khoản sẽ hết hiệu lực. Người dùng cần đăng nhập lại.</p></>}{error && <p className="error" role="alert">{error}</p>}<div className="role-review-actions"><button type="button" className="secondary" disabled={busy} onClick={() => dialog.current?.close()}>Quay lại</button><button type="button" className="primary" disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu…" : "Lưu vai trò"}</button></div>
    </dialog>
  </>;
}
function RoleAccountRow({ account, self, busy, onReview }: { account: Account; self: boolean; busy: boolean; onReview: (level: RoleLevel) => void }) {
  const [level, setLevel] = useState<RoleLevel | "">(account.level || "");
  return <article className="role-account-row"><div className="role-account-identity"><b>{account.name}{self ? " · Bạn" : ""}</b><small>{account.account} · {account.active ? "Đang hoạt động" : "Đã khóa"}</small><span>{account.level ? `${account.level} · ${ROLE_DEFINITIONS[account.level].name}` : "Chưa gán cấp · Dùng quyền hiện tại"}{account.level === "ADMIN" && !account.assigned ? " · Theo cấu hình quản trị hiện tại" : ""}</span></div><label className="labeled"><span>Cấp vai trò của {account.account}</span><select value={level} disabled={busy} onChange={event => setLevel(event.target.value as RoleLevel)}><option value="" disabled>Chọn cấp vai trò</option>{ROLE_LEVELS.map(value => <option key={value} value={value} disabled={self && value !== "ADMIN"}>{value} — {ROLE_DEFINITIONS[value].name}</option>)}</select></label><button type="button" className="secondary" disabled={busy || !level || level === account.level} onClick={() => level && onReview(level)}>Xem thay đổi</button></article>;
}
