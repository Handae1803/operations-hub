"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { formatVnDateTime } from "@/lib/vn-date";

type Row = { id: string; account: string; name: string; active: boolean; role: string; projectName: string; source: "web" | "config" | "demo" };
type Option = { id: string; name: string };
type Grant = { projectId: string; role: string; allow?: string[]; deny?: string[] };
type Audit = { id: string; account: string; at: string; actor: string; fields: string[]; before: { grants?: Grant[] } | null; after: { grants?: Grant[] } | null };
const AUDIT_LABELS: Record<string, string> = { created: "Tạo tài khoản", active: "Khóa / mở", password: "Đặt lại mật khẩu", grants: "Đổi quyền dự án", audiences: "Đổi nhóm truy cập", sessions: "Đăng xuất mọi thiết bị" };
const SOURCE_LABEL = { web: "Tạo trên web", config: "Cấu hình cũ", demo: "Dùng thử" };

export function AccountManager({ rows, projects, roles, audit, actorId }: { rows: Row[]; projects: Option[]; roles: Option[]; audit: Audit[]; actorId: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [account, setAccount] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [role, setRole] = useState("manager");
  const [projectId, setProjectId] = useState(projects[0]?.id || "");
  const [resetId, setResetId] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirm, setResetConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const grantSummary = (grants?: Grant[]) => grants?.map(grant => `${projects.find(project => project.id === grant.projectId)?.name || grant.projectId}: ${roles.find(role => role.id === grant.role)?.name || grant.role}${grant.allow?.length ? `; cho phép thêm ${grant.allow.join(", ")}` : ""}${grant.deny?.length ? `; từ chối ${grant.deny.join(", ")}` : ""}`).join(" | ") || "Chưa cấp";

  async function send(method: "POST" | "PATCH", body: Record<string, unknown>, success: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/accounts", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Không lưu được tài khoản.");
      setNotice(success);
      router.refresh();
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không lưu được tài khoản."); return false; }
    finally { setBusy(false); }
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== passwordConfirm) { setError("Hai lần nhập mật khẩu chưa khớp."); return; }
    if (await send("POST", { account, name, password, role, projectId }, "Đã tạo tài khoản. Hãy chuyển mật khẩu cho người dùng qua kênh riêng.")) { setAccount(""); setName(""); setPassword(""); setPasswordConfirm(""); }
  }

  async function revoke(userId: string, accountName: string) {
    if (!window.confirm(`Đăng xuất tài khoản ${accountName} khỏi mọi thiết bị? Người này vẫn có thể đăng nhập lại bằng mật khẩu hiện tại.`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Không thu hồi được phiên đăng nhập.");
      setNotice(`Đã đăng xuất ${accountName} khỏi mọi thiết bị.`);
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không thu hồi được phiên đăng nhập."); }
    finally { setBusy(false); }
  }

  const needle = query.trim().toLocaleLowerCase("vi");
  const shown = needle ? rows.filter(row => [row.name, row.account, row.projectName, row.role].some(value => String(value || "").toLocaleLowerCase("vi").includes(needle))) : rows;
  return <div className="account-manager">
    <details className="panel pad account-create">
      <summary><h2>Tạo tài khoản</h2></summary>
      <p className="hint-line">Tài khoản mới dùng được ngay sau khi tạo. Mật khẩu cần ít nhất 8 ký tự; hệ thống chỉ lưu bản băm.</p>
      <form onSubmit={event => void create(event)}>
        <div className="form-grid">
          <label className="labeled"><span>Tên đăng nhập</span><input required minLength={3} maxLength={100} pattern="[a-zA-Z0-9][a-zA-Z0-9._@+_\-]{2,99}" autoComplete="off" value={account} onChange={event => setAccount(event.target.value)} placeholder="nguyenvana hoặc name@example.com" /></label>
          <label className="labeled"><span>Họ tên</span><input required minLength={2} maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Nguyễn Văn A" /></label>
          <label className="labeled"><span>Nhóm quyền nghiệp vụ</span><select value={role} onChange={event => setRole(event.target.value)}>{roles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="labeled"><span>Dự án được truy cập</span><select value={projectId} onChange={event => setProjectId(event.target.value)}>{projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="labeled"><span>Mật khẩu ban đầu</span><input required type="password" minLength={8} maxLength={1024} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
          <label className="labeled"><span>Nhập lại mật khẩu</span><input required type="password" minLength={8} maxLength={1024} autoComplete="new-password" value={passwordConfirm} onChange={event => setPasswordConfirm(event.target.value)} /></label>
        </div>
        <button className="primary" disabled={busy || !projectId} type="submit">{busy ? "Đang lưu…" : "Tạo tài khoản"}</button>
      </form>
    </details>
    <section className="panel pad">
      <h2>Danh sách tài khoản ({needle ? `${shown.length}/${rows.length}` : rows.length})</h2>
      <label className="labeled account-search"><span>Tìm tài khoản</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Tên, tên đăng nhập hoặc dự án" /></label>
      <p className="hint-line">Quản trị có thể đặt lại mật khẩu cho tài khoản tạo trên web và tài khoản cấu hình. Mật khẩu hiện tại được lưu dưới dạng băm.</p>
      <div className="list">{needle && !shown.length ? <p className="hint-line">Không có tài khoản khớp “{query.trim()}”.</p> : null}{shown.map(row => <div className="it static" key={row.id}>
        <span className="t"><b>{row.name}</b><small>{row.account} · {row.role} · {row.projectName} · {SOURCE_LABEL[row.source]}</small></span>
        <span className={`pill ${row.active ? "ok" : "warn"}`}>{row.active ? "Đang hoạt động" : "Đã khóa"}</span>
        <div className="account-actions">{row.source !== "demo" && row.id !== actorId && row.active ? <button type="button" className="secondary" disabled={busy} onClick={() => void revoke(row.id, row.account)}>Đăng xuất mọi thiết bị</button> : null}{row.source !== "demo" ? <button type="button" className="secondary" disabled={busy} onClick={() => { setResetId(resetId === row.id ? "" : row.id); setResetPassword(""); setResetConfirm(""); }}>Đặt lại mật khẩu</button> : null}{row.source === "web" ? <button type="button" className={row.active ? "secondary is-danger" : "secondary"} disabled={busy} onClick={() => { if (window.confirm(row.active ? `Khóa tài khoản ${row.account}? Người này sẽ phải đăng nhập lại và không thể tiếp tục dùng tài khoản.` : `Mở lại tài khoản ${row.account}?`)) void send("PATCH", { action: "active", id: row.id, active: !row.active }, row.active ? "Đã khóa tài khoản." : "Đã mở tài khoản."); }}>{row.active ? "Khóa" : "Mở lại"}</button> : null}</div>
        {row.source !== "demo" && resetId === row.id ? <form className="account-reset" onSubmit={event => { event.preventDefault(); if (resetPassword !== resetConfirm) { setError("Hai lần nhập mật khẩu chưa khớp."); return; } void send("PATCH", { action: "password", id: row.id, password: resetPassword }, "Đã đặt lại mật khẩu; các phiên đăng nhập cũ không còn hiệu lực.").then(ok => { if (ok) { setResetId(""); setResetPassword(""); setResetConfirm(""); } }); }}><label className="labeled"><span>Mật khẩu mới cho {row.account}</span><input type="password" required minLength={8} maxLength={1024} autoComplete="new-password" value={resetPassword} onChange={event => setResetPassword(event.target.value)} /></label><label className="labeled"><span>Nhập lại mật khẩu mới</span><input type="password" required minLength={8} maxLength={1024} autoComplete="new-password" value={resetConfirm} onChange={event => setResetConfirm(event.target.value)} /></label><button type="submit" className="primary" disabled={busy}>Lưu mật khẩu mới</button></form> : null}
      </div>)}</div>
    </section>
    <section className="panel pad">
      <h2>Lịch sử thay đổi tài khoản</h2>
      <p className="hint-line">Hiển thị 50 thay đổi gần nhất. Nhật ký không lưu mật khẩu.</p>
      {audit.length ? <div className="list">{audit.map(item => <div className="it static account-audit-row" key={item.id}><span className="t"><b>{item.fields.map(field => AUDIT_LABELS[field] || field).join(" · ")}</b><small>{item.account} · {item.actor} · {formatVnDateTime(item.at)}</small>{item.fields.includes("grants") ? <details><summary>Xem thay đổi quyền</summary><small>Trước: {grantSummary(item.before?.grants)}</small><small>Sau: {grantSummary(item.after?.grants)}</small></details> : null}</span></div>)}</div> : <EmptyState title="Chưa có thay đổi tài khoản" hint="Nhật ký thay đổi trên web hiện ở đây." />}
    </section>
    {error ? <p role="alert" className="error">{error}</p> : null}
    {notice ? <p role="status" className="info">{notice}</p> : null}
  </div>;
}
