import { timedJson } from "@/lib/api-timing";
import { getSession } from "@/lib/auth";
import { applyWork } from "@/lib/work";
import { AccessDenied } from "@/lib/permissions";
import { after } from "next/server";

export async function POST(request: Request) {
  const started = performance.now();
  const user = await getSession();
  if (!user) return timedJson({ error: "Chưa đăng nhập" }, 401, started, "work");
  const body = (await request.json().catch(() => null)) as {
    moduleId?: string;
    projectId?: string;
    action?: string;
    payload?: Record<string, unknown>;
  } | null;
  if (!body || typeof body.moduleId !== "string" || typeof body.action !== "string" || typeof body.projectId !== "string" || (body.payload !== undefined && (!body.payload || typeof body.payload !== "object" || Array.isArray(body.payload)))) return timedJson({ error: "Thiếu hoặc sai dữ liệu" }, 400, started, "work");
  try {
    const result = await applyWork(user, body.moduleId, body.projectId || "", body.action, body.payload || {});
    return timedJson(result, 200, started, "work");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không lưu được";
    return timedJson({ error: message }, error instanceof AccessDenied ? 403 : 400, started, "work");
  }
}
