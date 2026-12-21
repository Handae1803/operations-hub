import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { onOffMailTick } from "@/lib/onoff-mail";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Nhịp gửi email ON/OFF. Chỉ pg_cron của database gọi, kèm khóa ONOFF_NOTIFY_SECRET. */
function authorized(request: Request) {
  const secret = process.env.ONOFF_NOTIFY_SECRET || "";
  const given = request.headers.get("authorization") || "";
  if (secret.length < 32) return false;
  const expected = Buffer.from(`Bearer ${secret}`), actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Không có quyền." }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, result: await onOffMailTick() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("onoff-mail tick", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Lỗi nhịp gửi email." }, { status: 500 });
  }
}
