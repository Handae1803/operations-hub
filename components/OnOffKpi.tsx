"use client";
// KPI tháng của Lịch ON/OFF (Memo mục 3 và 6.2): ba chỉ số, chỉ tiêu và các lượt bỏ sót / trễ.
import { useEffect, useState } from "react";
import { KPI_TARGETS, type OnOffKpi } from "@/lib/onoff-kpi";
import { VnMonthInput } from "./VnMonthInput";

const pct = (value: number | null) => value === null ? "–" : `${Math.round(value * 1000) / 10}%`;
const dmy = (date: string) => date.split("-").reverse().join("/");

function currentMonth() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
}

function Card({ title, value, target, detail, rule }: { title: string; value: number | null; target: number; detail: string; rule: string }) {
  const state = value === null ? "" : value >= target ? "is-ok" : "is-bad";
  return <article className={`onoff-kpi-card ${state}`}>
    <h3>{title}</h3>
    <p className="onoff-kpi-value">{pct(value)}</p>
    <p className="onoff-kpi-target">Chỉ tiêu ≥ {Math.round(target * 100)}%{value === null ? " · chưa có số liệu" : value >= target ? " · đạt" : " · chưa đạt"}</p>
    <p>{detail}</p>
    <small>{rule}</small>
  </article>;
}

export function KpiView({ projectId }: { projectId: string }) {
  const [month, setMonth] = useState(currentMonth);
  const [kpi, setKpi] = useState<OnOffKpi | null | undefined>(undefined);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setKpi(undefined); setError("");
    fetch(`/api/onoff/ops?project=${encodeURIComponent(projectId)}&kpi=${encodeURIComponent(month)}`, { cache: "no-store" })
      .then(async response => { const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.error || "Chưa tải được KPI."); if (alive) setKpi(body.kpi ?? null); })
      .catch(cause => { if (alive) setError(cause instanceof Error ? cause.message : "Chưa tải được KPI."); });
    return () => { alive = false; };
  }, [projectId, month]);
  return <section className="onoff-kpi">
    <div className="onoff-today-head">
      <div><h2>KPI tháng</h2><p>Tính theo Memo mục 3. Lượt chưa tới hạn cập nhật không tính là bỏ sót.</p></div>
      <label className="onoff-field"><span>Tháng</span><VnMonthInput value={month} max={currentMonth()} onChange={setMonth} /></label>
    </div>
    {error && <p className="onoff-message is-error" role="alert">{error}</p>}
    {kpi === undefined && !error && <p className="onoff-message" role="status">Đang tính KPI…</p>}
    {kpi === null && <div className="onoff-empty"><h3>Chưa có danh mục đang áp dụng</h3><p>KPI bắt đầu tính khi danh mục dự án đã được duyệt và đến ngày hiệu lực.</p></div>}
    {kpi && <>
      <div className="onoff-kpi-cards">
        <Card title="Tuân thủ tuần tra" value={kpi.rounds.rate} target={KPI_TARGETS.compliance}
          detail={`${kpi.rounds.onTime}/${kpi.rounds.required} lượt đúng giờ · ${kpi.rounds.late} trễ · ${kpi.rounds.missed} bỏ sót`}
          rule="Số lượt đúng giờ / số lượt bắt buộc trong tháng." />
        <Card title="Xử lý đúng hạn" value={kpi.repairs.rate} target={KPI_TARGETS.onTime}
          detail={`${kpi.repairs.completedOnTime}/${kpi.repairs.completed} phiếu xong đúng hạn · ${kpi.repairs.overdue} phiếu đang quá hạn`}
          rule="Phiếu xong đúng hạn / (phiếu đã xong + phiếu đang quá hạn)." />
        <Card title="Tự phát hiện" value={kpi.detection.rate} target={KPI_TARGETS.selfDetect}
          detail={`${kpi.detection.patrol} phiếu do tuần tra · ${kpi.detection.resident} cư dân phản ánh${kpi.detection.residentExcused ? ` (đã trừ ${kpi.detection.residentExcused} có giải trình được chấp nhận)` : ""}`}
          rule="Phiếu do tuần tra / (tuần tra + cư dân phản ánh không được chấp nhận giải trình)." />
      </div>
      <p className="onoff-message">Phiếu mới trong tháng: {kpi.faults.created} (A {kpi.faults.byPriority.A} · B {kpi.faults.byPriority.B} · C {kpi.faults.byPriority.C}) · đang mở: {kpi.faults.open}</p>
      {kpi.rounds.missedList.length > 0 && <div className="onoff-kpi-list">
        <h3>Lượt bỏ sót · {kpi.rounds.missedList.length}</h3>
        <ul>{kpi.rounds.missedList.map(slot => <li key={slot.date + slot.round}>{dmy(slot.date)} · {slot.round} · {slot.name}</li>)}</ul>
      </div>}
      {kpi.rounds.lateList.length > 0 && <div className="onoff-kpi-list">
        <h3>Lượt gửi trễ · {kpi.rounds.lateList.length}</h3>
        <ul>{kpi.rounds.lateList.map(slot => <li key={slot.date + slot.round}>{dmy(slot.date)} · {slot.round} · {slot.name}</li>)}</ul>
      </div>}
    </>}
  </section>;
}
