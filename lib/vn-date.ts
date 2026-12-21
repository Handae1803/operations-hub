const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const VN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

function parts(year: number, month: number, day: number) {
  if (year < 2000 || year > 2100) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { iso, day, month, year };
}

export function parseVnDate(input: string) {
  const match = VN.exec(input.trim());
  if (!match) return null;
  return parts(Number(match[3]), Number(match[2]), Number(match[1]))?.iso ?? null;
}

export function formatVnDate(iso: string) {
  const match = ISO.exec(iso);
  if (!match) return "";
  const parsed = parts(Number(match[1]), Number(match[2]), Number(match[3]));
  if (!parsed) return "";
  return `${String(parsed.day).padStart(2, "0")}/${String(parsed.month).padStart(2, "0")}/${parsed.year}`;
}

export function speakVnDate(iso: string) {
  const match = ISO.exec(iso);
  if (!match) return "";
  const parsed = parts(Number(match[1]), Number(match[2]), Number(match[3]));
  if (!parsed) return "";
  return `${parsed.day} tháng ${parsed.month} năm ${parsed.year}`;
}

export function maskVnDate(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  const chunks = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter((part) => part.length > 0);
  return chunks.join("/");
}

/** QA-16: one date-time format everywhere: "01/12/2026 07:17" (Vietnam time). */
export function formatVnDateTime(value: string | number | Date | null | undefined): string {
  if (value == null || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}
