"use client";
import { hasFullBusinessAccess, roleLevelOf } from "@/lib/role-levels";
import { useMemo, useState } from "react";
import { FINANCE_CODES, TASK_CODES } from "@/lib/codes";
import { PERMISSIONS, ROLES, canAccessProject, codesFor, hasPermission } from "@/lib/permissions";
import { PROJECTS } from "@/lib/projects";
import type { HubUser } from "@/lib/types";

const RESOURCES: Record<string, string> = { report: "Báo cáo tháng", incident: "Báo cáo sự cố", patrol: "Quản trị tuần tra", field: "Hiện trường", issue: "Phiếu hiện trường", ticket: "CSKH", resident: "Cổng cư dân", finance: "Tài chính", debt: "Công nợ", budget: "Ngân sách", proposal: "Đề nghị", spend: "Chi tiêu", task: "Giao việc", totrinh: "Tờ trình" };
const ACTIONS: Record<string, string> = { read: "Xem", write: "Tạo / sửa", create: "Tạo", update: "Cập nhật", reply: "Trao đổi", submit: "Gửi", approve: "Phê duyệt", delete: "Xóa", lock: "Khóa kỳ", manage: "Quản lý", assign: "Phân công", configure: "Cấu hình", audit: "Nhật ký", export: "Xuất", close: "Đóng phiếu" };

