import nodemailer from "nodemailer";

function mailSettings() {
  const user = process.env.HUB_GMAIL_USER?.trim();
  const pass = process.env.HUB_GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (user && /^[a-z0-9.+_-]+@gmail\.com$/i.test(user) && pass && /^[a-z0-9]{16}$/i.test(pass)) {
    return { provider: "gmail" as const, user, pass };
  }
  const key = process.env.HUB_RESEND_API_KEY?.trim();
  const from = process.env.HUB_FIRST_LOGIN_FROM?.trim();
  return key && from ? { provider: "resend" as const, key, from } : null;
}

export function firstLoginMailConfigured() {
  return mailSettings() !== null;
}

export async function deliverFirstLoginMail(to: string, text: string, id: string): Promise<boolean> {
  const settings = mailSettings();
  if (!settings) return false;
  const subject = "Xác nhận đăng nhập lần đầu · Demo Property Hub";
  if (settings.provider === "gmail") {
    const smtp = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true,
      auth: { user: settings.user, pass: settings.pass },
      connectionTimeout: 6000, greetingTimeout: 5000, socketTimeout: 8000,
      tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    });
    const response = await smtp.sendMail({ from: { name: "Demo Property Hub", address: settings.user }, to, subject, text });
    return response.accepted.length === 1;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${settings.key}`, "Content-Type": "application/json", "Idempotency-Key": `hub-first-login-${id}` },
    body: JSON.stringify({ from: settings.from, to: [to], subject, text }),
    signal: AbortSignal.timeout(8000),
  });
  return response.ok;
}
