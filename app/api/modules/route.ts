import { NextResponse } from "next/server";
import { getSession, isAdmin } from "@/lib/auth";
import { removeCustomModule, saveModule } from "@/lib/store";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as {
    id?: string;
    name?: string;
    subtitle?: string;
    group?: string;
    audience?: string;
    status?: string;
  } | null;
  try {
    const id = saveModule({
      id: body?.id,
      name: body?.name || "",
      subtitle: body?.subtitle || "",
      group: body?.group || "",
      audience: body?.audience || "",
      status: body?.status || "",
    });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không lưu được";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const user = await getSession();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  if (!body?.id) return NextResponse.json({ error: "Thiếu module" }, { status: 400 });
  removeCustomModule(body.id);
  return NextResponse.json({ ok: true });
}
