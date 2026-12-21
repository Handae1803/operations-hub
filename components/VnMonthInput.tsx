"use client";

// Ô chọn tháng tiếng Việt: thay <input type="month"> (trình duyệt hiện "December 2026" theo ngôn ngữ máy).
// Giá trị vẫn là "YYYY-MM" như input month cũ.
const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, "0"));

export function VnMonthInput({ value, onChange, min = "2020-01", max, ariaLabel = "Tháng" }: { value: string; onChange: (value: string) => void; min?: string; max?: string; ariaLabel?: string }) {
  const [year = "", month = ""] = /^\d{4}-\d{2}$/.test(value) ? value.split("-") : [];
  const now = new Date().getFullYear();
  const first = Math.max(Number(min.slice(0, 4)) || 2020, now - 6);
  const last = Math.min(max ? Number(max.slice(0, 4)) || now + 2 : now + 2, now + 2);
  const years: string[] = [];
  for (let y = first; y <= last; y += 1) years.push(String(y));
  if (year && !years.includes(year)) years.push(year);
  years.sort();
  const emit = (nextYear: string, nextMonth: string) => {
    if (!nextYear || !nextMonth) return;
    const next = `${nextYear}-${nextMonth}`;
    onChange(max && next > max ? max : next);
  };
  return (
    <span className="vn-month" role="group" aria-label={ariaLabel}>
      <select aria-label="Tháng" value={month} onChange={(event) => emit(year || String(now), event.target.value)}>
        {!month ? <option value="">Tháng</option> : null}
        {MONTHS.map((item) => <option key={item} value={item} disabled={Boolean(max && year && `${year}-${item}` > max)}>Tháng {Number(item)}</option>)}
      </select>
      <select aria-label="Năm" value={year} onChange={(event) => emit(event.target.value, month || "01")}>
        {!year ? <option value="">Năm</option> : null}
        {years.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
    </span>
  );
}
