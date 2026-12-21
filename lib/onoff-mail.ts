// Gửi email tự động của Lịch ON/OFF: người nhận theo dự án, nhịp kiểm tra định kỳ, chống gửi trùng.
import nodemailer from "nodemailer";
import { supabaseAdmin } from "./db";
import { hasPermission, requireModule } from "./permissions";
import { PROJECTS } from "./projects";
import type { HubUser } from "./types";
import { isActive, type OnOffList } from "./onoff";
import { validateList } from "./onoff-shared";
import { OPEN_STATUSES, addDays, vnClock } from "./onoff-ops-shared";
import type { KpiRun } from "./onoff-kpi";
import { cleanRecipients, dueMails, type MailFault, type MailRecipients, type OutgoingMail } from "./onoff-mail-rules";

function db() { const client = supabaseAdmin(); if (!client) throw new Error("Chưa kết nối cơ sở dữ liệu."); return client; }
const EMPTY: MailRecipients = { bm: [], security: [], engineer: [], division: [] };
const MAX_ATTEMPTS = 3;

/** Cùng hộp thư gửi với email đăng nhập lần đầu: Gmail (mật khẩu ứng dụng) hoặc Resend. */
function mailSettings() {
  const user = process.env.HUB_GMAIL_USER?.trim();
  const pass = process.env.HUB_GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (user && /^[a-z0-9.+_-]+@gmail\.com$/i.test(user) && pass && /^[a-z0-9]{16}$/i.test(pass)) return { provider: "gmail" as const, user, pass };
  const key = process.env.HUB_RESEND_API_KEY?.trim();
  const from = process.env.HUB_FIRST_LOGIN_FROM?.trim();
  return key && from ? { provider: "resend" as const, key, from } : null;
}
export function onOffMailConfigured() { return mailSettings() !== null; }

