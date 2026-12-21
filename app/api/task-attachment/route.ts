import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { taskCall } from "@/lib/tasks";
import { supabaseAdmin } from "@/lib/db";
import { financeAttachmentType } from "@/lib/finance-attachment";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({error:"Chưa đăng nhập"}, {status:401});
  const form = await request.formData().catch(() => null);
  const project = String(form?.get("projectId") || "");
  const task = String(form?.get("taskId") || "");
  const file = form?.get("file");
  try {
    const bundle = await taskCall("getTaskBundle", [null,task], user,project) as {canChat:boolean};
    if (!bundle.canChat) return NextResponse.json({error:"Bạn không có quyền gửi tệp"}, {status:403});
    if (!(file instanceof File) || file.size < 1 || file.size > 5*1024*1024) return NextResponse.json({error:"Chọn tệp tối đa 5 MB"}, {status:400});
    const type = financeAttachmentType(file.name,file.type);
    if (!type) return NextResponse.json({error:"Chỉ nhận ảnh, PDF, Excel hoặc CSV"}, {status:400});
    const db = supabaseAdmin();
    if (!db) throw new Error();
    const key = ["task-chat",encodeURIComponent(project),encodeURIComponent(task),crypto.randomUUID()+"."+type.ext].join("/");
    const {error} = await db.storage.from("finance-attachments").upload(key,await file.arrayBuffer(),{contentType:type.mime,upsert:false});
    if (error) throw error;
    return NextResponse.json({key,name:file.name.slice(0,120)});
  } catch { return NextResponse.json({error:"Chưa tải được tệp. Kiểm tra quyền và thử lại."},{status:400}); }
}

export async function GET(request: Request) {
  const user=await getSession();
  if (!user) return NextResponse.json({error:"Chưa đăng nhập"},{status:401});
  const key=new URL(request.url).searchParams.get("key") || "";
  const parts=key.split("/");
  if (parts.length!==4 || parts[0]!=="task-chat" || !/^[a-f0-9-]{36}\.[a-z]+$/.test(parts[3])) return new Response("Tệp không hợp lệ",{status:400});
  try {
    await taskCall("getTaskBundle",[null,decodeURIComponent(parts[2])],user,decodeURIComponent(parts[1]));
    const db=supabaseAdmin();
    if (!db) throw new Error();
    const inline = new URL(request.url).searchParams.get("inline") === "1" && /\.(jpg|jpeg|png|webp)$/i.test(key);
    const {data,error}=await db.storage.from("finance-attachments").createSignedUrl(key,60,{download:!inline});
    if (error || !data) throw new Error();
    const response=NextResponse.redirect(data.signedUrl);
    response.headers.set("Cache-Control","private, no-store");
    return response;
  } catch { return new Response("Không có quyền mở tệp hoặc tệp không còn tồn tại",{status:403}); }
}
