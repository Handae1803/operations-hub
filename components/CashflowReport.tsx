"use client";

import { useEffect, useRef, useState } from "react";
import type { CashflowStatementRow } from "@/lib/cashflow-report";
import { VnMonthInput } from "./VnMonthInput";

type Payload = {
  project: string;
  code: string;
  months: { label: string; year: string; hasBudget: boolean }[];
  rows: CashflowStatementRow[];
  net: Array<number | null>;
  netForecast?: Array<number | null>;
  hasForecast?: boolean;
  error?: string;
};

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
function money(value: number | null | undefined) {
  if (value == null) return "—";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.round(value));
}
function visibleRows(rows: CashflowStatementRow[], hideEmpty: boolean) {
  if (!hideEmpty) return rows;
  const keep = new Set<number>();
  rows.forEach((row, index) => {
    if (row.role === "calc") keep.add(index);
    const hasBudget = row.values.some((value) => value != null && value !== 0);
    const hasForecast = (row.forecast || []).some((value) => value != null && value !== 0);
    if (row.role === "line" && (hasBudget || hasForecast)) keep.add(index);
  });
  rows.forEach((row, index) => {
    if (!keep.has(index) || row.role === "calc") return;
    for (let cursor = index - 1; cursor >= 0; cursor--) {
      if (rows[cursor].depth < row.depth) {
        keep.add(cursor);
        if (rows[cursor].depth === 0) break;
      }
    }
  });
  return rows.filter((_, index) => keep.has(index));
}

