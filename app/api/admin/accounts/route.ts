import { NextResponse } from "next/server";
import { getSession, isAdmin } from "@/lib/auth";
import { passwordAccount, replaceAccountPassword } from "@/lib/account-passwords";
import { configuredCredentials, hashPassword } from "@/lib/credentials";
import { supabaseAdmin } from "@/lib/db";
import { ACCOUNT_PATTERN, audiencesForGrants, changedGrants, managedCredential, roleAudience, validManagedProject, MANAGED_ROLES } from "@/lib/managed-accounts";
import { PROJECTS } from "@/lib/projects";
import { sameOriginRequest } from "@/lib/request-security";
import { isSystemAdmin } from "@/lib/role-levels";

type Input = { action?: string; id?: string; account?: string; name?: string; password?: string; role?: string; projectId?: string; active?: boolean; allow?: string[]; deny?: string[]; version?: string };
const accountPattern = ACCOUNT_PATTERN;

async function context(request: Request) {
  const actor = await getSession();
  if (!actor || !isAdmin(actor)) return { error: NextResponse.json({ error: "Không có quyền quản lý tài khoản." }, { status: 403 }) };
  if (!sameOriginRequest(request)) return { error: NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 }) };
  if (Number(request.headers.get("content-length") || 0) > 12000) return { error: NextResponse.json({ error: "Dữ liệu quá lớn." }, { status: 413 }) };
  const db = supabaseAdmin();
  if (!db) return { error: NextResponse.json({ error: "Chưa nối cơ sở dữ liệu." }, { status: 503 }) };
  return { actor, db };
}

async function audit(projectId: string, actor: { id: string; name: string }, title: string, detail: string) {
  await supabaseAdmin()?.from("hub_events").insert({ id: crypto.randomUUID(), project_id: projectId, module_id: "admin", at: new Date().toISOString(), actor_id: actor.id, name: actor.name, title, detail });
}

export async function POST(request: Request) {
  const ctx = await context(request);
  if (ctx.error) return ctx.error;
  const body = (await request.json().catch(() => null)) as Input | null;
  const account = String(body?.account || "").trim().toLowerCase();
  const name = String(body?.name || "").trim();
  const role = String(body?.role || "");
  const projectId = String(body?.projectId || "");
  if (!accountPattern.test(account) || name.length < 2 || name.length > 100 || /[\r\n]/.test(name) || !MANAGED_ROLES.some(item => item === role) || !validManagedProject(projectId) || typeof body?.password !== "string") return NextResponse.json({ error: "Kiểm tra lại tài khoản, tên, vai trò và dự án." }, { status: 400 });
  if (configuredCredentials().some(item => item.account === account || item.name.toLocaleLowerCase("vi") === name.toLocaleLowerCase("vi"))) return NextResponse.json({ error: "Tài khoản hoặc tên đã được dùng trong cấu hình cũ." }, { status: 409 });
  let passwordHash: string;
  try { passwordHash = await hashPassword(body.password); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Mật khẩu không hợp lệ." }, { status: 400 }); }
  const { error } = await ctx.db!.from("hub_managed_accounts").insert({
    id: `managed-${crypto.randomUUID()}`, account, name, password_hash: passwordHash, active: true,
    audiences: roleAudience(role), grants: [{ projectId, role }], created_by: ctx.actor!.id, updated_by: ctx.actor!.id,
  });
  if (error) return NextResponse.json({ error: error.code === "23505" ? "Tài khoản hoặc tên đã tồn tại." : "Không tạo được tài khoản." }, { status: error.code === "23505" ? 409 : 500 });
  await audit(projectId, ctx.actor!, "Tạo tài khoản", account);
  return NextResponse.json({ ok: true });
}

export async function PATCH(request: Request) {
  const ctx = await context(request);
  if (ctx.error) return ctx.error;
  const body = (await request.json().catch(() => null)) as Input | null;
  const id = String(body?.id || "");
  if (body?.action === "password") {
    if (!id || id.length > 200 || typeof body.password !== "string") return NextResponse.json({ error: "Kiểm tra lại tài khoản và mật khẩu mới." }, { status: 400 });
    const account = await passwordAccount(id);
    if (!account) return NextResponse.json({ error: "Không tìm thấy tài khoản dùng mật khẩu." }, { status: 404 });
    let hash: string;
    try { hash = await hashPassword(body.password); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Mật khẩu không hợp lệ." }, { status: 400 }); }
    const result = await replaceAccountPassword(account, hash, ctx.actor!.id);
    if (result !== "saved") return NextResponse.json({ error: "Không đặt lại được mật khẩu. Tải lại trang rồi thử lại." }, { status: result === "conflict" ? 409 : 503 });
    const target = account.credential;
    await audit(target.grants[0]?.projectId || PROJECTS[0].id, ctx.actor!, "Đặt lại mật khẩu", target.account);
    return NextResponse.json({ ok: true });
  }
  if (!/^managed-[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "Chỉ tài khoản tạo trên web mới sửa tại đây." }, { status: 400 });
  const current = await managedCredential("id", id);
  if (!current) return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
  let projectId = current.grants[0]?.projectId || PROJECTS[0].id;
  const previousMillis = Date.parse(current.updatedAt);
  const patch: Record<string, unknown> = { updated_at: new Date(Number.isFinite(previousMillis) ? Math.max(Date.now(), previousMillis + 1) : Date.now()).toISOString(), updated_by: ctx.actor!.id };
  let title: string;
  let auditDetail = current.account;
  if (body?.action === "active" && typeof body.active === "boolean") { patch.active = body.active; title = body.active ? "Mở tài khoản" : "Khóa tài khoản"; }
  else if (body?.action === "grant") {
    projectId = String(body.projectId || "");
    if (typeof body.version !== "string" || body.version !== current.updatedAt) return NextResponse.json({ error: "Quyền đã được thay đổi ở nơi khác. Tải lại trang rồi thử lại." }, { status: 409 });
    try {
      const grants = changedGrants(current.grants, projectId, String(body.role || ""), body.allow, body.deny);
      patch.grants = grants;
      patch.audiences = isSystemAdmin(current) ? ["*"] : audiencesForGrants(grants);
      const changed = grants.find(grant => grant.projectId === projectId);
      auditDetail = `${current.account} · ${projectId} · ${changed?.role || "gỡ dự án"} · cho phép: ${changed?.allow?.join(", ") || "—"} · từ chối: ${changed?.deny?.join(", ") || "—"}`;
    } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Quyền không hợp lệ." }, { status: 400 }); }
    title = "Cập nhật phân quyền";
  } else return NextResponse.json({ error: "Thao tác không hợp lệ." }, { status: 400 });
  let query = ctx.db!.from("hub_managed_accounts").update(patch).eq("id", id);
  if (body?.action === "grant") query = query.eq("updated_at", current.updatedAt);
  const { data, error } = await query.select("id").maybeSingle();
  if (error || !data) return NextResponse.json({ error: body?.action === "grant" && !error ? "Quyền đã được thay đổi ở nơi khác. Tải lại trang rồi thử lại." : "Không cập nhật được tài khoản." }, { status: body?.action === "grant" && !error ? 409 : 500 });
  await audit(projectId, ctx.actor!, title, auditDetail);
  return NextResponse.json({ ok: true });
}