type Sender = (mail: OutgoingMail) => Promise<boolean>;
function makeSender(): Sender | null {
  const settings = mailSettings();
  if (!settings) return null;
  if (settings.provider === "gmail") {
    const smtp = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true, pool: true, maxConnections: 2,
      auth: { user: settings.user, pass: settings.pass },
      connectionTimeout: 8000, greetingTimeout: 6000, socketTimeout: 15000,
      tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    });
    return async mail => (await smtp.sendMail({ from: { name: "Demo Property Hub", address: settings.user }, to: mail.to, cc: mail.cc.length ? mail.cc : undefined, subject: mail.subject, text: mail.text })).accepted.length > 0;
  }
  return async mail => (await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${settings.key}`, "Content-Type": "application/json", "Idempotency-Key": `hub-onoff-${mail.key}`.slice(0, 256) },
    body: JSON.stringify({ from: settings.from, to: mail.to, cc: mail.cc.length ? mail.cc : undefined, subject: mail.subject, text: mail.text }),
    signal: AbortSignal.timeout(10000),
  })).ok;
}

export function canEditRecipients(user: HubUser, project: string) {
  return hasPermission(user, project, "onoff.close") || hasPermission(user, project, "onoff.approve.division");
}

export async function readRecipients(user: HubUser, project: string) {
  requireModule(user, "onoff", project);
  const result = await db().from("hub_onoff_mail_recipients").select("bm,security,engineer,division,updated_at,updated_name").eq("project_id", project).maybeSingle();
  if (result.error) throw new Error("Chưa tải được danh sách nhận email.");
  const row = result.data;
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const log = await db().from("hub_onoff_mail_log").select("kind,subject,status,sent_at,updated_at").eq("project_id", project).gte("updated_at", since).order("updated_at", { ascending: false }).limit(30);
  return {
    recipients: row ? cleanRecipients(row) : EMPTY,
    updatedAt: row?.updated_at ? String(row.updated_at) : null, updatedName: row?.updated_name ? String(row.updated_name) : null,
    canEdit: canEditRecipients(user, project), configured: onOffMailConfigured(),
    log: (log.data || []) as { kind: string; subject: string; status: string; sent_at: string | null; updated_at: string }[],
  };
}

export async function saveRecipients(user: HubUser, project: string, input: unknown) {
  requireModule(user, "onoff", project);
  if (!canEditRecipients(user, project)) throw new Error("Chỉ Trưởng BQL, Kỹ sư trưởng hoặc Văn phòng Khối được sửa danh sách nhận email.");
  const clean = cleanRecipients(input);
  const result = await db().from("hub_onoff_mail_recipients").upsert({ project_id: project, ...clean, updated_at: new Date().toISOString(), updated_by: user.id, updated_name: user.name });
  if (result.error) throw new Error("Chưa lưu được danh sách nhận email.");
  return readRecipients(user, project);
}

/** Giữ chỗ một email trước khi gửi, để hai nhịp chạy cùng lúc không gửi trùng. Lỗi thì thử lại sau 10 phút, tối đa 3 lần. */
async function claim(project: string, mail: OutgoingMail) {
  const base = { project_id: project, kind: mail.kind, subject: mail.subject.slice(0, 300), recipients: [...mail.to, ...mail.cc], status: "sending", updated_at: new Date().toISOString() };
  const insert = await db().from("hub_onoff_mail_log").insert({ key: mail.key, attempts: 1, ...base });
  if (!insert.error) return true;
  if (insert.error.code !== "23505") return false;
  const old = await db().from("hub_onoff_mail_log").select("attempts").eq("key", mail.key).eq("status", "failed").lt("updated_at", new Date(Date.now() - 10 * 60000).toISOString()).maybeSingle();
  if (!old.data || Number(old.data.attempts) >= MAX_ATTEMPTS) return false;
  const retry = await db().from("hub_onoff_mail_log").update({ ...base, attempts: Number(old.data.attempts) + 1 }).eq("key", mail.key).eq("status", "failed").eq("attempts", old.data.attempts).select("key");
  return !retry.error && !!retry.data?.length;
}

const FAULT_COLUMNS = "id,fault_no,code,item_name,location,description,source,status,priority,detected_at,due_at,resolved_at,timing,explanation,explanation_accepted,created_name,updated_at";

export type TickResult = { project: string; sent: number; failed: number; skipped?: string }[];

/** Một nhịp kiểm tra: mọi dự án có danh mục đang áp dụng và có người nhận. */
export async function onOffMailTick(now = new Date(), budgetMs = 45000): Promise<TickResult> {
  const send = makeSender();
  if (!send) return [{ project: "*", sent: 0, failed: 0, skipped: "Chưa cấu hình hộp thư gửi." }];
  const started = Date.now();
  const out: TickResult = [];
  const today = vnClock(now).date;
  const since = `${addDays(today.slice(0, 7) + "-01", -1).slice(0, 7)}-01`; // đầu tháng trước
  const sinceIso = new Date(`${since}T00:00:00+07:00`).toISOString();
  const lists = await db().from("hub_onoff_lists").select("project_id,id,version,status,data,effective_from,timer_confirmed_at").eq("status", "approved").order("version", { ascending: false }).limit(200);
  if (lists.error) throw new Error("Chưa tải được danh mục ON/OFF.");
  const recipients = await db().from("hub_onoff_mail_recipients").select("project_id,bm,security,engineer,division");
  if (recipients.error) throw new Error("Chưa tải được danh sách nhận email.");
  for (const project of PROJECTS) {
    const row = (lists.data || []).find(list => list.project_id === project.id && isActive(list as unknown as OnOffList));
    const who = (recipients.data || []).find(item => item.project_id === project.id);
    if (!row || !who) continue;
    if (Date.now() - started > budgetMs) { out.push({ project: project.id, sent: 0, failed: 0, skipped: "Hết thời gian nhịp này." }); continue; }
    const [runs, faults, log] = await Promise.all([
      db().from("hub_onoff_runs").select("round_id,run_date,timing,backfill,backfill_confirmed_at").eq("project_id", project.id).gte("run_date", since).limit(5000),
      db().from("hub_onoff_faults").select(FAULT_COLUMNS).eq("project_id", project.id).or(`status.in.(${[...OPEN_STATUSES, "resolved"].join(",")}),updated_at.gte.${sinceIso}`).limit(5000),
      db().from("hub_onoff_mail_log").select("key,status,attempts").eq("project_id", project.id).gte("updated_at", new Date(now.getTime() - 70 * 86400000).toISOString()).limit(20000),
    ]);
    if (runs.error || faults.error || log.error) { out.push({ project: project.id, sent: 0, failed: 0, skipped: "Chưa tải được dữ liệu." }); continue; }
    // Email đang chờ thử lại vẫn đi qua claim(); chỉ bỏ hẳn email đã gửi hoặc đã hết lượt thử.
    const sent = new Set((log.data || []).filter(item => item.status !== "failed" || Number(item.attempts) >= MAX_ATTEMPTS).map(item => String(item.key)));
    const mails = dueMails({
      project: project.id, projectName: project.name, list: validateList(row.data), effectiveFrom: String(row.effective_from),
      runs: (runs.data || []) as KpiRun[], faults: (faults.data || []) as MailFault[], recipients: cleanRecipients(who), sent, now,
    });
    let ok = 0, failed = 0;
    for (const mail of mails.slice(0, 40)) {
      if (Date.now() - started > budgetMs) break;
      if (!(await claim(project.id, mail))) continue;
      let delivered = false, error = "";
      try { delivered = await send(mail); } catch (cause) { error = cause instanceof Error ? cause.message.slice(0, 300) : "Lỗi gửi"; }
      await db().from("hub_onoff_mail_log").update({ status: delivered ? "sent" : "failed", sent_at: delivered ? new Date().toISOString() : null, last_error: delivered ? null : error || "Máy chủ thư không nhận.", updated_at: new Date().toISOString() }).eq("key", mail.key);
      if (delivered) ok++; else failed++;
    }
    out.push({ project: project.id, sent: ok, failed });
  }
  return out;
}
