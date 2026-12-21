import { m3Call } from "@/lib/m3";
import { getSession } from "@/lib/auth";
import { AccessDenied } from "@/lib/permissions";
import { timedJson } from "@/lib/api-timing";
import { DataLimitExceeded } from "@/lib/data-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const started = performance.now();
  const user = await getSession();
  if (!user) return timedJson({ success: false, error: "Chưa đăng nhập" }, 401, started, "m3");
  const body = (await request.json().catch(() => null)) as { fn?: string; args?: unknown[] } | null;
  const name = String(body?.fn || "");
  if (!name) return timedJson({ success: false, error: "Thiếu hàm" }, 400, started, "m3");
  try {
    return timedJson(await m3Call(name, Array.isArray(body?.args) ? body.args : [], user), 200, started, "m3");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không đọc được dữ liệu";
    const expected = error instanceof AccessDenied || error instanceof DataLimitExceeded;
    return timedJson({ success: false, error: expected ? message : "Không đọc được dữ liệu tài chính." }, error instanceof AccessDenied ? 403 : error instanceof DataLimitExceeded ? 422 : 500, started, "m3");
  }
}