export function CashflowReport({ projectId }: { projectId: string }) {
  const [from, setFrom] = useState(currentMonth);
  const [months, setMonths] = useState("3");
  const [hideEmpty, setHideEmpty] = useState(true);
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const ready = /^\d{4}-\d{2}$/.test(from);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    fetch(`/api/finance/cashflow-report?project=${encodeURIComponent(projectId)}&from=${from}&months=${months}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => ({})) as Payload;
        if (!response.ok) throw new Error(body.error || "Không tải được báo cáo.");
        setData(body);
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setData(null);
        setError(reason instanceof Error ? reason.message : "Không tải được báo cáo.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [projectId, from, months, ready, reloadKey]);

  async function uploadForecast(file: File) {
    setUploading(true);
    setNotice("");
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch(`/api/finance/cashflow-forecast?project=${encodeURIComponent(projectId)}`, { method: "POST", body, credentials: "same-origin" });
      const payload = await response.json().catch(() => ({})) as { error?: string; codes?: number; cells?: number; labels?: string[] };
      if (!response.ok) throw new Error(payload.error || "Không nạp được file.");
      setNotice(`Đã nạp ${payload.cells || 0} ô dự kiến (${payload.codes || 0} mã) cho ${(payload.labels || []).join(", ")}.`);
      setReloadKey((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không nạp được file.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const download = ready ? `/api/finance/cashflow-template?project=${encodeURIComponent(projectId)}&from=${encodeURIComponent(from)}&months=${encodeURIComponent(months)}` : "";
  const rows = data ? visibleRows(data.rows, hideEmpty) : [];
  const missingYears = [...new Set((data?.months || []).filter((month) => !month.hasBudget).map((month) => month.year))];
  const showForecast = !!data?.hasForecast;

  return (
    <section className="cashflow-report" aria-labelledby="cashflow-title">
      <header className="cf-head">
        <div>
          <h2 id="cashflow-title">Dòng tiền</h2>
          <p data-tour="cashflow-job">Tải mẫu → điền ô vàng → Nạp file đã điền. Cột Lệch NS−DK khác tab Chênh lệch.</p>
        </div>
      </header>
      <details className="cf-purpose">
        <summary>Cách đọc số</summary>
        <div className="cf-purpose-grid">
          <article>
            <strong>Tiền mặt</strong>
            <p>Dòng G là thu trừ chi theo ngân sách / dự kiến vận hành. Thẻ tháng đỏ = âm.</p>
          </article>
          <article>
            <strong>Ngân sách · Dự kiến · Lệch NS−DK</strong>
            <p>Dự kiến là số kế hoạch trên Excel, không phải thực thu/thực chi đã ghi sổ. Lệch NS−DK = ngân sách tháng − dự kiến. Tab Chênh lệch = ngân sách − chi đã duyệt.</p>
          </article>
        </div>
      </details>
      <form className="cf-toolbar" onSubmit={(event) => event.preventDefault()} data-tour="cashflow-toolbar">
        <label>Từ tháng<VnMonthInput value={from} min="2020-01" onChange={setFrom} ariaLabel="Từ tháng" /></label>
        <label>Số tháng<select value={months} onChange={(event) => setMonths(event.target.value)}>{[1, 2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
        <label className="cf-check"><input type="checkbox" checked={hideEmpty} onChange={(event) => setHideEmpty(event.target.checked)} />Ẩn dòng không có số</label>
        {download ? <a className="cf-download" href={download} data-tour="cashflow-template" title="Mẫu Excel dự thu / dự chi (ô vàng = dự kiến). Không phải mẫu nhập ngân sách.">Tải mẫu dự thu / dự chi</a> : null}
        <label className={`cf-download cf-upload${uploading ? " is-busy" : ""}`} data-tour="cashflow-upload" title="Nạp file Excel đã điền. Các tháng trên file ghi đè số dự kiến cũ.">
          {uploading ? "Đang nạp…" : "Nạp file đã điền"}
          <input ref={fileInput} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden disabled={uploading} onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadForecast(file);
          }} />
        </label>
        <button type="button" className="cf-download cf-secondary" onClick={() => window.print()}>In báo cáo</button>
      </form>
      {missingYears.length ? <p className="cf-note">Chưa có ngân sách đã duyệt cho năm {missingYears.join(", ")}. Những tháng đó không hiện số 0, vì 0 dễ bị hiểu là tháng đã cân bằng.</p> : null}
      {notice ? <p className="cf-note" role="status">{notice}</p> : null}
      {error ? <p className="cf-error" role="alert">{error}</p> : null}
      {loading && !data ? <p className="cf-note">Đang tải báo cáo…</p> : null}
      {data ? (
        <>
          <div className="cf-cards">
            {data.months.map((month, index) => {
              const value = data.net[index];
              const forecast = data.netForecast?.[index];
              const negative = value != null && value < 0;
              const forecastNeg = forecast != null && forecast < 0;
              return (
                <article key={month.label} className={negative || forecastNeg ? "cf-card is-neg" : "cf-card"}>
                  <span>{month.label}</span>
                  <strong>{value == null ? "Chưa có ngân sách" : money(value)}</strong>
                  <em>{value == null ? "Năm này chưa được duyệt" : negative ? "Âm theo ngân sách đã duyệt" : value > 0 ? "Dương theo ngân sách đã duyệt" : "Cân bằng theo ngân sách đã duyệt"}</em>
                  <small>{showForecast ? (forecast == null ? "Chưa có dự kiến tháng này" : `Dự kiến: ${money(forecast)}${forecastNeg ? " — âm" : ""}`) : "Chưa nạp file dự kiến"}</small>
                </article>
              );
            })}
          </div>
          <div className="cf-table-wrap">
            <table className={`cf-table${showForecast ? " has-forecast" : ""}`}>
              <thead>
                <tr>
                  <th scope="col" rowSpan={showForecast ? 2 : 1}>Khoản mục</th>
                  {data.months.map((month) => (
                    <th key={month.label} scope="col" colSpan={showForecast ? 3 : 1}>{month.label}{showForecast ? null : <small>Ngân sách</small>}</th>
                  ))}
                  <th scope="col" colSpan={showForecast ? 3 : 1}>Tổng{showForecast ? null : <small>Ngân sách</small>}</th>
                </tr>
                {showForecast ? (
                  <tr>
                    {data.months.flatMap((month) => [
                      <th key={`${month.label}-ns`} scope="col" title="Ngân sách">Ngân sách</th>,
                      <th key={`${month.label}-dk`} scope="col">Dự kiến</th>,
                      <th key={`${month.label}-lech`} scope="col" title="Ngân sách tháng trừ dự kiến (không phải tab Chênh lệch)">Lệch NS−DK</th>,
                    ])}
                    <th scope="col" title="Ngân sách">Ngân sách</th>
                    <th scope="col" title="Số kế hoạch từ Excel, không phải thực thu/thực chi">Dự kiến</th>
                    <th scope="col" title="Ngân sách tháng trừ dự kiến (không phải tab Chênh lệch)">Lệch NS−DK</th>
                  </tr>
                ) : null}
              </thead>
              <tbody>
                {rows.map((row) => {
                  const total = row.values.every((value) => value == null) ? null : row.values.reduce<number>((sum, value) => sum + (value || 0), 0);
                  const totalForecast = !showForecast || row.forecast.every((value) => value == null) ? null : row.forecast.reduce<number>((sum, value) => sum + (value || 0), 0);
                  const totalVariance = total == null || totalForecast == null ? null : total - totalForecast;
                  const className = row.id === "G" ? "cf-g" : row.role === "calc" ? "cf-calc" : row.role === "section" ? "cf-section" : row.reference ? "cf-memo" : row.role === "group" ? "cf-group" : "";
                  return (
                    <tr key={row.id} className={className}>
                      <th scope="row" style={{ paddingLeft: 12 + row.depth * 16 }}>
                        <span className="cf-id">{row.id}</span>{row.label}
                        {row.role === "section" || row.role === "calc" ? <small className="cf-en">{row.labelEn}</small> : null}
                        {row.reference ? <small className="cf-tag">Tham khảo</small> : null}
                      </th>
                      {row.values.map((value, index) => {
                        const forecast = row.forecast?.[index] ?? null;
                        const variance = row.variance?.[index] ?? null;
                        if (!showForecast) {
                          return <td key={data.months[index].label} className={value != null && value < 0 ? "cf-num cf-neg" : "cf-num"}>{money(value)}</td>;
                        }
                        return [
                          <td key={`${data.months[index].label}-ns`} className={value != null && value < 0 ? "cf-num cf-neg" : "cf-num"}>{money(value)}</td>,
                          <td key={`${data.months[index].label}-dk`} className={forecast != null && forecast < 0 ? "cf-num cf-neg" : "cf-num"}>{money(forecast)}</td>,
                          <td key={`${data.months[index].label}-lech`} className={variance != null && variance < 0 ? "cf-num cf-neg" : "cf-num"}>{money(variance)}</td>,
                        ];
                      })}
                      {showForecast ? (
                        <>
                          <td className={total != null && total < 0 ? "cf-num cf-neg" : "cf-num"}>{money(total)}</td>
                          <td className={totalForecast != null && totalForecast < 0 ? "cf-num cf-neg" : "cf-num"}>{money(totalForecast)}</td>
                          <td className={totalVariance != null && totalVariance < 0 ? "cf-num cf-neg" : "cf-num"}>{money(totalVariance)}</td>
                        </>
                      ) : (
                        <td className={total != null && total < 0 ? "cf-num cf-neg" : "cf-num"}>{money(total)}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