export function PermissionMatrix({ users, initialUserId, initialProjectId }: { users: HubUser[]; initialUserId?: string; initialProjectId?: string }) {
  const [userId, setUserId] = useState(users.some(item => item.id === initialUserId) ? initialUserId! : users[0]?.id || "");
  const [projectId, setProjectId] = useState(PROJECTS.some(item => item.id === initialProjectId) ? initialProjectId! : PROJECTS[0].id);
  const [query, setQuery] = useState("");
  const [decision, setDecision] = useState("all");
  const [roleId, setRoleId] = useState("finance-editor");
  const user = users.find(item => item.id === userId);
  const grants = user?.grants.filter(grant => grant.projectId === projectId) ?? [];
  const rows = useMemo(() => PERMISSIONS.filter(permission => {
    const [resource, action] = permission.split(".");
    const allowed = !!user && hasPermission(user, projectId, permission);
    return (decision === "all" || allowed === (decision === "allow")) &&
      `${permission} ${RESOURCES[resource]} ${ACTIONS[action]}`.toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi"));
  }), [query, decision, user, projectId]);
  const allowedCount = user ? PERMISSIONS.filter(permission => hasPermission(user, projectId, permission)).length : 0;
  const codeRows = [...FINANCE_CODES, ...TASK_CODES];
  const held = new Set(user ? codesFor(user, projectId) : []);
  function reason(permission: string) {
    if (!user || !canAccessProject(user, projectId)) return "Chưa được cấp dự án";
    if (hasFullBusinessAccess(user)) return roleLevelOf(user) === "R3" ? "R3 · Toàn quyền nghiệp vụ" : "ADMIN · Quản trị hệ thống";
    if (grants.some(grant => grant.deny?.includes(permission))) return "Từ chối tường minh (deny)";
    if (grants.some(grant => grant.allow?.includes(permission))) return "Cấp bổ sung (allow)";
    const roles = grants.filter(grant => ROLES[grant.role]?.permissions.includes(permission));
    return roles.length ? roles.map(grant => ROLES[grant.role].name).join(", ") : "Không có quyền phù hợp";
  }
  return <div id="access-matrix" className="access-workspace">
    <div className="access-summary"><div><strong>{users.length}</strong><span>Tài khoản đang hoạt động</span></div><div><strong>{Object.keys(ROLES).length}</strong><span>Nhóm quyền mẫu</span></div><div><strong>{PERMISSIONS.length}</strong><span>Quyền hành động</span></div><div><strong>{allowedCount}</strong><span>Quyền cho phép tại dự án</span></div></div>
    <div className="access-note">Mã F và A–E gắn theo vai trò tại từng dự án. Tài khoản không có mã thì không làm được việc của mã đó. E2, E3, E4 chưa bật vì tài khoản Hub không sửa trong màn giao việc. F4 của quản lý dự án chỉ duyệt chi tiêu, không duyệt kế hoạch.</div>
    <div className="access-filters"><label>Tài khoản<select value={userId} onChange={event => setUserId(event.target.value)}>{users.map(item => <option key={item.id} value={item.id}>{item.name} · {item.account}</option>)}</select></label><label>Dự án<select value={projectId} onChange={event => setProjectId(event.target.value)}>{PROJECTS.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label>Tìm quyền<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Công nợ, phê duyệt, debt…" /></label></div>
    <p className="lede">{user ? `${user.name}: ${canAccessProject(user, projectId) ? "Có phạm vi dự án" : "Chưa có phạm vi dự án"}. Deny tường minh ưu tiên hơn allow trong quyền theo dự án.` : "Chưa có tài khoản hoạt động trong cấu hình. Xem hướng dẫn thiết lập ở tài liệu của dự án."}</p>
    <div className="access-results"><p role="status">{rows.length} / {PERMISSIONS.length} quyền</p><label className="labeled"><span>Kết quả</span><select value={decision} onChange={event => setDecision(event.target.value)}><option value="all">Tất cả</option><option value="allow">Cho phép</option><option value="deny">Từ chối</option></select></label></div>
    {rows.length ? <div className="access-table-wrap" tabIndex={0} role="region" aria-label="Bảng quyền có thể cuộn"><table className="access-table access-responsive-table"><caption>Quyền hiệu lực theo tài khoản và dự án đang chọn</caption><thead><tr><th scope="col">Tài nguyên</th><th scope="col">Hành động</th><th scope="col">Mã quyền</th><th scope="col">Kết quả</th><th scope="col">Nguồn quyết định</th></tr></thead><tbody>{rows.map(permission => { const [resource, action] = permission.split("."); const allowed = !!user && hasPermission(user, projectId, permission); return <tr key={permission}><td data-label="Tài nguyên">{RESOURCES[resource] || resource}</td><td data-label="Hành động">{ACTIONS[action] || action}</td><td data-label="Mã quyền"><code>{permission}</code></td><td data-label="Kết quả"><span className={`pill ${allowed ? "ok" : "access-deny"}`}>{allowed ? "Cho phép" : "Từ chối"}</span></td><td data-label="Nguồn quyết định">{reason(permission)}</td></tr>; })}</tbody></table></div> : <div className="panel empty-state"><h3>Không có quyền khớp bộ lọc</h3><button type="button" className="secondary" onClick={() => { setQuery(""); setDecision("all"); }}>Xóa bộ lọc</button></div>}
    <section className="access-role"><h2>Mã đang gắn</h2><p>{user ? `${held.size} mã tại dự án này.` : "Chưa chọn tài khoản."}</p><div className="access-table-wrap" tabIndex={0} role="region" aria-label="Mã quyền"><table className="access-table access-responsive-table"><caption>F1–F7 và A1–E4 của tài khoản đang chọn</caption><thead><tr><th scope="col">Mã</th><th scope="col">Nhóm</th><th scope="col">Việc được làm</th><th scope="col">Kết quả</th></tr></thead><tbody>{codeRows.map((row) => <tr key={row.code}><td data-label="Mã"><code>{row.code}</code></td><td data-label="Nhóm">{row.group}</td><td data-label="Việc được làm">{row.label}</td><td data-label="Kết quả"><span className={`pill ${held.has(row.code) ? "ok" : "access-deny"}`}>{held.has(row.code) ? "Đang bật" : "Chưa có"}</span></td></tr>)}</tbody></table></div></section>
    <section className="access-role"><h2>Tra cứu vai trò mẫu</h2><label>Vai trò<select value={roleId} onChange={event => setRoleId(event.target.value)}>{Object.entries(ROLES).map(([id, role]) => <option key={id} value={id}>{role.name}</option>)}</select></label><p>{ROLES[roleId].permissions.join(" · ")}</p></section>
  </div>;
}
