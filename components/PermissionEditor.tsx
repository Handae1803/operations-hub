"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PERMISSIONS, ROLES } from "@/lib/permissions";
import { PROJECTS } from "@/lib/projects";
import type { HubUser } from "@/lib/types";
import { EmptyState } from "@/components/EmptyState";
import { ROLE_DEFINITIONS } from "@/lib/role-levels";

type Editable = Pick<HubUser, "id" | "account" | "name" | "grants" | "roleLevel"> & { active: boolean; updatedAt: string };
type Choice = "inherit" | "allow" | "deny";
const GROUPS: Record<string, string> = { report: "Báo cáo tháng", incident: "Báo cáo sự cố", patrol: "Tuần tra", field: "Hiện trường", issue: "Phiếu hiện trường", ticket: "CSKH", onoff: "Lịch ON/OFF", resident: "Cổng cư dân", finance: "Tài chính", debt: "Công nợ", budget: "Ngân sách", proposal: "Đề nghị", spend: "Chi tiêu", task: "Giao việc", totrinh: "Tờ trình" };

export function PermissionEditor({ accounts }: { accounts: Editable[] }) {
  const [userId, setUserId] = useState(accounts[0]?.id || "");
  const [projectId, setProjectId] = useState(accounts[0]?.grants[0]?.projectId || PROJECTS[0].id);
  const selected = accounts.find(item => item.id === userId);
  return <section className="panel pad permission-editor">
    <h2>Chỉnh quyền tài khoản tạo trên web</h2>
    <p className="hint-line">Chọn tài khoản và dự án, đặt nhóm quyền rồi điều chỉnh ngoại lệ nếu cần. Lưu quyền sẽ kết thúc các phiên đăng nhập cũ của tài khoản đó.</p>
    {!accounts.length ? <EmptyState title="Chưa có tài khoản tạo trên web" hint="Tạo tài khoản trong mục Quản trị trước." /> : <>
      <div className="permission-editor-pickers">
        <label className="labeled"><span>Tài khoản</span><select value={userId} onChange={event => { setUserId(event.target.value); setProjectId(accounts.find(item => item.id === event.target.value)?.grants[0]?.projectId || PROJECTS[0].id); }}>{accounts.map(item => <option key={item.id} value={item.id}>{item.name} · {item.account}{item.active ? "" : " · Đã khóa"}</option>)}</select></label>
        <label className="labeled"><span>Dự án</span><select value={projectId} onChange={event => setProjectId(event.target.value)}>{PROJECTS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
      {selected ? <GrantForm key={`${selected.id}:${selected.updatedAt}:${projectId}`} account={selected} projectId={projectId} /> : null}
    </>}
  </section>;
}

function GrantForm({ account, projectId }: { account: Editable; projectId: string }) {
  const router = useRouter();
  const current = account.grants.find(item => item.projectId === projectId);
  const [role, setRole] = useState(current?.role || "");
  const [choices, setChoices] = useState<Record<string, Choice>>(() => Object.fromEntries(PERMISSIONS.map(permission => [permission, current?.deny?.includes(permission) ? "deny" : current?.allow?.includes(permission) ? "allow" : "inherit"])));
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const filtered = PERMISSIONS.filter(permission => `${GROUPS[permission.split(".")[0]] || ""} ${permission}`.toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")));
  const groups = [...new Set(filtered.map(permission => permission.split(".")[0]))];
  const overrides = PERMISSIONS.filter(permission => choices[permission] !== "inherit").length;

  async function save() {
    if (!role && current && !window.confirm(`Gỡ quyền truy cập dự án này của ${account.account}?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/accounts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "grant", id: account.id, version: account.updatedAt, projectId, role, allow: role ? PERMISSIONS.filter(item => choices[item] === "allow") : [], deny: role ? PERMISSIONS.filter(item => choices[item] === "deny") : [] }) });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Không lưu được quyền.");
      setNotice("Đã lưu quyền. Tài khoản cần đăng nhập lại để dùng quyền mới.");
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Không lưu được quyền."); }
    finally { setBusy(false); }
  }

  return <div>
    {(account.roleLevel === "ADMIN" || account.roleLevel === "R3") && <p className="hint-line"><strong>{account.roleLevel} · {ROLE_DEFINITIONS[account.roleLevel].name}</strong>: đang có toàn quyền nghiệp vụ ở mọi dự án. Các nhóm quyền bên dưới chỉ áp dụng khi tài khoản chuyển sang R2 hoặc R1. Cấp vai trò được đổi riêng trong mục Vai trò.</p>}
    <div className="permission-editor-role"><label className="labeled"><span>Nhóm quyền tại dự án này</span><select value={role} disabled={account.roleLevel === "ADMIN" || account.roleLevel === "R3"} onChange={event => setRole(event.target.value)}><option value="">{account.roleLevel === "ADMIN" || account.roleLevel === "R3" ? "Toàn quyền theo cấp vai trò" : "Không cấp quyền ở dự án này"}</option>{Object.entries(ROLES).map(([id,item]) => <option key={id} value={id}>{item.name}</option>)}</select></label><span className="hint-line">{account.roleLevel === "ADMIN" || account.roleLevel === "R3" ? "Không cần chọn nhóm quyền: cấp vai trò đã cho toàn quyền ở mọi dự án." : role ? `${ROLES[role]?.permissions.length || 0} quyền theo nhóm quyền · ${overrides} ngoại lệ` : "Tài khoản sẽ không truy cập được dự án này."}</span></div>
    {role ? <>
      <label className="labeled permission-editor-search"><span>Tìm quyền cần chỉnh</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Ví dụ: xuất, duyệt, công nợ…" /></label>
      <p className="hint-line">“Theo nhóm quyền” dùng quyền mặc định. “Từ chối” luôn ưu tiên hơn “Cho phép thêm”.</p>
      {groups.map(group => <details className="permission-editor-group" key={group} open={search ? true : undefined}><summary>{GROUPS[group] || group} <small>({filtered.filter(item => item.startsWith(`${group}.`)).length})</small></summary><div>{filtered.filter(item => item.startsWith(`${group}.`)).map(permission => <label className="permission-editor-row" key={permission}><span><strong>{permission}</strong><small>Nhóm quyền mặc định: {ROLES[role]?.permissions.includes(permission) ? "Cho phép" : "Không cấp"}</small></span><select aria-label={`Ngoại lệ ${permission}`} value={choices[permission] || "inherit"} onChange={event => setChoices(previous => ({ ...previous, [permission]: event.target.value as Choice }))}><option value="inherit">Theo nhóm quyền</option><option value="allow">Cho phép thêm</option><option value="deny">Từ chối</option></select></label>)}</div></details>)}
      {!filtered.length ? <EmptyState title="Không có quyền khớp từ khóa" hint="Thử từ khóa khác." /> : null}
    </> : null}
    <div className="permission-editor-save"><button type="button" className="primary" disabled={busy} onClick={() => void save()}>{busy ? "Đang lưu…" : "Lưu phân quyền"}</button>{account.active ? <a className="secondary" href={`/admin/permissions?user=${encodeURIComponent(account.id)}&project=${encodeURIComponent(projectId)}#access-matrix`}>Xem quyền hiệu lực</a> : <span className="hint-line">Tài khoản đang khóa; mở lại để kiểm tra quyền hiệu lực.</span>}</div>
    {error ? <p role="alert" className="error">{error}</p> : null}{notice ? <p role="status" className="info">{notice}</p> : null}
  </div>;
}
