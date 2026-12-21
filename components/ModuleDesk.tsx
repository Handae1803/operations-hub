"use client";

import { ModuleHeader } from "@/components/ModuleHeader";
import { formatVnDateTime } from "@/lib/vn-date";
import { setUnsaved } from "@/lib/unsaved";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { deliverScan, flushQueuedScans, listQueuedScans, removeQueuedScan, saveQueuedScan, type QueuedScan } from "@/lib/field-queue";
import { PHOTO_LIMIT, imageKind } from "@/lib/field-photo";
import { PHOTO_MAX_GAP_MIN } from "@/lib/photo-exif";
import { preparePhoto } from "@/lib/photo-prepare";
import { formatVnDate, maskVnDate, parseVnDate, speakVnDate } from "@/lib/vn-date";
import { CodeList, ModuleShell } from "@/components/ModuleShell";
import { PatrolQrScanner } from "@/components/PatrolQrScanner";
import { Icon, moduleIcon } from "@/components/icons";
import { ModuleWorkspace } from "@/components/ModuleWorkspace";
import type { ModuleGroupId, HubModule } from "@/lib/types";
import type { ResidentUnit } from "@/lib/resident-units";
import { patrolQrPath } from "@/lib/patrol-qr";
import { hasShiftHours, isValidScan, resolveShift, SCAN_FLAG_LABELS } from "@/lib/patrol-time";
import { patrolCoverage, type CoveragePoint } from "@/lib/patrol-coverage";
import type { PatrolSnapshot } from "@/lib/patrol-close";
import QRCode from "qrcode";
import { parseTicketSla, ticketAttention } from "@/lib/ticket-sla";
import { readTicketDraft, removeTicketDraft, ticketDraftKey, writeTicketDraft } from "@/lib/ticket-draft";
import { readReportDraft, removeReportDraft, reportDraftKey, writeReportDraft } from "@/lib/report-draft";
import { VnMonthInput } from "./VnMonthInput";
import {
  ISSUE_SEVERITIES,
  ISSUE_TYPES,
  REPORT_SECTIONS,
  type PatrolAlert,
  type Budget,
  type Debt,
  type DebtMonth,
  type DeskData,
  type FieldIssue,
  type GroupRow,
  type OpsLine,
  type Point,
  type Proposal,
  type Report,
  type RosterRow,
  type RouteRow,
  type Scan,
  type SettingRow,
  type ShiftRow,
  type Spend,
  type TaskItem,
  type Ticket,
} from "@/lib/work-shared";

const COLOR: Record<ModuleGroupId, string> = {
  report: "var(--pri)",
  patrol: "var(--pri)",
  cs: "var(--pri)",
  finance: "var(--pri)",
  internal: "var(--pri)",
};

const KNOWN = new Set(["bmb", "patrol-admin", "patrol-field", "cs-admin", "cs-resident", "finance", "tasks"]);

function money(value: number | null) {
  if (value === null) return "—";
  return new Intl.NumberFormat("vi-VN").format(value);
}

function sum(values: Array<number | null>) {
  const nums = values.filter((value): value is number => typeof value === "number");
  if (!nums.length) return null;
  return nums.reduce((total, value) => total + value, 0);
}

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function showVnDate(value: string) {
  return formatVnDate(value) || value;
}

function VnDateControl({ value, onChange, onReady, required, ariaLabel = "Ngày nghiệp vụ, ngày/tháng/năm" }: { value: string; onChange: (iso: string) => void; onReady?: (ready: boolean) => void; required?: boolean; ariaLabel?: string }) {
  const [text, setText] = useState(() => formatVnDate(value));
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => (value || today()).slice(0, 7));
  const spoken = speakVnDate(parseVnDate(text) ?? "");
  const [yearText, monthText] = cursor.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const first = new Date(year, month - 1, 1);
  const days = Number.isFinite(first.getTime()) ? new Date(year, month, 0).getDate() : 0;
  const lead = Number.isFinite(first.getTime()) ? (first.getDay() + 6) % 7 : 0;
  function pick(day: number) {
    const iso = `${cursor}-${String(day).padStart(2, "0")}`;
    const label = formatVnDate(iso);
    if (!label) return;
    setText(label);
    onChange(iso);
    onReady?.(true);
    setOpen(false);
  }
  function move(step: number) {
    const next = new Date(year, month - 1 + step, 1);
    setCursor(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`);
  }
  return (
    <span className="vn-date">
      <input
        value={text}
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/yyyy"
        aria-label={ariaLabel}
        required={required}
        spellCheck={false}
        onChange={(event) => {
          const next = maskVnDate(event.target.value);
          setText(next);
          const iso = parseVnDate(next);
          onReady?.(Boolean(iso));
          if (iso) onChange(iso);
        }}
        onBlur={() => {
          const iso = parseVnDate(text);
          if (iso) {
            onChange(iso);
            setText(formatVnDate(iso));
            onReady?.(true);
            return;
          }
          setText(formatVnDate(value));
          onReady?.(Boolean(parseVnDate(formatVnDate(value))));
        }}
      />
      <button type="button" className="secondary vn-date-open" aria-expanded={open} onClick={() => { setCursor((parseVnDate(text) || value || today()).slice(0, 7)); setOpen((value) => !value); }}>Chọn ngày</button>
      {open ? <span className="vn-cal" role="dialog" aria-label="Chọn ngày">
        <span className="vn-cal-bar"><button type="button" onClick={() => move(-1)} aria-label="Tháng trước">‹</button><b>{String(month).padStart(2, "0")}/{year}</b><button type="button" onClick={() => move(1)} aria-label="Tháng sau">›</button></span>
        {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((name) => <span key={name}>{name}</span>)}
        {Array.from({ length: lead }, (_, index) => <span key={`pad-${index}`} />)}
        {Array.from({ length: days }, (_, index) => <button type="button" key={index + 1} onClick={() => pick(index + 1)}>{index + 1}</button>)}
      </span> : null}
      <span className="date-readout">{spoken || "Viết theo ngày/tháng/năm"}</span>
    </span>
  );
}

function thisMonth() {
  return today().slice(0, 7);
}

export function ModuleDesk({
  moduleItem,
  projectId,
  projectName,
  userId,
  userName,
  data,
  residentUnits = [],
  canManageTickets = false,
  canManualScan = false,
  scanOnly = false,
  fromQrLink = false,
  canClosePatrol = false,
  patrolSnapshots = [],
  patrolAlerts = [],
  initialTab = "",
  initialMonth = "",
  initialFilters = { status: "", priority: "", attention: "", category: "", q: "" },
}: {
  moduleItem: HubModule;
  projectId: string;
  projectName: string;
  userId: string;
  userName: string;
  data: DeskData;
  residentUnits?: ResidentUnit[];
  canManageTickets?: boolean;
  canManualScan?: boolean;
  scanOnly?: boolean;
  fromQrLink?: boolean;
  canClosePatrol?: boolean;
  patrolSnapshots?: PatrolSnapshot[];
  patrolAlerts?: PatrolAlert[];
  initialTab?: string;
  initialMonth?: string;
  initialFilters?: { status: string; priority: string; attention: string; category: string; q: string };
}) {
  if (!KNOWN.has(moduleItem.id)) {
    return <ModuleWorkspace moduleItem={moduleItem} projectName={projectName} />;
  }
  const shared = { moduleId: moduleItem.id, projectId, projectName, userId, userName, color: COLOR[moduleItem.group], data, residentUnits, canManageTickets, canManualScan, scanOnly, fromQrLink, canClosePatrol, patrolSnapshots, patrolAlerts, initialTab, initialMonth, initialFilters };
  const screen = moduleItem.id === "bmb" ? <Reports {...shared} />
    : moduleItem.id === "patrol-admin" ? <PatrolAdmin {...shared} />
    : moduleItem.id === "patrol-field" ? <PatrolField {...shared} />
    : moduleItem.id === "cs-admin" ? <CsAdmin {...shared} />
    : moduleItem.id === "cs-resident" ? <CsResident {...shared} />
    : moduleItem.id === "finance" ? <Finance {...shared} /> : <Tasks {...shared} />;
  return <><ModuleHeader moduleItem={moduleItem} projectName={projectName} projectId={projectId} />{screen}</>;
}

type Act = (action: string, payload: Record<string, unknown>) => Promise<unknown>;

type Shared = {
  moduleId: string;
  projectId: string;
  projectName: string;
  userId: string;
  userName: string;
  color: string;
  data: DeskData;
  residentUnits: ResidentUnit[];
  canManageTickets: boolean;
  canManualScan: boolean;
  scanOnly: boolean;
  fromQrLink: boolean;
  canClosePatrol: boolean;
  patrolSnapshots: PatrolSnapshot[];
  patrolAlerts: PatrolAlert[];
  initialTab: string;
  initialMonth: string;
  initialFilters: { status: string; priority: string; attention: string; category: string; q: string };
};

function useAct(moduleId: string, projectId: string) {
  const router = useRouter();
  const lock = useRef(false);
  const retrySubmission = useRef<{ key: string; id: string } | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!info) return;
    const timer = window.setTimeout(() => setInfo(""), 6000);
    return () => window.clearTimeout(timer);
  }, [info]);

  async function act(action: string, payload: Record<string, unknown>) {
    if (lock.current) return null;
    lock.current = true;
    setPending(true);
    setError("");
    setInfo("");
    try {
      const key = `${action}:${JSON.stringify(payload)}`;
      if (!retrySubmission.current || retrySubmission.current.key !== key) retrySubmission.current = { key, id: crypto.randomUUID() };
      const response = await fetch("/api/work", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ moduleId, projectId, action, payload: { submissionId: retrySubmission.current.id, ...payload } }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; duplicate?: boolean; alreadyClosed?: boolean } | null;
      if (!response.ok) {
        setError(body?.error || "Không lưu được. Hãy thử lại.");
        return null;
      }
      retrySubmission.current = null;
      setInfo(body?.duplicate ? "Lần gửi trước đã được lưu. Không tạo thêm dòng." : body?.alreadyClosed ? "Ca này đã chốt trước đó." : "Đã lưu thay đổi.");
      router.refresh();
      return body;
    } catch {
      setError("Không kết nối được máy chủ. Nội dung vẫn ở đây; hãy thử gửi lại.");
      return null;
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return { act, error, info, pending };
}

function Banner(_props: { shared: Shared; title: string }) {
  return null;
}

function Tabs({ value, options, onChange }: { value: string; options: { id: string; label: string }[]; onChange: (id: string) => void }) {
  return (
    <><label className="mobile-tab-picker"><span>Chức năng</span><select aria-label="Chọn chức năng" value={value} onChange={(event) => onChange(event.target.value)}>{options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label><div className="tabs module-desk-tabs">
      {options.map((option) => (
        <button key={option.id} type="button" className={value === option.id ? "on" : ""} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </div></>
  );
}

function Notice({ error, info }: { error: string; info: string }) {
  return (
    <>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {info ? <p className="info" role="status">{info}</p> : null}
    </>
  );
}

function EmptyNote({ title, hint, action }: { title: string; hint?: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      {hint ? <p>{hint}</p> : null}
      {action ? <button type="button" className="secondary empty-state-action" onClick={action.onClick}>{action.label}</button> : null}
    </div>
  );
}

function RowList<T extends { id: string }>({
  rows,
  empty,
  hint,
  title,
  meta,
  onRemove,
  removable,
}: {
  rows: T[];
  empty: string;
  hint?: string;
  title: (row: T) => string;
  meta: (row: T) => string;
  onRemove?: (id: string) => void;
  removable?: (row: T) => boolean;
}) {
  if (rows.length === 0) return <EmptyNote title={empty.replace(/\.$/, "")} hint={hint} />;
  return (
    <div className="sheet">
      {rows.map((row) => (
        <div key={row.id} className="it static">
          <span className="t">
            <b>{title(row)}</b>
            <small>{meta(row) || "Chưa có thêm thông tin"}</small>
          </span>
          {onRemove && (removable ? removable(row) : true) ? (
            <button className="danger slim" type="button" onClick={() => onRemove(row.id)}>
              Gỡ
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function ShiftPane({ rows, act, pending }: { rows: ShiftRow[]; act: Act; pending: boolean }) {
  const [editId, setEditId] = useState("");
  const [name, setName] = useState("");
  const [startLabel, setStartLabel] = useState("");
  const [endLabel, setEndLabel] = useState("");
  const [roundMinutes, setRoundMinutes] = useState("");
  const [note, setNote] = useState("");
  function reset() { setEditId(""); setName(""); setStartLabel(""); setEndLabel(""); setRoundMinutes(""); setNote(""); }
  function edit(row: ShiftRow) {
    setEditId(row.id); setName(row.name); setStartLabel(row.startLabel); setEndLabel(row.endLabel);
    setRoundMinutes(row.roundMinutes ? String(row.roundMinutes) : ""); setNote(row.note);
  }
  const missingHours = rows.filter(row => !hasShiftHours(row));
  return (
    <section className="panel pad">
      <h2>Ca</h2>
      <p className="hint-line">Có giờ ca thì hệ thống tự tính ngày, đánh dấu lượt quét ngoài giờ và tự chốt ca 2 giờ sau khi hết ca. Có “phút/vòng” thì quản lý được cảnh báo khi vòng còn điểm chưa quét.</p>
      {missingHours.length ? <p className="scan-callout" role="status">Chưa đặt giờ: {missingHours.map(row => row.name).join(", ")}.</p> : null}
      <div className="sheet">
        {rows.length === 0 ? <EmptyNote title="Chưa có ca làm việc" /> : rows.map(row => (
          <div key={row.id} className={`it static${editId === row.id ? " on" : ""}`}>
            <span className="t">
              <b>{row.name}</b>
              <small>{[hasShiftHours(row) ? `${row.startLabel}–${row.endLabel}` : "Chưa đặt giờ", row.roundMinutes ? `cảnh báo mỗi ${row.roundMinutes} phút` : hasShiftHours(row) ? "không cảnh báo vòng" : "", row.note].filter(Boolean).join(" · ")}</small>
            </span>
            <button className="secondary slim" type="button" onClick={() => { edit(row); window.setTimeout(() => document.getElementById("shift-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); }}>Sửa</button>
            {row.code !== "sang" && row.code !== "dem" ? <button className="danger slim" type="button" onClick={() => void act("shift.remove", { id: row.id })}>Gỡ</button> : null}
          </div>
        ))}
      </div>
      <h3 id="shift-form">{editId ? `Sửa ${name}` : "Thêm ca"}</h3>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("shift.save", { id: editId || undefined, name, startLabel, endLabel, roundMinutes, note }).then((result) => {
            if (result) reset();
          });
        }}
      >
        <label className="labeled">
          <span>Tên ca</span>
          <input value={name} onChange={(event) => setName(event.target.value)} required disabled={Boolean(editId)} />
        </label>
        <label className="labeled">
          <span>Giờ bắt đầu</span>
          <input type="time" value={startLabel} onChange={(event) => setStartLabel(event.target.value)} />
        </label>
        <label className="labeled">
          <span>Giờ kết thúc</span>
          <input type="time" value={endLabel} onChange={(event) => setEndLabel(event.target.value)} />
        </label>
        <label className="labeled">
          <span>Cảnh báo mỗi vòng (phút)</span>
          <input type="number" inputMode="numeric" min={15} max={1440} step={5} value={roundMinutes} onChange={(event) => setRoundMinutes(event.target.value)} placeholder="Ví dụ 120; trống = không cảnh báo" />
        </label>
        <label className="labeled">
          <span>Ghi chú</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <button className="primary" type="submit" disabled={pending}>
          {editId ? "Lưu thay đổi" : "Thêm ca"}
        </button>
        {editId ? <button className="secondary" type="button" onClick={reset}>Hủy sửa</button> : null}
      </form>
    </section>
  );
}

function RoutePane({ rows, points, act, pending }: { rows: RouteRow[]; points: Point[]; act: Act; pending: boolean }) {
  const [name, setName] = useState("");
  const [zone, setZone] = useState("");
  const [pointId, setPointId] = useState(points.find((point) => point.active)?.id ?? "");
  const names = new Map(points.map((point) => [point.id, point.code]));
  return (
    <section className="panel pad">
      <h2>Tuyến</h2>
      <p className="hint-line">Một tuyến gắn với các điểm QR đã có của tòa. Điểm chưa tạo thì chưa đưa vào tuyến.</p>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("route.save", { name, zone, pointId }).then((result) => {
            if (result) setName("");
          });
        }}
      >
        <label className="labeled">
          <span>Tên tuyến</span>
          <input value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Khu</span>
          <input value={zone} onChange={(event) => setZone(event.target.value)} />
        </label>
        <label className="labeled wide">
          <span>Điểm</span>
          <select value={pointId} onChange={(event) => setPointId(event.target.value)}>
            <option value="">Chưa gắn điểm</option>
            {points.filter((point) => point.active).map((point) => (
              <option key={point.id} value={point.id}>
                {point.code} · {point.name}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" type="submit" disabled={pending}>
          Lưu tuyến
        </button>
      </form>
      <RowList
        rows={rows}
        empty="Chưa có tuyến."
        hint="Tuyến của tòa này hiện ở đây."
        title={(row) => row.name}
        meta={(row) => {
          const stops = row.pointIds.map((id) => names.get(id) || "Điểm đã gỡ").join(", ");
          return [row.zone, stops].filter(Boolean).join(" · ");
        }}
        onRemove={(id) => void act("route.remove", { id })}
      />
    </section>
  );
}

function SettingPane({ rows, act, pending }: { rows: SettingRow[]; act: Act; pending: boolean }) {
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  return (
    <section className="panel pad">
      <h2>Cài đặt tuần tra</h2>
      <p className="hint-line">Mỗi mục một giá trị cho tòa đang chọn. Để trống giá trị là chưa quy ước.</p>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("setting.save", { key, value }).then((result) => {
            if (result) {
              setKey("");
              setValue("");
            }
          });
        }}
      >
        <label className="labeled">
          <span>Mục</span>
          <input value={key} onChange={(event) => setKey(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Giá trị</span>
          <input value={value} onChange={(event) => setValue(event.target.value)} placeholder="Để trống nếu chưa chốt" />
        </label>
        <button className="primary" type="submit" disabled={pending}>
          Lưu mục
        </button>
      </form>
      <RowList
        rows={rows.map((row) => ({ ...row, id: row.key }))}
        empty="Chưa có mục cài đặt."
        title={(row) => row.key}
        meta={(row) => row.value}
      />
    </section>
  );
}

function GroupPane({ rows, act, pending }: { rows: GroupRow[]; act: Act; pending: boolean }) {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  return (
    <section className="panel pad">
      <h2>Nhóm</h2>
      <p className="hint-line">Nhóm của tòa này. Việc và yêu cầu vẫn giữ dòng riêng, nhóm chỉ để phân loại.</p>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("group.save", { name, note }).then((result) => {
            if (result) {
              setName("");
              setNote("");
            }
          });
        }}
      >
        <label className="labeled">
          <span>Nhóm</span>
          <input value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Mô tả</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <button className="primary" type="submit" disabled={pending}>
          Lưu nhóm
        </button>
      </form>
      <RowList
        rows={rows}
        empty="Chưa có nhóm."
        title={(row) => row.name}
        meta={(row) => row.note}
        onRemove={(id) => void act("group.remove", { id })}
      />
    </section>
  );
}

function SpendPane({ rows, budgets, act, pending }: { rows: Spend[]; budgets: Budget[]; act: Act; pending: boolean }) {
  const [name, setName] = useState("");
  const [month, setMonth] = useState(thisMonth());
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [budgetId, setBudgetId] = useState("");
  const budgetName = new Map(budgets.map((row) => [row.id, row.name]));
  return (
    <section className="panel pad">
      <h2>Chi tiêu</h2>
      <p className="hint-line">Số tiền để trống là chưa có, không phải bằng không. Có thể gắn vào một dòng ngân sách của tòa.</p>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("spend.save", { name, month, amount, note, budgetId }).then((result) => {
            if (result) {
              setName("");
              setAmount("");
              setNote("");
            }
          });
        }}
      >
        <label className="labeled">
          <span>Khoản</span>
          <input value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Tháng</span>
          <VnMonthInput value={month} onChange={setMonth} />
        </label>
        <label className="labeled">
          <span>Số tiền</span>
          <input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Để trống nếu chưa có" />
        </label>
        <label className="labeled">
          <span>Ngân sách</span>
          <select value={budgetId} onChange={(event) => setBudgetId(event.target.value)}>
            <option value="">Chưa gắn</option>
            {budgets.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name} · {row.month}
              </option>
            ))}
          </select>
        </label>
        <label className="labeled wide">
          <span>Ghi chú</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <button className="primary" type="submit" disabled={pending}>
          Lưu chi
        </button>
      </form>
      <RowList
        rows={rows}
        empty="Chưa có dòng chi."
        title={(row) => `${row.name} · ${row.month}`}
        meta={(row) => [money(row.amount), row.budgetId ? budgetName.get(row.budgetId) || "" : "", row.note].filter(Boolean).join(" · ")}
        onRemove={(id) => void act("spend.remove", { id })}
      />
    </section>
  );
}

function OpsPane({ rows, act, pending }: { rows: OpsLine[]; act: Act; pending: boolean }) {
  const [name, setName] = useState("");
  const [month, setMonth] = useState(thisMonth());
  const [note, setNote] = useState("");
  return (
    <section className="panel pad">
      <h2>Báo cáo vận hành</h2>
      <p className="hint-line">Chỉ ghi khoản và ghi chú. Số tiền chưa lấy từ phần mềm phí, nên màn này không có ô số.</p>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("ops.save", { name, month, note }).then((result) => {
            if (result) {
              setName("");
              setNote("");
            }
          });
        }}
      >
        <label className="labeled">
          <span>Khoản</span>
          <input value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Tháng</span>
          <VnMonthInput value={month} onChange={setMonth} />
        </label>
        <label className="labeled wide">
          <span>Ghi chú</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <button className="primary" type="submit" disabled={pending}>
          Lưu dòng
        </button>
      </form>
      <RowList
        rows={rows}
        empty="Chưa có dòng báo cáo."
        title={(row) => `${row.name} · ${row.month}`}
        meta={(row) => row.note}
        onRemove={(id) => void act("ops.remove", { id })}
      />
    </section>
  );
}

function RosterPane({ rows, groups, act, pending }: { rows: RosterRow[]; groups: GroupRow[]; act: Act; pending: boolean }) {
  const [person, setPerson] = useState("");
  const [groupName, setGroupName] = useState("");
  const [note, setNote] = useState("");
  return (
    <section className="panel pad">
      <h2>Đội nhóm</h2>
      <p className="hint-line">Người gắn với nhóm của tòa nếu tên nhóm đã có. Việc đã giao vẫn nằm ở bảng việc.</p>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("roster.save", { person, groupName, note }).then((result) => {
            if (result) {
              setPerson("");
              setNote("");
            }
          });
        }}
      >
        <label className="labeled">
          <span>Người</span>
          <input value={person} onChange={(event) => setPerson(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Nhóm</span>
          <input value={groupName} onChange={(event) => setGroupName(event.target.value)} list="roster-groups" />
          <datalist id="roster-groups">
            {groups.map((group) => (
              <option key={group.id} value={group.name} />
            ))}
          </datalist>
        </label>
        <label className="labeled wide">
          <span>Ghi chú</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <button className="primary" type="submit" disabled={pending}>
          Lưu người
        </button>
      </form>
      <RowList
        rows={rows}
        empty="Chưa có người trong đội."
        title={(row) => row.person}
        meta={(row) => {
          const linked = row.groupId ? "đã gắn nhóm" : row.groupName ? "tên nhóm chưa có bảng nhóm" : "";
          return [row.groupName, linked, row.note].filter(Boolean).join(" · ");
        }}
        onRemove={(id) => void act("roster.remove", { id })}
      />
    </section>
  );
}

function Reports(shared: Shared) {
  const { act, error, info, pending } = useAct(shared.moduleId, shared.projectId);
  const [month, setMonth] = useState(/^\d{4}-(0[1-9]|1[0-2])$/.test(shared.initialMonth) ? shared.initialMonth : thisMonth());
  const [selectedMonth, setSelectedMonth] = useState(shared.initialMonth);
  const [sectionId, setSectionId] = useState(REPORT_SECTIONS[0]);
  const orderedReports = [...shared.data.reports].sort((a, b) => b.month.localeCompare(a.month));
  const report = orderedReports.find((item) => item.month === selectedMonth) ?? orderedReports[0];
  const sections = report?.sections.map((section) => section.title) ?? REPORT_SECTIONS;
  const focus = sections.includes(sectionId) ? sectionId : sections[0];
  const completed = report?.sections.filter((section) => section.done).length ?? 0;
  const total = report?.sections.length ?? 0;

  const existingPeriod = orderedReports.some(item => item.month === month);
  function openPeriod(nextMonth: string) {
    setSelectedMonth(nextMonth);
    setMonth(nextMonth);
    const params = new URLSearchParams(window.location.search);
    params.set("month", nextMonth);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${params.toString()}`);
  }

  return (
    <div className="desk">
      <Banner shared={shared} title="Báo cáo tháng" />
      <p className="hint-line">Sổ soạn báo cáo tháng của {shared.projectName}. Chọn kỳ, hoàn thành từng mục rồi khóa bản ghi.</p>
      <form
        className="report-open"
        onSubmit={async (event) => {
          event.preventDefault();
          if (existingPeriod || await act("report.create", { month })) openPeriod(month);
        }}
      >
        <label className="labeled">
          <span>Chọn tháng báo cáo</span>
          <VnMonthInput value={month} onChange={setMonth} />
        </label>
        <button className="primary" disabled={pending} type="submit">
          {existingPeriod ? "Mở kỳ" : "Tạo kỳ báo cáo"}
        </button>
      </form>
      {orderedReports.length ? <><h2 className="report-period-heading">Các kỳ đã mở</h2><div className="report-period-list" aria-label="Các kỳ báo cáo">
        {orderedReports.map((item) => (
          <button key={item.id} type="button" className={item.id === report?.id ? "report-period on" : "report-period"} aria-pressed={item.id === report?.id} onClick={() => openPeriod(item.month)}>
            <b>{monthLabel(item.month)}</b>
            <span>{item.status === "locked" ? "Đã khóa" : "Đang soạn"} · {item.sections.filter((section) => section.done).length}/{item.sections.length} mục</span>
          </button>
        ))}
      </div>
      <label className="report-period-picker">
        <span>Đổi sang kỳ đã mở</span>
        <select value={report?.month ?? ""} onChange={event => openPeriod(event.target.value)}>
          {orderedReports.map(item => (
            <option key={item.id} value={item.month}>
              {monthLabel(item.month)} · {item.status === "locked" ? "Đã khóa" : "Đang soạn"}
            </option>
          ))}
        </select>
      </label></> : null}
      <Notice error={error} info={info} />
      {report ? <div className="report-progress" role="progressbar" aria-valuenow={completed} aria-valuemax={total || 1} aria-label={`Đã hoàn thành ${completed} trên ${total} mục`}>
        <div><span>Tiến độ kỳ {monthLabel(report.month)}</span><strong>{completed}/{total} mục</strong></div>
        <div className="report-progress-track"><span style={{ width: `${total ? completed / total * 100 : 0}%` }} /></div>
      </div> : null}
      <ModuleShell
        items={sections.map((title) => ({ id: title, label: `${report?.sections.find((section) => section.title === title)?.done ? "✓ " : ""}${title}`, group: "Mục báo cáo" }))}
        value={focus}
        onChange={setSectionId}
      >
        {report ? (
          <ReportEditor key={report.id} report={report} focus={focus} onFocusChange={setSectionId} userId={shared.userId} projectId={shared.projectId} onSave={act} pending={pending} />
        ) : (
          <EmptyNote title="Chưa có kỳ nào" hint="Mở một tháng để soạn từng mục." />
        )}
      </ModuleShell>
    </div>
  );
}

function ReportEditor({
  report,
  focus,
  onFocusChange,
  userId,
  projectId,
  onSave,
  pending,
}: {
  report: Report;
  focus: string;
  onFocusChange: (value: string) => void;
  userId: string;
  projectId: string;
  onSave: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
  pending: boolean;
}) {
  const visible = report.sections.filter((section) => section.title === focus);
  const [lockWarning, setLockWarning] = useState("");
  function lockReport() {
    const unfinished = report.sections.find((section) => {
      const draft = readReportDraft(reportDraftKey(userId, projectId, report.id, section.id));
      return draft && (draft.note !== section.note || draft.done !== section.done);
    });
    if (unfinished) {
      setLockWarning(`Hãy lưu mục “${unfinished.title}” trước khi khóa kỳ.`);
      onFocusChange(unfinished.title);
      return;
    }
    setLockWarning("");
    if (window.confirm(`Khóa kỳ ${monthLabel(report.month)}? Sau khi khóa sẽ không sửa được nội dung.`)) void onSave("report.lock", { id: report.id });
  }
  return (
    <section className="panel pad">
      <h2 className="report-editor-heading">
        {focus}
        <span className={`pill ${report.status === "locked" ? "ok" : "warn"}`}>{report.status === "locked" ? "Đã khóa" : "Đang soạn"}</span>
      </h2>
      {visible.map((section) => <ReportSectionEditor key={`${report.id}:${section.id}:${section.note}:${section.done}`} report={report} section={section} userId={userId} projectId={projectId} onSave={onSave} pending={pending} />)}
      <p className="hint-line">{report.snapshot ? "Số liệu chụp tại thời điểm khóa kỳ từ sổ Hub." : "Số liệu chụp sẽ xuất hiện khi khóa kỳ; báo cáo này chưa tổng hợp số chi."}</p>
      {report.snapshot ? (
        <div className="report-snapshot">
          <div><span>Phiếu đang mở</span><strong>{report.snapshot.openIssues}</strong></div>
          <div><span>Dòng công nợ</span><strong>{report.snapshot.debtLines}</strong></div>
          <div><span>Dòng ngân sách</span><strong>{report.snapshot.budgetLines}</strong></div>
        </div>
      ) : null}
      {report.status === "draft" ? (
        <div className="report-lock-area">
          <div><h3>Chốt báo cáo {monthLabel(report.month)}</h3><p>Kiểm tra các mục trước khi khóa. Báo cáo đã khóa chỉ có thể xem.</p></div>
          <button className="secondary" type="button" disabled={pending} onClick={lockReport}>Khóa kỳ</button>
        </div>
      ) : null}
      {lockWarning ? <p className="report-save-error" role="alert">{lockWarning}</p> : null}
    </section>
  );
}

function ReportSectionEditor({ report, section, userId, projectId, onSave, pending }: {
  report: Report;
  section: Report["sections"][number];
  userId: string;
  projectId: string;
  onSave: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
  pending: boolean;
}) {
  const key = reportDraftKey(userId, projectId, report.id, section.id);
  const [note, setNote] = useState(section.note);
  const [done, setDone] = useState(section.done);
  const [savedNote, setSavedNote] = useState(section.note);
  const [savedDone, setSavedDone] = useState(section.done);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    const draft = readReportDraft(key);
    if (draft && (draft.note !== section.note || draft.done !== section.done)) {
      setNote(draft.note);
      setDone(draft.done);
    } else if (draft) removeReportDraft(key);
    setReady(true);
  }, [key, section.note, section.done]);
  const dirty = note !== savedNote || done !== savedDone;
  function change(nextNote: string, nextDone: boolean) {
    setNote(nextNote);
    setDone(nextDone);
    if (nextNote === savedNote && nextDone === savedDone) {
      removeReportDraft(key);
      setStorageError(false);
    } else setStorageError(!writeReportDraft(key, { note: nextNote, done: nextDone }));
  }
  async function save() {
    if (!dirty || pending) return;
    const result = await onSave("report.section", { id: report.id, sectionId: section.id, done, note });
    if (result) {
      setSavedNote(note);
      setSavedDone(done);
      removeReportDraft(key);
      setStorageError(false);
    }
  }
  return <div className="section-line">
    <label className="report-completion"><input type="checkbox" aria-label={`Hoàn thành mục ${section.title}`} checked={done} disabled={report.status === "locked" || pending || !ready} onChange={(event) => change(note, event.target.checked)} /><span>Đánh dấu hoàn thành</span></label>
    <div className="report-note-body">
      <label className="report-note-label" htmlFor={`report-note-${section.id}`}>Nội dung và ghi chú</label>
      <textarea id={`report-note-${section.id}`} value={note} maxLength={500} placeholder="Nhập nội dung cần trình bày trong báo cáo" disabled={report.status === "locked" || !ready} readOnly={pending} aria-describedby={`report-length-${section.id}`} rows={4} onChange={(event) => change(event.target.value, done)} />
      <p className="report-length" id={`report-length-${section.id}`}>{note.length}/500 ký tự</p>
      {report.status === "draft" ? <div className="report-save-row">
        <span className={dirty ? "report-save-pending" : "report-save-done"} role="status">{!ready ? "Đang khôi phục bản nháp…" : storageError ? "Chưa lưu bản nháp trên thiết bị. Hãy lưu ngay." : pending ? "Đang lưu…" : dirty ? "Chưa lưu vào báo cáo · bản nháp giữ trong tab này" : "Đã lưu vào báo cáo"}</span>
        <button className="primary" type="button" disabled={!ready || !dirty || pending} onClick={() => void save()}>Lưu mục</button>
      </div> : null}
      {storageError ? <p className="report-save-error" role="alert">Bản nháp không lưu được trên thiết bị; đừng rời trang trước khi lưu mục.</p> : null}
    </div>
  </div>;
}

function roundFileName(projectName: string, date: string) {
  return `${projectName} ${formatVnDate(date).replaceAll("/", "-")}.csv`;
}

async function downloadRounds(projectId: string, projectName: string, date: string, shift: string, pointIds: string[]) {
  const response = await fetch("/api/patrol-rounds", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, date, shift, pointIds }) });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(result.error || "Không xuất được lượt quét.");
  }
  const blob = await response.blob();
  const link = document.createElement("a");
  link.download = roundFileName(projectName, date);
  link.href = URL.createObjectURL(blob);
  link.click();
  URL.revokeObjectURL(link.href);
}

function downloadCoverage(projectName: string, date: string, shiftName: string, routeName: string, points: CoveragePoint[], coveredIds: Set<string>) {
  const cell = (value: string) => {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll("\"", "\"\"")}"`;
  };
  const rows = [
    ["Ngày nghiệp vụ", "Ca", "Tuyến", "Mã điểm", "Tên điểm", "Khu", "Tầng", "Trạng thái"],
    ...points.map(point => [formatVnDate(date), shiftName, routeName, point.code, point.name, point.zone, point.floor, coveredIds.has(point.id) ? "Đã quét" : "Chưa quét"]),
  ];
  const blob = new Blob(["\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.download = `${projectName} do-phu ${date} ${shiftName}.csv`;
  link.href = URL.createObjectURL(blob);
  link.click();
  URL.revokeObjectURL(link.href);
}

function PatrolAdmin(shared: Shared) {
  const router = useRouter();
  const { act, error, info, pending } = useAct(shared.moduleId, shared.projectId);
  const [tab, setTab] = useState(["tong", "duan", "diem", "ca", "tuyen", "phu", "ton", "tk", "cai"].includes(shared.initialTab) ? shared.initialTab : "tong");
  const loadedDate = shared.data.scanDate || today();
  const [date, setDate] = useState(loadedDate);
  const [shift, setShift] = useState(shared.data.shifts.some((row) => row.code === "sang") ? "sang" : (shared.data.shifts[0]?.code || "sang"));
  const [routeId, setRouteId] = useState("all");
  const [exportPreview, setExportPreview] = useState<"rounds" | "coverage" | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  const [openPointId, setOpenPointId] = useState("");
  useEffect(() => {
    if (shared.data.scanDate) setDate(shared.data.scanDate);
  }, [shared.data.scanDate]);
  useEffect(() => {
    if (!shared.data.shifts.some(row => row.code === shift) && !shared.patrolSnapshots.some(row => row.shift === shift)) setShift(shared.data.shifts[0]?.code || shared.patrolSnapshots[0]?.shift || "");
  }, [shared.data.shifts, shared.patrolSnapshots, shift]);
  function chooseDate(next: string) {
    if (!next || next === shared.data.scanDate) return;
    setDate(next);
    router.replace(`/m/patrol-admin?date=${next}`);
  }
  const active = shared.data.points.filter((point) => point.active);
  const snapshot = shared.patrolSnapshots.find(item => item.businessDate === date && item.shift === shift);
  const shiftOptions = [...shared.data.shifts.map(row => ({ code: row.code, name: row.name })), ...shared.patrolSnapshots.filter(row => !shared.data.shifts.some(current => current.code === row.shift)).map(row => ({ code: row.shift, name: row.shiftName }))];
  const coveragePoints = snapshot?.points || shared.data.points;
  const coverageRoutes = snapshot?.routes || shared.data.routes;
  const selectedRouteId = coverageRoutes.some(route => route.id === routeId) ? routeId : "all";
  const coverage = patrolCoverage(coveragePoints, coverageRoutes, shared.data.scans, date, shift, selectedRouteId, snapshot?.coveredPointIds);
  const allCoverage = patrolCoverage(coveragePoints, coverageRoutes, shared.data.scans, date, shift, "all", snapshot?.coveredPointIds);
  const coveredIds = coverage.coveredIds;
  const openIssues = shared.data.issues.filter((issue) => issue.status === "open");
  const shiftName = snapshot?.shiftName || shared.data.shifts.find(row => row.code === shift)?.name || shift;
  const routeName = coverageRoutes.find(route => route.id === selectedRouteId)?.name || "Tất cả điểm";
  const shiftRow = shared.data.shifts.find(row => row.code === shift);
  const shiftEnd = shiftRow && hasShiftHours(shiftRow) ? Date.parse(`${date}T${shiftRow.endLabel}:00+07:00`) + (shiftRow.endLabel <= shiftRow.startLabel ? 86400000 : 0) : null;
  const shiftEnded = shiftEnd === null || Date.now() >= shiftEnd;

  return (
    <div className="desk">
      <Banner shared={shared} title="Tuần tra" />
      <p className="hint-line">
        {active.length} điểm đang mở · {shared.data.scanTotal.toLocaleString("vi-VN")} lượt quét ngày {showVnDate(date)} · {shared.data.routes.length} tuyến · {shared.data.shifts.length} ca. Số lấy từ sổ của tòa này.
      </p>
      <Notice error={error} info={info} />
      <ModuleShell
        value={tab}
        onChange={setTab}
        items={[
          { id: "tong", label: "Tổng quan", group: "Menu" },
          { id: "duan", label: "Dự án", group: "Menu" },
          { id: "diem", label: "Cấu hình QR", group: "Menu" },
          { id: "ca", label: "Quản lý ca", group: "Menu" },
          { id: "tuyen", label: "Phân tuyến", group: "Menu" },
          { id: "phu", label: "Báo cáo", group: "Menu" },
          { id: "ton", label: "Tồn đọng", group: "Menu" },
          { id: "tk", label: "Tài khoản", group: "Menu" },
          { id: "cai", label: "Cài đặt", group: "Menu" },
        ]}
      >
      {tab === "tong" ? <PatrolAlerts alerts={shared.patrolAlerts} act={act} pending={pending} /> : null}
      {tab === "tong" ? (
        <section className="panel pad">
          <h2>Độ phủ tuần tra · {showVnDate(date)}</h2>
          <div className="form-grid patrol-coverage-filters">
            <label className="labeled"><span>Ngày nghiệp vụ</span><VnDateControl value={date} onChange={chooseDate} /></label>
            <label className="labeled"><span>Ca</span><select value={shift} onChange={event => setShift(event.target.value)}>{shiftOptions.length ? null : <option value="">Chưa có ca, tạo ở Quản lý ca</option>}{shiftOptions.map(row => <option key={row.code} value={row.code}>{row.name}</option>)}</select></label>
          </div>
          {coveragePoints.filter(point => point.active).length === 0 ? <EmptyNote title="Chưa có điểm tuần tra" hint="Dự án này chưa có điểm trong ca đang xem. Tạo điểm và in tem QR trước khi bảo vệ quét." action={{ label: "Tạo điểm QR đầu tiên →", onClick: () => setTab("diem") }} /> : <>
            <div className="patrol-coverage-summary"><div><strong>{allCoverage.percent ?? 0}%</strong><span>Độ phủ điểm</span></div><div><strong>{allCoverage.covered.length}/{allCoverage.expected.length}</strong><span>Đã quét / số điểm</span></div><div><strong>{allCoverage.missing.length}</strong><span>Chưa quét</span></div><div><strong>{openIssues.length}</strong><span>Phiếu hiện còn mở</span></div></div>
            <p className="hint-line">{shiftName} · {snapshot?.scanCount ?? allCoverage.scanCount} lượt gửi · {allCoverage.unassigned.length} điểm chưa vào tuyến. Một điểm quét nhiều lần chỉ tính một điểm.</p>
            {allCoverage.flaggedCount ? <p className="hint-line" role="status">{allCoverage.flaggedCount} lượt đáng ngờ (ngoài giờ ca hoặc giờ máy sai) không được tính vào độ phủ. Xem chi tiết trong tệp “Xuất lượt quét”.</p> : null}
            <p className="hint-line">{snapshot ? `Đã chốt ca lúc ${formatVnDateTime(snapshot.closedAt)} bởi ${snapshot.closedName}.` : "Ca chưa chốt; kết quả có thể thay đổi khi có lượt mới hoặc sửa tuyến."}</p>
            {allCoverage.routeRows.length ? <div className="patrol-route-summary">{allCoverage.routeRows.map(route => <button key={route.id} type="button" className="secondary" onClick={() => { setRouteId(route.id); setTab("phu"); }}>{route.name}: {route.covered}/{route.total} điểm{route.missing ? ` · thiếu ${route.missing}` : ""}</button>)}</div> : <p className="hint-line">Chưa cấu hình tuyến; độ phủ đang tính theo tất cả điểm mở.</p>}
            <button type="button" className="primary" onClick={() => setTab("phu")}>Xem điểm chưa quét</button>
          </>}
        </section>
      ) : null}
      {tab === "duan" ? (
        <section className="panel pad">
          <h2>Dự án đang mở</h2>
          <p>{shared.projectName}</p>
          <p className="hint-line">Để đổi dự án, dùng ô chọn ở thanh trên.</p>
        </section>
      ) : null}
      {tab === "diem" ? <PointForm projectName={shared.projectName} act={act} pending={pending} points={shared.data.points} projectId={shared.projectId} /> : null}
      {tab === "ca" ? <ShiftPane rows={shared.data.shifts} act={act} pending={pending} /> : null}
      {tab === "tuyen" ? <RoutePane rows={shared.data.routes} points={shared.data.points} act={act} pending={pending} /> : null}
      {tab === "tk" ? (
        <section className="panel pad">
          <h2>Tài khoản</h2>
          <p className="hint-line">Quản trị viên cấp tài khoản và quyền theo dự án. Hiện chưa hỗ trợ gán ca riêng cho từng người.</p>
        </section>
      ) : null}
      {tab === "cai" ? <SettingPane rows={shared.data.settings.filter((row) => row.moduleId === "patrol-admin")} act={act} pending={pending} /> : null}
      {tab === "phu" ? (
        <section className="panel pad">
          <div className="form-grid">
            <label className="labeled">
              <span>Ngày nghiệp vụ</span>
              <VnDateControl value={date} onChange={chooseDate} />
            </label>
            <label className="labeled">
              <span>Ca</span>
              <select value={shift} onChange={(event) => setShift(event.target.value)}>
                {shiftOptions.length ? null : <option value="">Chưa có ca, tạo ở Quản lý ca</option>}
                {shiftOptions.map((row) => <option key={row.code} value={row.code}>{row.name}</option>)}
              </select>
            </label>
            <label className="labeled"><span>Tuyến</span><select value={selectedRouteId} onChange={event => setRouteId(event.target.value)}><option value="all">Tất cả điểm</option>{coverageRoutes.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}</select></label>
          </div>
          <p className="hint-line">{shiftName} · {coverage.covered.length}/{coverage.expected.length} điểm đã quét{coverage.percent !== null ? ` (${coverage.percent}%)` : ""} · {coverage.missing.length} điểm chưa quét · {snapshot?.scanCount ?? coverage.scanCount} lượt gửi.</p>
          {snapshot ? <p className="hint-line">Ca đã chốt bởi {snapshot.closedName}; danh sách điểm, tuyến và độ phủ được giữ cố định.</p> : <p className="hint-line">Ca chưa chốt. Danh sách điểm và tuyến dùng trạng thái hiện tại; khi xem ngày cũ, kết quả có thể khác thời điểm đó.</p>}
          {shared.canClosePatrol && !snapshot && !shiftEnded && shiftEnd ? <p className="hint-line">Ca kết thúc lúc {formatVnDateTime(new Date(shiftEnd).toISOString())}. Chốt được sau giờ đó; nếu không ai chốt, hệ thống tự chốt sau 2 giờ.</p> : null}
          {shared.canClosePatrol && !snapshot && shiftEnded ? <button type="button" className="primary" disabled={pending || !shift} onClick={() => { if (window.confirm(`Chốt ca ${shiftName} ngày ${showVnDate(date)}? Sau khi chốt sẽ không nhận thêm lượt quét và kết quả được giữ cố định.`)) void act("patrol.close", { businessDate: date, shift }); }}>Chốt ca và lưu kết quả</button> : null}
          {selectedRouteId === "all" && coverage.unassigned.length ? <p className="hint-line">{coverage.unassigned.length} điểm đang mở chưa được gắn vào tuyến.</p> : null}
          <div className="patrol-coverage-actions"><button className="secondary" type="button" onClick={() => { setExportError(""); setExportPreview("rounds"); }}>Xuất lượt quét</button><button className="secondary" type="button" onClick={() => { setExportError(""); setExportPreview("coverage"); }}>Xuất độ phủ</button></div>
          {exportPreview ? <div className="patrol-export-preview" role="region" aria-label="Xem phạm vi tệp xuất">
            <h3>Kiểm tra trước khi xuất {exportPreview === "rounds" ? "lượt quét" : "độ phủ"}</h3>
            <dl><div><dt>Dự án</dt><dd>{shared.projectName}</dd></div><div><dt>Ngày nghiệp vụ</dt><dd>{showVnDate(date)}</dd></div><div><dt>Ca</dt><dd>{shiftName}</dd></div><div><dt>Tuyến</dt><dd>{routeName}</dd></div><div><dt>Số dòng dữ liệu</dt><dd>{(exportPreview === "rounds" ? coverage.scanCount : coverage.expected.length).toLocaleString("vi-VN")}</dd></div><div><dt>Định dạng</dt><dd>CSV · mở được bằng Excel</dd></div></dl>
            {!snapshot ? <p className="hint-line">Ca chưa chốt; dữ liệu có thể thay đổi nếu phát sinh lượt quét hoặc sửa tuyến.</p> : null}
            {exportError ? <p className="error" role="alert">{exportError}</p> : null}
            <div className="patrol-coverage-actions"><button className="primary" type="button" disabled={exportBusy} onClick={() => {
              if (exportPreview === "coverage") { downloadCoverage(shared.projectName, date, shiftName, routeName, coverage.expected, coveredIds); setExportPreview(null); return; }
              setExportBusy(true); setExportError("");
              void downloadRounds(shared.projectId, shared.projectName, date, shift, coverage.expected.map(point => point.id))
                .then(() => setExportPreview(null)).catch(cause => setExportError(cause instanceof Error ? cause.message : "Không xuất được lượt quét."))
                .finally(() => setExportBusy(false));
            }}>{exportBusy ? "Đang chuẩn bị tệp…" : `Tải tệp ${(exportPreview === "rounds" ? coverage.scanCount : coverage.expected.length).toLocaleString("vi-VN")} dòng`}</button><button className="secondary" type="button" disabled={exportBusy} onClick={() => setExportPreview(null)}>Hủy</button></div>
          </div> : null}
          {coverage.expected.length === 0 ? <EmptyNote title="Không có điểm trong phạm vi này" hint="Chọn tuyến khác hoặc thêm điểm đang mở." /> : <div className="list">
            {[...coverage.missing, ...coverage.covered].map((point) => (
              <Fragment key={point.id}>
              <div className="it static">
                <span className="t">
                  <b>{point.code}</b>
                  <small>{point.name}</small>
                </span>
                <span className={`pill ${coveredIds.has(point.id) ? "ok" : "warn"}`}>{coveredIds.has(point.id) ? "Đã quét" : "Chưa quét"}</span>
                {coverage.scanRows.some(scan => scan.pointId === point.id) ? <button className="secondary slim" type="button" aria-expanded={openPointId === point.id} onClick={() => setOpenPointId(current => current === point.id ? "" : point.id)}>{openPointId === point.id ? "Ẩn lượt" : "Xem lượt, ảnh"}</button> : null}
              </div>
              {openPointId === point.id ? <PointScans key={`${date}:${shift}:${point.id}`} projectId={shared.projectId} date={date} shift={shift} pointId={point.id} /> : null}
              </Fragment>
            ))}
          </div>}
        </section>
      ) : null}
      {tab === "ton" ? (
        <section>
          <IssueForm act={act} pending={pending} />
          <IssueList issues={openIssues} canClose onClose={(id) => void act("issue.close", { id })} />
        </section>
      ) : null}
      </ModuleShell>
    </div>
  );
}

function PointForm({
  act,
  pending,
  points,
  projectId,
  projectName,
}: {
  act: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
  pending: boolean;
  points: Point[];
  projectId: string;
  projectName: string;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [zone, setZone] = useState("");
  const [floor, setFloor] = useState("");
  const [selectedPointId, setSelectedPointId] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [qrError, setQrError] = useState("");
  const openPoints = points.filter((point) => point.active);
  const closedPoints = points.filter((point) => !point.active);
  const selectedPoint = openPoints.find(point => point.id === selectedPointId);
  useEffect(() => {
    if (!selectedPoint?.qrToken) { setQrImage(""); setQrError(selectedPoint ? "Điểm này chưa có mã QR. Bấm Thay mã để tạo mã mới." : ""); return; }
    setQrImage("");
    setQrError("");
    let active = true;
    const url = new URL(patrolQrPath(projectId, selectedPoint.id, selectedPoint.qrToken), window.location.origin).href;
    void QRCode.toDataURL(url, { errorCorrectionLevel: "H", width: 420, margin: 2 }).then(image => {
      if (active) { setQrImage(image); setQrError(""); }
    }).catch(() => { if (active) setQrError("Không tạo được ảnh mã QR."); });
    return () => { active = false; };
  }, [projectId, selectedPoint?.id, selectedPoint?.qrToken]);
  function printQr() {
    if (!selectedPoint || !qrImage) return;
    const popup = window.open("", "_blank", "width=600,height=700");
    if (!popup) { setQrError("Trình duyệt đang chặn cửa sổ in. Hãy cho phép cửa sổ bật lên rồi thử lại."); return; }
    const doc = popup.document;
    doc.title = `Mã QR ${selectedPoint.code}`;
    const style = doc.createElement("style");
    style.textContent = "body{font-family:Arial,sans-serif;text-align:center;padding:36px;color:#102348}img{width:420px;max-width:100%}h1{font-size:28px}p{font-size:18px}";
    doc.head.appendChild(style);
    const heading = doc.createElement("h1"); heading.textContent = `Điểm tuần tra ${selectedPoint.code}`;
    const name = doc.createElement("p"); name.textContent = selectedPoint.name;
    const image = doc.createElement("img"); image.alt = `Mã QR điểm ${selectedPoint.code}`;
    const project = doc.createElement("p"); project.textContent = projectName;
    const location = doc.createElement("p"); location.textContent = [selectedPoint.zone, selectedPoint.floor ? `Tầng ${selectedPoint.floor}` : ""].filter(Boolean).join(" · ");
    const instruction = doc.createElement("p"); instruction.textContent = "Quét mã, kiểm tra đúng điểm rồi gửi lượt tuần tra.";
    image.onload = () => { popup.focus(); popup.print(); };
    image.onerror = () => setQrError("Không tải được ảnh để in. Hãy đóng cửa sổ in rồi thử lại.");
    doc.body.append(project, heading, name, location, image, instruction);
    image.src = qrImage;
  }
  return (
    <>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("point.create", { code, name, zone, floor }).then((result) => {
            if (result) {
              setCode("");
              setName("");
            }
          });
        }}
      >
        <label className="labeled">
          <span>Mã điểm</span>
          <input value={code} onChange={(event) => setCode(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Tên</span>
          <input value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Khu</span>
          <input value={zone} onChange={(event) => setZone(event.target.value)} />
        </label>
        <label className="labeled">
          <span>Tầng</span>
          <input value={floor} onChange={(event) => setFloor(event.target.value)} />
        </label>
        <button className="primary" disabled={pending} type="submit">
          Thêm điểm
        </button>
      </form>
      <div className="list">
        {openPoints.length === 0 ? <EmptyNote title="Chưa có điểm tuần tra" hint="Tòa này chưa có điểm đang mở." /> : null}
        {openPoints.map((point) => (
          <div key={point.id} className="it static">
            <span className="t">
              <b>{point.code}</b>
              <small>
                {point.name}
                {point.zone ? ` · ${point.zone}` : ""}
                {point.floor ? ` · tầng ${point.floor}` : ""}
              </small>
            </span>
            <button className="secondary" type="button" onClick={() => setSelectedPointId(point.id)}>Mã QR</button>
            <button className="secondary" type="button" onClick={() => void act("point.toggle", { id: point.id })}>
              Ngưng
            </button>
          </div>
        ))}
      </div>
      {selectedPoint ? <section className="panel pad patrol-qr-card" aria-label={`Mã QR điểm ${selectedPoint.code}`}>
        <h2>Mã QR · {selectedPoint.code}</h2>
        <p><strong>{projectName}</strong> · {[selectedPoint.zone, selectedPoint.floor ? `Tầng ${selectedPoint.floor}` : ""].filter(Boolean).join(" · ")}</p>
        <p className="hint-line">{selectedPoint.name}. In tem này và gắn tại đúng vị trí. Mã chỉ mở điểm trong dự án này.</p>
        {qrImage ? <img src={qrImage} alt={`Mã QR điểm ${selectedPoint.code}`} width={300} height={300} /> : !qrError ? <p role="status">Đang tạo mã…</p> : null}
        {qrError ? <p role="alert" className="error">{qrError}</p> : null}
        <div className="patrol-qr-actions">
          <button type="button" className="primary" disabled={!qrImage} onClick={printQr}>In tem QR</button>
          {qrImage ? <a className="secondary" href={qrImage} download={`QR-${selectedPoint.code}.png`}>Tải ảnh QR</a> : null}
          <button type="button" className="secondary" disabled={pending} onClick={() => { if (window.confirm(`Thay mã QR của điểm ${selectedPoint.code}? Tem đã in sẽ hết hiệu lực.`)) { void act("point.rotate", { id: selectedPoint.id }); } }}>Thay mã</button>
        </div>
      </section> : null}
      <details className="panel pad">
        <summary>Điểm đang tắt ({closedPoints.length})</summary>
        {closedPoints.length ? (
          <div className="list">
            {closedPoints.map((point) => (
              <div key={point.id} className="it static">
                <span className="t">
                  <b>{point.code}</b>
                  <small>{point.name}</small>
                </span>
                <button className="secondary" type="button" onClick={() => void act("point.toggle", { id: point.id })}>Mở lại</button>
              </div>
            ))}
          </div>
        ) : <EmptyNote title="Không có điểm đang tắt" hint="Điểm ngưng sẽ hiện ở đây." />}
      </details>
    </>
  );
}

function IssueForm({ act, pending }: { act: (action: string, payload: Record<string, unknown>) => Promise<unknown>; pending: boolean }) {
  const [code, setCode] = useState(ISSUE_TYPES[0].code);
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState("");
  const [assignee, setAssignee] = useState("");
  const [due, setDue] = useState("");
  return (
    <form
      className="form-card form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        void act("issue.create", { code, title, place, assignee, due }).then((result) => {
          if (result) setTitle("");
        });
      }}
    >
      <label className="labeled">
        <span>Loại</span>
        <select value={code} onChange={(event) => setCode(event.target.value)}>
          {ISSUE_TYPES.map((item) => (
            <option key={item.code} value={item.code}>
              {item.code} · {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="labeled">
        <span>Nội dung</span>
        <input value={title} onChange={(event) => setTitle(event.target.value)} required />
      </label>
      <label className="labeled">
        <span>Vị trí</span>
        <input value={place} onChange={(event) => setPlace(event.target.value)} />
      </label>
      <label className="labeled">
        <span>Người nhận</span>
        <input value={assignee} onChange={(event) => setAssignee(event.target.value)} />
      </label>
      <label className="labeled">
        <span>Hạn</span>
        <input type="date" value={due} onChange={(event) => setDue(event.target.value)} />
      </label>
      <button className="primary" disabled={pending} type="submit">
        Mở phiếu
      </button>
    </form>
  );
}

function IssueList({ issues, canClose, onClose }: { issues: FieldIssue[]; canClose?: boolean; onClose?: (id: string) => void }) {
  const [visible, setVisible] = useState(80);
  const shown = issues.slice(0, visible);
  return (
    <div className="list">
      {issues.length === 0 ? <EmptyNote title="Không có phiếu mở" hint="Phiếu tồn đọng của tòa này hiện ở đây." /> : null}
      {issues.length > shown.length ? <p className="hint-line">Đang hiện {shown.length}/{issues.length} phiếu.</p> : null}
      {shown.map((issue) => (
        <div key={issue.id} className="it static">
          <span className="t">
            <b>
              {issue.code} · {issue.title}
            </b>
            <small>
              {issue.place || "Chưa ghi vị trí"}
              {issue.assignee ? ` · ${issue.assignee}` : ""}
              {issue.due ? ` · hạn ${issue.due}` : ""}
              {issue.createdName ? ` · ${issue.createdName}` : ""}
            </small>
          </span>
          {issue.severity ? <span className={`pill ${issue.severity === "cao" || issue.severity === "khan" ? "warn" : ""}`}>{ISSUE_SEVERITIES.find(item => item.code === issue.severity)?.label || issue.severity}</span> : null}
          {issue.photoKey ? <PhotoButton photoKey={issue.photoKey} /> : null}
          {canClose && issue.status === "open" ? (
            <button className="open" type="button" onClick={() => onClose?.(issue.id)}>
              Đóng
            </button>
          ) : (
            <span className="pill ok">Đã đóng</span>
          )}
        </div>
      ))}
      {shown.length < issues.length ? <button className="open" type="button" onClick={() => setVisible(value => value + 80)}>Xem thêm {Math.min(80, issues.length - shown.length)} phiếu</button> : null}
    </div>
  );
}

/** Ảnh phải vừa chụp bằng camera: ảnh lấy từ thư viện thường có giờ sửa tệp cũ. */
async function cameraPhotoProblem(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!imageKind(bytes)) return "Ảnh cần là JPEG, PNG hoặc WebP.";
  if (file.lastModified > 0 && Date.now() - file.lastModified > 5 * 60 * 1000) return "Chỉ nhận ảnh vừa chụp bằng camera. Không chọn ảnh cũ trong thư viện.";
  return "";
}

type FieldPhoto = { file: File; takenAt: number | null };

/** Kiểm tra ảnh vừa chụp rồi thu nhỏ để gửi nhanh và không vượt 5 MB. Trả lỗi bằng chữ nếu không dùng được. */
async function takeFieldPhoto(file: File): Promise<FieldPhoto | string> {
  const problem = await cameraPhotoProblem(file);
  if (problem) return problem;
  const prepared = await preparePhoto(file);
  if (prepared.takenAt && Math.abs(Date.now() - prepared.takenAt) > PHOTO_MAX_GAP_MIN * 60 * 1000) return "Chỉ nhận ảnh vừa chụp bằng camera. Không chọn ảnh cũ trong thư viện.";
  if (prepared.blob.size > PHOTO_LIMIT) return "Ảnh quá 5 MB. Chụp lại với chất lượng thấp hơn.";
  const kept = prepared.blob instanceof File ? prepared.blob : new File([prepared.blob], prepared.name, { type: prepared.blob.type || "image/jpeg", lastModified: file.lastModified || Date.now() });
  return { file: kept, takenAt: prepared.takenAt };
}

async function uploadFieldPhoto(projectId: string, file: Blob, name: string, capturedAt: number, takenAt?: number | null) {
  const body = new FormData();
  body.set("projectId", projectId);
  body.set("capturedAt", String(capturedAt));
  if (takenAt) body.set("takenAt", String(takenAt));
  body.set("file", new File([file], name || "anh.jpg", { type: file.type || "application/octet-stream" }));
  const response = await fetch("/api/field-photo", { method: "POST", body, credentials: "same-origin" });
  const data = (await response.json().catch(() => ({}))) as { key?: string; error?: string };
  if (!response.ok || !data.key) throw new Error(data.error || "Không lưu được ảnh.");
  return data.key;
}

function ShiftDateNote({ shiftRow, shiftNow }: { shiftRow?: ShiftRow; shiftNow: { businessDate: string; inShift: boolean } | null }) {
  if (!shiftRow) return null;
  if (!shiftNow) return <p className="hint-line wide">Ca chưa đặt giờ: chọn ngày (hôm nay hoặc hôm qua).</p>;
  if (!shiftNow.inShift) return <p className="scan-callout wide" role="status">Đang ngoài giờ {shiftRow.name} ({shiftRow.startLabel}–{shiftRow.endLabel}). Lượt quét vẫn lưu nhưng không tính vào độ phủ. Kiểm tra lại ca.</p>;
  return <p className="hint-line wide">Ghi cho ngày {showVnDate(shiftNow.businessDate)}.</p>;
}

function ReportAtPoint({ point, note, scanSubmissionId, projectId, act, pending, onDone }: { point?: Point; note: string; scanSubmissionId: string; projectId: string; act: Act; pending: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(ISSUE_TYPES[0].code);
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState("trung-binh");
  const [photo, setPhoto] = useState<FieldPhoto | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  if (!point) return null;
  if (!open) return (
    <section className="panel pad report-at-point" role="status">
      <p className="scan-success"><b>✓ Đã ghi lượt quét {point.code}</b> · {point.name}</p>
      {note && note !== "Đã ghi lượt quét." ? <p className="hint-line">{note.replace(/^Đã ghi lượt quét\.\s*/, "")}</p> : null}
      <p>Thấy vấn đề tại điểm này?</p>
      <div className="patrol-qr-actions">
        <button className="secondary" type="button" onClick={() => setOpen(true)}>Báo sự cố tại điểm này</button>
        <button className="primary" type="button" onClick={onDone}>Không có gì, quét điểm tiếp</button>
      </div>
    </section>
  );
  return (
    <form className="form-card form-grid report-at-point" onSubmit={event => {
      event.preventDefault();
      setProblem("");
      setBusy(true);
      void (async () => {
        try {
          const photoKey = photo ? await uploadFieldPhoto(projectId, photo.file, photo.file.name, Date.now(), photo.takenAt) : "";
          const result = await act("issue.create", { code, title, severity, pointId: point.id, scanSubmissionId, photoKey });
          if (result) onDone();
        } catch (cause) {
          setProblem(cause instanceof Error ? cause.message : "Không gửi được phiếu.");
        } finally { setBusy(false); }
      })();
    }}>
      <h2 className="wide">Báo sự cố · {point.code} · {point.name}</h2>
      <label className="labeled"><span>Loại</span><select value={code} onChange={event => setCode(event.target.value)}>{ISSUE_TYPES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
      <label className="labeled"><span>Mức độ</span><select value={severity} onChange={event => setSeverity(event.target.value)}>{ISSUE_SEVERITIES.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
      <label className="labeled wide"><span>Thấy gì</span><input value={title} onChange={event => setTitle(event.target.value)} maxLength={120} required placeholder="Ví dụ: rò nước trần hành lang" /></label>
      <div className="labeled wide">
        <span>Ảnh</span>
        <label className="file-pick">
          <input type="file" aria-label="Chụp ảnh sự cố" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => {
            const file = event.target.files?.[0] ?? null;
            setProblem("");
            if (!file) { setPhoto(null); return; }
            void takeFieldPhoto(file).then(taken => { if (typeof taken === "string") { setPhoto(null); setProblem(taken); } else setPhoto(taken); });
          }} />
          <span>{photo ? "Chụp lại" : "Chụp ảnh"}</span>
        </label>
      </div>
      <p className="hint-line wide">{severity === "cao" || severity === "khan" ? "Mức Cao/Khẩn cấp: quản lý thấy cảnh báo ngay trên màn hình Tuần tra. Việc nguy hiểm thì gọi điện trực tiếp." : "Phiếu vào danh sách tồn đọng của tòa."}</p>
      {problem ? <p className="hint-line wide" role="alert">{problem}</p> : null}
      <button className="primary" type="submit" disabled={pending || busy || !title.trim()}>{busy ? "Đang gửi…" : "Gửi phiếu"}</button>
      <button className="secondary" type="button" onClick={onDone}>Hủy</button>
    </form>
  );
}

function PatrolField(shared: Shared) {
  const router = useRouter();
  const { act, error, info, pending } = useAct(shared.moduleId, shared.projectId);
  const [tab, setTab] = useState(!shared.scanOnly && shared.initialTab === "phieu" ? "phieu" : "quet");
  const [pointSearch, setPointSearch] = useState("");
  const [shift, setShift] = useState(shared.data.shifts.find(row => row.code === "sang")?.code || shared.data.shifts[0]?.code || "");
  const [businessDate, setBusinessDate] = useState(today());
  const [dateReady, setDateReady] = useState(true);
  const [pointId, setPointId] = useState("");
  const [qrToken, setQrToken] = useState("");
  const [manualReason, setManualReason] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoTakenAt, setPhotoTakenAt] = useState<number | null>(null);
  const [photoError, setPhotoError] = useState("");
  useEffect(() => { setUnsaved("patrol-scan", photo || note.trim() || manualReason.trim() ? "lượt quét" : null); return () => setUnsaved("patrol-scan", null); }, [photo, note, manualReason]);
  const [submissionId, setSubmissionId] = useState("");
  const [sending, setSending] = useState(false);
  const [queued, setQueued] = useState<QueuedScan[]>([]);
  const [queueNote, setQueueNote] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [photoUrl, setPhotoUrl] = useState("");
  const [lastScan, setLastScan] = useState<{ pointId: string; submissionId: string } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const shiftKey = `ap-field-shift-${shared.userId}-${shared.projectId}`;
  const active = shared.data.points.filter((point) => point.active);
  const selectedPoint = active.find(point => point.id === pointId);
  const manualMode = Boolean(selectedPoint) && !qrToken;
  const stepOneDone = Boolean(selectedPoint) && (Boolean(qrToken) || (shared.canManualScan && manualReason.trim().length >= 8));
  const pointReady = Boolean(selectedPoint) && Boolean(photo) && (Boolean(qrToken) || (shared.canManualScan && manualReason.trim().length >= 8));
  const shiftRow = shared.data.shifts.find(row => row.code === shift);
  const shiftTimed = Boolean(shiftRow && hasShiftHours(shiftRow));
  const shiftNow = shiftRow && shiftTimed ? resolveShift(new Date(), shiftRow) : null;
  const mine = useMemo(() => shared.data.scans.filter((scan) => scan.createdBy === shared.userId), [shared.data.scans, shared.userId]);

  function chooseShift(value: string) {
    setShift(value);
    try { sessionStorage.setItem(shiftKey, value); } catch { /* the chosen shift still stays on this form */ }
  }

  async function choosePhoto(file: File | null) {
    setPhotoError("");
    if (!file) { setPhoto(null); setPhotoTakenAt(null); return; }
    const taken = await takeFieldPhoto(file);
    if (typeof taken === "string") { setPhoto(null); setPhotoTakenAt(null); setPhotoError(taken); return; }
    setPhoto(taken.file);
    setPhotoTakenAt(taken.takenAt);
  }

  async function refreshQueue() {
    setQueued(await listQueuedScans(shared.userId));
  }


  useEffect(() => {
    let stop = false;
    const load = () => {
      void (async () => {
        if (navigator.onLine) await flushQueuedScans(shared.userId);
        if (!stop) setQueued(await listQueuedScans(shared.userId));
      })();
    };
    load();
    window.addEventListener("online", load);
    return () => {
      stop = true;
      window.removeEventListener("online", load);
    };
  }, [shared.userId]);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(shiftKey);
      if (saved && shared.data.shifts.some(row => row.code === saved)) setShift(saved);
    } catch { /* the form stays on the shift already shown */ }
  }, [shiftKey, shared.data.shifts]);
  useEffect(() => {
    if (!shared.data.shifts.some(row => row.code === shift)) setShift(shared.data.shifts[0]?.code || "");
  }, [shared.data.shifts, shift]);

  useEffect(() => {
    if (!photo) { setPhotoUrl(""); return; }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  return (
    <div className="desk">
      <Banner shared={shared} title="Quét tuần tra" />
      <Notice error={error} info={info} />
      <ModuleShell
        value={tab}
        onChange={setTab}
        items={shared.scanOnly ? [{ id: "quet", label: "Quét điểm", group: "Hiện trường" }] : [
          { id: "quet", label: "Quét điểm", group: "Hiện trường" },
          { id: "phieu", label: "Mở phiếu", group: "Hiện trường" },
        ]}
      >
      {tab === "quet" && lastScan ? <ReportAtPoint key={lastScan.submissionId} point={shared.data.points.find(point => point.id === lastScan.pointId)} note={queueNote} scanSubmissionId={lastScan.submissionId} projectId={shared.projectId} act={act} pending={pending} onDone={() => { setLastScan(null); setQueueNote(""); }} /> : null}
      {tab === "quet" ? (
        <form
          className="form-card form-grid scan-form"
          onSubmit={(event) => {
            event.preventDefault();
            const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submissionId) ? submissionId : crypto.randomUUID();
            const item: QueuedScan = {
              submissionId: id,
              userId: shared.userId,
              projectId: shared.projectId,
              pointId,
              qrToken,
              manualReason: qrToken ? "" : manualReason.trim(),
              shift,
              businessDate,
              note,
              photo: photo ? photo.slice(0, photo.size, photo.type) : null,
              photoName: photo?.name || "",
              photoTakenAt: photo ? photoTakenAt : null,
              createdAt: Date.now(),
              error: "",
            };
            setSubmissionId(id);
            setPhotoError("");
            setQueueNote("");
            setSending(true);
            void (async () => {
              if (!navigator.onLine) {
                await saveQueuedScan(item);
                setQueueNote("Mất mạng. Lượt quét đang giữ trên máy, cùng mã sẽ chỉ vào sổ một lần.");
                setSubmissionId("");
                setNote("");
                setPhoto(null);
                setPointId(""); setQrToken(""); setManualReason("");
                await refreshQueue();
                setSending(false);
                return;
              }
              const result = await deliverScan(item);
              if (result.state === "waiting") {
                await saveQueuedScan(item);
                setQueueNote("Chưa tới được máy chủ. Lượt quét đang giữ trên máy.");
                setSubmissionId("");
                setNote("");
                setPhoto(null);
                setPointId(""); setQrToken(""); setManualReason("");
              } else if (result.state === "blocked") {
                const reason = result.error || "Không gửi được lượt quét.";
                await saveQueuedScan({ ...item, error: reason });
                setPhotoError(reason);
                setQueueNote(reason);
              } else {
                setSubmissionId("");
                setNote("");
                setPhoto(null);
                setPointId(""); setQrToken(""); setManualReason("");
                const warnings = (result.flags || []).filter(flag => flag !== "manual" && flag !== "late_sync").map(flag => SCAN_FLAG_LABELS[flag] || flag);
                setQueueNote(result.state === "duplicate"
                  ? result.recent ? "Điểm này bạn vừa quét trong 2 phút qua, không ghi thêm lượt." : "Lượt này đã được ghi trước đó, không cần gửi lại."
                  : `Đã ghi lượt quét.${warnings.length ? ` Lưu ý: ${warnings.join(", ")}. Lượt này sẽ được quản lý kiểm tra.` : ""}`);
                if (result.state === "sent") setLastScan({ pointId: item.pointId, submissionId: item.submissionId });
                router.refresh();
              }
              await refreshQueue();
              setSending(false);
            })();
          }}
        >
          <div className="scan-shift wide">
            <label className="labeled">
              <span>Ca đang trực</span>
              <select value={shift} onChange={(event) => chooseShift(event.target.value)}>{shared.data.shifts.length ? null : <option value="">Chưa có ca trực. Nhờ quản lý tạo ca.</option>}{shared.data.shifts.map(row => <option key={row.id} value={row.code}>{row.name}{hasShiftHours(row) ? ` · ${row.startLabel}–${row.endLabel}` : ""}</option>)}</select>
            </label>
            {shiftTimed ? null : <label className="labeled">
              <span>Ngày nghiệp vụ</span>
              <VnDateControl value={businessDate} onChange={setBusinessDate} onReady={setDateReady} required />
            </label>}
            <ShiftDateNote shiftRow={shiftRow} shiftNow={shiftNow} />
          </div>
          {shared.fromQrLink && !selectedPoint ? <p className="scan-callout wide" role="status">Bạn vừa mở tem bằng camera điện thoại nên lượt <b>chưa được ghi</b>. Bấm “Quét mã QR” bên dưới và quét lại tem.</p> : null}

          <section className={`scan-step wide${stepOneDone ? " done" : ""}`} aria-labelledby="scan-step-1">
            <h3 id="scan-step-1"><span className="scan-step-no" aria-hidden="true">{stepOneDone ? "✓" : "1"}</span>Quét tem tại điểm</h3>
            {selectedPoint && qrToken ? (
              <div className="scan-point">
                <span className="t">
                  <b>{selectedPoint.code} · {selectedPoint.name}</b>
                  <small>{[selectedPoint.zone, selectedPoint.floor ? `Tầng ${selectedPoint.floor}` : "", qrToken ? "Quét QR" : "Chọn thủ công"].filter(Boolean).join(" · ")}</small>
                </span>
                <button type="button" className="secondary slim" onClick={() => { setPointId(""); setQrToken(""); setManualReason(""); setManualOpen(false); }}>Đổi điểm</button>
              </div>
            ) : manualOpen ? null : (
              <>
                <PatrolQrScanner projectId={shared.projectId} points={shared.data.points} onDetected={(id, token) => { setPointId(id); setQrToken(token); setManualReason(""); setManualOpen(false); setQueueNote(""); }} />
                {shared.canManualScan ? (manualOpen ? null : <button className="text-button" type="button" onClick={() => setManualOpen(true)}>Tem hỏng, không quét được? Chọn điểm thủ công</button>) : null}
              </>
            )}
            {shared.canManualScan && manualOpen && !qrToken ? (
              <div className="form-grid scan-manual">
                <label className="labeled"><span>Tìm điểm</span><input type="search" value={pointSearch} onChange={event => { const value = event.target.value; setPointSearch(value); const found = matchPoints(active, value); if (found.length === 1) setPointId(found[0].id); }} placeholder="Gõ mã, tên, khu hoặc tầng" autoComplete="off" /></label>
                <label className="labeled"><span>Điểm{pointSearch.trim() ? ` (${matchPoints(active, pointSearch).length} kết quả)` : ""}</span><select value={pointId} onChange={event => setPointId(event.target.value)}><option value="">Chọn điểm</option>{(pointSearch.trim() ? matchPoints(active, pointSearch) : active).map(point => <option key={point.id} value={point.id}>{point.code} · {point.floor && point.floor.length > 3 ? point.floor : point.name}</option>)}</select></label>
                <label className="labeled"><span>Lý do không quét được</span><input value={manualReason} maxLength={200} onChange={event => setManualReason(event.target.value)} placeholder="Ví dụ: tem QR bị bong, mờ" /></label>
                {manualReason.trim() && manualReason.trim().length < 8 ? <p className="hint-line wide">Ghi rõ hơn, ít nhất 8 ký tự.</p> : null}
                <button className="text-button" type="button" onClick={() => { setManualOpen(false); setPointId(""); setManualReason(""); setPointSearch(""); }}>Quay lại quét QR</button>
              </div>
            ) : null}
          </section>

          <section className={`scan-step wide${photo ? " done" : ""}${stepOneDone ? "" : " locked"}`} aria-labelledby="scan-step-2">
            <h3 id="scan-step-2"><span className="scan-step-no" aria-hidden="true">{photo ? "✓" : "2"}</span>Chụp ảnh khu vực</h3>
            {photo && photoUrl ? (
              <div className="scan-photo">
                <img src={photoUrl} alt="Ảnh vừa chụp tại điểm" />
                <label className="file-pick secondary">
                  <input key={`${photo.name}-${photo.size}`} type="file" aria-label="Chụp lại ảnh tại chỗ" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => void choosePhoto(event.target.files?.[0] ?? null)} />
                  <span>Chụp lại</span>
                </label>
              </div>
            ) : (
              <label className={`file-pick scan-photo-button${stepOneDone ? "" : " disabled"}`}>
                <input key="none" type="file" aria-label="Chụp ảnh tại chỗ" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={!stepOneDone} onChange={(event) => void choosePhoto(event.target.files?.[0] ?? null)} />
                <span><Icon name="camera" size={20} /> {stepOneDone ? "Mở camera chụp ảnh" : "Làm bước 1 trước"}</span>
              </label>
            )}
            <p className="hint-line">Chụp ngay tại điểm bằng camera, thấy rõ khu vực{manualMode ? " và tem bị hỏng" : ""}. Không nhận ảnh cũ trong thư viện.</p>
            {photoError ? <p className="scan-error" role="alert">{photoError}</p> : null}
          </section>

          <section className={`scan-step wide${stepOneDone && photo ? "" : " locked"}`} aria-labelledby="scan-step-3">
            <h3 id="scan-step-3"><span className="scan-step-no" aria-hidden="true">3</span>Gửi lượt</h3>
            <label className="labeled">
              <span>Ghi chú (không bắt buộc)</span>
              <input value={note} maxLength={240} onChange={(event) => setNote(event.target.value)} placeholder="Ví dụ: cửa thoát hiểm đã khóa" />
            </label>
          </section>
          {queueNote && !lastScan ? <p className="scan-callout wide" role="status">{queueNote}</p> : null}
          <button className="primary" disabled={pending || sending || !pointReady || !dateReady || !shift} aria-describedby={pointReady ? undefined : "scan-lock"} type="submit">
            {sending ? "Đang gửi…" : "Gửi lượt quét"}
          </button>
          {!pointReady ? (
            <p className="hint-line wide" id="scan-lock">
              {!active.length ? "Tòa này chưa có điểm tuần tra đang mở." : !selectedPoint ? "Bước 1: quét tem tại điểm." : !qrToken && manualReason.trim().length < 8 ? "Ghi lý do chọn thủ công." : "Bước 2: chụp ảnh khu vực."}
            </p>
          ) : null}
          <button className="text-button wide" type="button" onClick={() => setHelpOpen((open) => !open)}>{helpOpen ? "Thu gọn" : "Cách tính lượt quét"}</button>
          {helpOpen ? <p className="hint-line wide">Chỉ nút “Quét mã QR” trong trang này mới ghi được lượt; mở tem bằng camera điện thoại hay link đã lưu thì không. Mỗi lượt cần ảnh chụp ngay tại điểm. Mất mạng thì lượt được giữ trên máy với đúng giờ quét và tự gửi khi có mạng, chỉ vào sổ một lần. Quét lại cùng điểm trong 2 phút không tính thêm. Quét ngoài giờ ca vẫn lưu nhưng không tính vào độ phủ.</p> : null}
          {queued.length ? (
            <div className="scan-held">
              <h2>Đang giữ trên máy</h2>
              <p className="hint-line">{queued.length} lượt chưa vào sổ. Lượt bị từ chối giữ nguyên và không tự gửi lại.</p>
              {queued.map((item) => (
                <div key={item.submissionId} className="it static">
                  <span className="t">
                    <b>{showVnDate(item.businessDate)} · {shared.data.shifts.find(row => row.code === item.shift)?.name || item.shift}</b>
                    <small>{item.error || "Chờ mạng"}{item.note ? ` · ${item.note}` : ""}</small>
                  </span>
                  <span className="scan-actions">
                    <button
                      className="primary"
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        setSending(true);
                        void deliverScan(item).then(async (result) => {
                          if (result.state === "sent" || result.state === "duplicate") await removeQueuedScan(item.submissionId);
                          else if (result.state === "blocked") await saveQueuedScan({ ...item, error: result.error || "Không gửi được lượt quét." });
                          else await saveQueuedScan({ ...item, error: "" });
                          await refreshQueue();
                          setSending(false);
                          if (result.state === "sent" || result.state === "duplicate") router.refresh();
                        });
                      }}
                    >
                      Gửi lại
                    </button>
                    <button className="secondary" type="button" onClick={() => { void removeQueuedScan(item.submissionId).then(refreshQueue); }}>
                      Bỏ lượt
                    </button>
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </form>
      ) : null}
      {tab === "phieu" ? <IssueForm act={act} pending={pending} /> : null}
      {tab === "quet" ? (
        <section className="panel pad">
          <ShiftProgress projectId={shared.projectId} points={active} routes={shared.data.routes} date={shiftNow ? shiftNow.businessDate : businessDate} shift={shift} shiftName={shiftRow?.name || shift} refreshKey={lastScan?.submissionId || ""} />
        </section>
      ) : null}
      {tab === "quet" ? (
        <section className="panel pad">
          <h2>Lượt của tôi trong ca này</h2>
          <ShiftScans scans={mine.filter(scan => scan.shift === shift && (!shiftNow || scan.businessDate === shiftNow.businessDate) && (shiftNow || scan.businessDate === businessDate))} total={active.length} />
          <details className="scan-history">
            <summary>Lịch sử lượt quét</summary>
            <ScanList scans={mine} shifts={shared.data.shifts} total={shared.data.scanTotal} projectId={shared.projectId} />
          </details>
        </section>
      ) : null}
      </ModuleShell>
    </div>
  );
}

function PhotoButton({ photoKey }: { photoKey: string }) {
  const [error, setError] = useState("");
  return <>
    <button className="open" type="button" onClick={() => {
      setError("");
      void fetch(`/api/field-photo?key=${encodeURIComponent(photoKey)}`)
        .then((response) => response.json())
        .then((data: { url?: string; error?: string }) => {
          if (data.url) window.open(data.url, "_blank", "noopener,noreferrer");
          else setError(data.error || "Không mở được ảnh.");
        }, () => setError("Không mở được ảnh."));
    }}>Xem ảnh</button>
    {error ? <small role="alert">{error}</small> : null}
  </>;
}

function PointScans({ projectId, date, shift, pointId }: { projectId: string; date: string; shift: string; pointId: string }) {
  const [scans, setScans] = useState<Scan[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams({ projectId, date, shift, pointId });
    void fetch(`/api/patrol-scans?${params}`, { cache: "no-store" })
      .then(async response => {
        const body = await response.json().catch(() => ({})) as { scans?: Scan[]; error?: string };
        if (!alive) return;
        if (!response.ok || !Array.isArray(body.scans)) setError(body.error || "Không tải được lượt quét.");
        else setScans(body.scans);
      }, () => { if (alive) setError("Không tải được lượt quét."); });
    return () => { alive = false; };
  }, [projectId, date, shift, pointId]);
  if (error) return <p className="error wide" role="alert">{error}</p>;
  if (!scans) return <p className="hint-line wide" role="status">Đang tải lượt quét…</p>;
  return (
    <div className="list point-scans" style={{ marginLeft: 24 }}>
      {scans.map(scan => (
        <div key={scan.id} className="it static">
          <span className="t">
            <b>{scan.createdName} · {scan.scannedAt ? formatVnDateTime(scan.scannedAt) : ""}</b>
            <small>{scan.scanMethod === "qr" ? "Quét QR trong app" : `Chọn thủ công${scan.manualReason ? `: ${scan.manualReason}` : ""}`}{scan.note ? ` · ${scan.note}` : ""}{(scan.flags || []).filter(flag => flag !== "manual").length ? ` · ${(scan.flags || []).filter(flag => flag !== "manual").map(flag => SCAN_FLAG_LABELS[flag] || flag).join(", ")}` : ""}</small>
          </span>
          {scan.photoKey ? <PhotoButton photoKey={scan.photoKey} /> : <span className="pill warn">Không có ảnh</span>}
        </div>
      ))}
    </div>
  );
}

function PatrolAlerts({ alerts, act, pending }: { alerts: PatrolAlert[]; act: Act; pending: boolean }) {
  if (!alerts.length) return null;
  return (
    <section className="panel pad patrol-alerts" aria-labelledby="patrol-alerts-title">
      <h2 id="patrol-alerts-title">Cảnh báo tuần tra · {alerts.length}</h2>
      <div className="list">
        {alerts.map(alert => {
          const missing = Array.isArray(alert.detail.missing) ? (alert.detail.missing as unknown[]).map(String) : [];
          return (
            <div key={alert.id} className="it static">
              <span className="t">
                <b>{alert.title}</b>
                <small>{alert.kind === "missed_round" ? `Chưa quét: ${missing.join(", ")}${Number(alert.detail.missingCount) > missing.length ? "…" : ""}` : `Báo bởi ${String(alert.detail.by || "")}`} · {formatVnDateTime(alert.createdAt)}</small>
              </span>
              <span className={`pill ${alert.kind === "issue" ? "warn" : ""}`}>{alert.kind === "issue" ? "Sự cố" : "Vòng thiếu điểm"}</span>
              <button className="secondary slim" type="button" disabled={pending} onClick={() => void act("alert.seen", { id: alert.id })}>Đã xem</button>
            </div>
          );
        })}
      </div>
      {alerts.length > 1 ? <button className="secondary" type="button" disabled={pending} onClick={() => void act("alert.seen", { id: "all" })}>Đã xem tất cả</button> : null}
    </section>
  );
}

function pointPlace(point: Point) { return point.floor && point.floor.length > 3 ? point.floor : point.name; }
/** Mô tả ngắn chỗ của điểm trong một khu: bỏ phần tên khu đã ghi ở tiêu đề nhóm. */
function pointSpot(point: Point) {
  const place = pointPlace(point);
  return place.startsWith(`${point.name} · `) ? place.slice(point.name.length + 3) : place;
}
/** Tên tuyến dễ đọc: tên nhập máy (mã) thì đổi thành “Tuyến n”, kèm các khu trong tuyến. */
function routeLabel(route: RouteRow, index: number, points: Point[]) {
  const inRoute = points.filter(point => route.pointIds.includes(point.id));
  const areas = [...new Set(inRoute.map(point => point.name).filter(Boolean))].slice(0, 2).join(", ");
  const name = /^[A-Z]{2,4}[0-9a-f]{6,}$/i.test(route.name) ? `Tuyến ${index + 1}` : route.name;
  return `${name}${route.zone ? ` · ${route.zone}` : areas ? ` · ${areas}` : ""} (${inRoute.length} điểm)`;
}

type ProgressPoint = { pointId: string; valid: number; mine: boolean; lastAt: string };

function ShiftProgress({ projectId, points, routes, date, shift, shiftName, refreshKey }: { projectId: string; points: Point[]; routes: RouteRow[]; date: string; shift: string; shiftName: string; refreshKey: string }) {
  const routeKey = `patrol-route:${projectId}`;
  const [routeId, setRouteId] = useState("");
  const [view, setView] = useState<"all" | "todo" | "done">("all");
  const [progress, setProgress] = useState<Map<string, ProgressPoint> | null>(null);
  const [error, setError] = useState("");
  const [loadedAt, setLoadedAt] = useState("");
  const [tick, setTick] = useState(0);
  useEffect(() => { try { const saved = localStorage.getItem(routeKey) || ""; if (routes.some(route => route.id === saved)) setRouteId(saved); } catch { /* giữ tất cả điểm */ } }, [routeKey, routes]);
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible") setTick(value => value + 1); };
    const timer = window.setInterval(again, 60_000);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", again); window.removeEventListener("online", again); };
  }, []);
  useEffect(() => {
    if (!date || !shift) return;
    let alive = true;
    const params = new URLSearchParams({ projectId, date, shift });
    void fetch(`/api/patrol-progress?${params}`, { cache: "no-store" })
      .then(async response => {
        const body = await response.json().catch(() => ({})) as { points?: ProgressPoint[]; error?: string };
        if (!alive) return;
        if (!response.ok || !Array.isArray(body.points)) { setError(body.error || "Không tải được tiến độ ca."); return; }
        setError(""); setProgress(new Map(body.points.map(item => [item.pointId, item])));
        setLoadedAt(new Date().toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }));
      }, () => { if (alive) setError("Mất mạng: chưa cập nhật được tiến độ ca."); });
    return () => { alive = false; };
  }, [projectId, date, shift, refreshKey, tick]);
  const route = routes.find(item => item.id === routeId);
  const scope = route ? points.filter(point => route.pointIds.includes(point.id)) : points;
  const isDone = (point: Point) => (progress?.get(point.id)?.valid || 0) > 0;
  const done = scope.filter(isDone);
  const todo = scope.filter(point => !isDone(point));
  const shown = view === "todo" ? todo : view === "done" ? done : scope;
  // Khu (C14B, C15B…) → block (từ 3 điểm trở lên); sảnh, hầm, nhà xe lẻ gom vào “Sảnh, hầm, khu chung”.
  const zoneSize = new Map<string, number>();
  for (const point of scope) zoneSize.set(`${point.name}|${point.zone}`, (zoneSize.get(`${point.name}|${point.zone}`) || 0) + 1);
  const isBlock = (point: Point) => Boolean(point.zone) && (zoneSize.get(`${point.name}|${point.zone}`) || 0) >= 3;
  const blockOf = (point: Point) => isBlock(point) ? point.zone : "Sảnh, hầm, khu chung";
  const tileLabel = (point: Point) => {
    if (!isBlock(point) && point.zone) return point.zone;
    let spot = pointSpot(point);
    if (isBlock(point) && spot.startsWith(`${point.zone} · `)) spot = spot.slice(point.zone.length + 3);
    return spot.replace(/^Tầng\s*/i, "T").replace(/^Thượng$/i, "Mái");
  };
  const areas = new Map<string, Map<string, Point[]>>();
  const order = (a: Point, b: Point) => Number(!isBlock(a)) - Number(!isBlock(b)) || blockOf(a).localeCompare(blockOf(b), "vi", { numeric: true }) || tileLabel(a).localeCompare(tileLabel(b), "vi", { numeric: true });
  for (const point of [...shown].sort(order)) {
    const area = point.name || "Khác";
    const blocks = areas.get(area) ?? new Map<string, Point[]>();
    blocks.set(blockOf(point), [...(blocks.get(blockOf(point)) || []), point]);
    areas.set(area, blocks);
  }
  const blockTotals = new Map<string, { all: number; done: number }>();
  for (const point of scope) {
    const key = `${point.name}|${blockOf(point)}`;
    const item = blockTotals.get(key) ?? { all: 0, done: 0 };
    item.all += 1; if (isDone(point)) item.done += 1;
    blockTotals.set(key, item);
  }
  const percent = scope.length ? Math.round((done.length / scope.length) * 100) : 0;
  const time = (value: string) => value ? new Date(value).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }) : "";
  return <div className="patrol-progress">
    <div className="patrol-progress-head">
      <h2>Tiến độ {shiftName}</h2>
      <button className="text-button" type="button" onClick={() => setTick(value => value + 1)}>Làm mới</button>
    </div>
    {routes.length ? <label className="labeled"><span>Tuyến của tôi</span><select value={routeId} onChange={event => { setRouteId(event.target.value); try { localStorage.setItem(routeKey, event.target.value); } catch { /* không lưu được thì thôi */ } }}><option value="">Tất cả điểm ({points.length})</option>{routes.map((item, index) => <option key={item.id} value={item.id}>{routeLabel(item, index, points)}</option>)}</select></label> : null}
    {progress ? <>
      <div className="patrol-progress-summary">
        <div className="patrol-progress-big"><b>{done.length}</b><span>/{scope.length} điểm</span></div>
        <div className="patrol-progress-side"><span className="ok">{percent}% xong</span><span>còn {todo.length} điểm</span></div>
        <div className="patrol-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={`Đã quét ${percent}% điểm`}><span style={{ width: `${percent}%` }} /></div>
      </div>
      <div className="patrol-progress-tabs" role="tablist" aria-label="Lọc điểm">
        {([["all", `Tất cả`], ["todo", `Còn ${todo.length}`], ["done", `Xong ${done.length}`]] as const).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? "on" : ""} onClick={() => setView(id)}>{label}</button>)}
      </div>
      <p className="patrol-progress-legend" aria-hidden="true"><span className="tile-dot todo" /> Chưa quét <span className="tile-dot done" /> Đã quét <span className="tile-dot mine" /> Bạn quét</p>
      {shown.length === 0 ? <p className="hint-line">{view === "todo" ? (scope.length ? "Đã quét đủ tất cả điểm trong ca này. 🎉" : "Chưa có điểm nào.") : "Chưa quét điểm nào trong ca này."}</p> : [...areas.entries()].map(([area, blocks]) => (
        <section key={area} className="patrol-progress-area">
          {areas.size > 1 || !route ? <h3>{area}</h3> : null}
          {[...blocks.entries()].map(([block, list]) => {
            const total = blockTotals.get(`${area}|${block}`) ?? { all: list.length, done: 0 };
            const common = block === "Sảnh, hầm, khu chung";
            const complete = total.done === total.all;
            return <details key={`${view}:${area}:${block}`} className={`patrol-progress-group${complete ? " complete" : ""}`} open={!common || blocks.size === 1}>
              <summary>
                <span className="name">{block}</span>
                <span className={`count${complete ? " ok" : ""}`}>{complete ? "✓ " : ""}{total.done}/{total.all}</span>
                <span className="mini" aria-hidden="true"><span style={{ width: `${total.all ? Math.round(total.done / total.all * 100) : 0}%` }} /></span>
              </summary>
              <ul className={`patrol-tiles${common ? " wide" : ""}`}>{list.map(point => {
                const item = progress.get(point.id);
                const ok = isDone(point);
                const label = tileLabel(point);
                return <li key={point.id} className={`patrol-tile${ok ? " done" : ""}${item?.mine ? " mine" : ""}`} title={`${point.code} · ${pointPlace(point)}`} aria-label={`${pointPlace(point)}, ${ok ? `đã quét lúc ${time(item?.lastAt || "")}${item?.mine ? " bởi bạn" : ""}` : "chưa quét"}`}>
                  <b>{label}</b>
                  <small>{ok ? `✓ ${time(item?.lastAt || "")}` : "Chưa"}</small>
                </li>;
              })}</ul>
            </details>;
          })}
        </section>
      ))}
      <p className="hint-line">Tính lượt hợp lệ của cả ca{loadedAt ? `, cập nhật ${loadedAt}` : ""}. Lượt ngoài giờ ca không tính.</p>
    </> : error ? null : <p className="hint-line" role="status">Đang tải tiến độ ca…</p>}
    {error ? <p className="scan-error" role="alert">{error}</p> : null}
  </div>;
}

function matchPoints(points: Point[], query: string): Point[] {
  const words = ticketSearch(query).split(/\s+/).filter(Boolean);
  if (!words.length) return points;
  return points.filter(point => { const text = ticketSearch([point.code, point.name, point.zone, point.floor].join(" ")); return words.every(word => text.includes(word)); }).slice(0, 60);
}

function ShiftScans({ scans, total }: { scans: Scan[]; total: number }) {
  if (!scans.length) return <p className="hint-line">Chưa có lượt nào trong ca này.</p>;
  const points = new Set(scans.filter(scan => isValidScan(scan.flags)).map(scan => scan.pointId)).size;
  const sorted = [...scans].sort((a, b) => (b.scannedAt || b.createdAt).localeCompare(a.scannedAt || a.createdAt));
  return <div className="list">
    <p className="hint-line"><b>{points}</b>{total ? `/${total}` : ""} điểm đã tính · {scans.length} lượt</p>
    {sorted.map(scan => {
      const flags = (scan.flags || []).filter(flag => flag !== "manual");
      return <div key={scan.id} className="it static">
        <span className="t">
          <b>{scan.pointCode}</b>
          <small>{new Date(scan.scannedAt || scan.createdAt).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" })} · {scan.scanMethod === "qr" ? "Quét QR" : "Chọn thủ công"}</small>
          {flags.length ? <small className="scan-flags">{flags.map(flag => SCAN_FLAG_LABELS[flag] || flag).join(" · ")}</small> : null}
        </span>
        {scan.photoKey ? <PhotoButton photoKey={scan.photoKey} /> : null}
      </div>;
    })}
  </div>;
}

function ScanList({ scans, shifts, total, projectId }: { scans: Scan[]; shifts: ShiftRow[]; total: number; projectId: string }) {
  const [items, setItems] = useState(scans);
  const [all, setAll] = useState(total);
  const [hasMore, setHasMore] = useState(total > scans.length);
  const [filterDate, setFilterDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  useEffect(() => {
    requestId.current += 1;
    if (filterDate) void loadPage(filterDate, null, true);
    else { setItems(scans); setAll(total); setHasMore(total > scans.length); setError(""); }
    return () => { requestId.current += 1; };
  }, [scans, total, projectId]);
  async function loadPage(date: string, before: Scan | null, replace: boolean) {
    const currentRequest = ++requestId.current;
    if (replace) { setItems([]); setAll(0); setHasMore(false); }
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ projectId });
      if (date) params.set("date", date);
      if (before) { params.set("beforeAt", before.createdAt); params.set("beforeId", before.id); }
      const response = await fetch(`/api/patrol-scans?${params}`, { cache: "no-store" });
      const payload = await response.json() as { scans?: Scan[]; total?: number; hasMore?: boolean; error?: string };
      if (currentRequest !== requestId.current) return;
      if (!response.ok || !Array.isArray(payload.scans) || typeof payload.total !== "number" || typeof payload.hasMore !== "boolean") throw new Error(payload.error || "Không tải được lịch sử quét.");
      setAll(payload.total);
      setHasMore(payload.hasMore);
      setItems(current => {
        if (replace) return payload.scans!;
        const known = new Set(current.map(scan => scan.id));
        const next = payload.scans!.filter(scan => !known.has(scan.id));
        return next.length ? [...current, ...next] : current;
      });
    } catch (cause) { if (currentRequest === requestId.current) setError(cause instanceof Error ? cause.message : "Không tải được lịch sử quét."); }
    finally { if (currentRequest === requestId.current) setLoading(false); }
  }
  function clearFilter() {
    requestId.current += 1;
    setFilterDate(""); setItems(scans); setAll(total); setHasMore(total > scans.length); setLoading(false); setError("");
  }
  function loadMore() {
    if (loading || !hasMore || !items.length) return;
    void loadPage(filterDate, items[items.length - 1], false);
  }
  return (
    <div className="list">
      <div className="scan-history-toolbar"><label className="labeled"><span>Lọc lượt quét theo ngày</span><VnDateControl key={filterDate || "all"} value={filterDate} ariaLabel="Ngày lọc lượt quét, ngày/tháng/năm" onChange={date => { if (date !== filterDate) { setFilterDate(date); void loadPage(date, null, true); } }} /></label>{filterDate ? <button className="secondary" type="button" onClick={clearFilter}>Xem tất cả</button> : null}</div>
      {loading && items.length === 0 ? <p className="hint-line" role="status">Đang tìm lượt quét…</p> : null}
      {!loading && items.length === 0 ? <EmptyNote title={filterDate ? "Không có lượt quét trong ngày này" : "Chưa có lượt quét"} hint={filterDate ? `Ngày ${showVnDate(filterDate)} chưa có lượt của bạn. Chọn ngày khác hoặc xem tất cả.` : "Lượt đã gửi hiện ở đây."} /> : null}
      {hasMore ? <p className="hint-line">Đang hiện {items.length}/{all} lượt của bạn, mới nhất trước.</p> : null}
      {all > 80 && !hasMore && items.length > 0 ? <p className="hint-line" role="status">Đã đến lượt cũ nhất trong lần xem này. Làm mới trang để xem lượt mới.</p> : null}
      {items.map((scan) => (
        <div key={scan.id} className="it static">
          <span className="t">
            <b>{scan.pointCode}</b>
            <small>
              {showVnDate(scan.businessDate)} · {shifts.find(row => row.code === scan.shift)?.name || scan.shift}{scan.scannedAt ? ` · ${formatVnDateTime(scan.scannedAt)}` : ""} · {scan.scanMethod === "qr" ? "Quét QR" : `Chọn thủ công${scan.manualReason ? `: ${scan.manualReason}` : ""}`}
            </small>
            {(scan.flags || []).filter(flag => flag !== "manual").length ? <small className="scan-flags">{(scan.flags || []).filter(flag => flag !== "manual").map(flag => SCAN_FLAG_LABELS[flag] || flag).join(" · ")}</small> : null}
          </span>
          {scan.photoKey ? <PhotoButton photoKey={scan.photoKey} /> : null}
        </div>
      ))}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {hasMore ? <button className="open" type="button" disabled={loading} onClick={loadMore}>{loading ? "Đang tải…" : "Xem thêm lượt cũ"}</button> : null}
    </div>
  );
}

const TICKET_STATUS = { new: "Mới", doing: "Đang xử lý", done: "Xong" };

function ticketSearch(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
}

function CsAdmin(shared: Shared) {
  const { act, error, info, pending } = useAct(shared.moduleId, shared.projectId);
  const [tab, setTab] = useState("hang");
  const [clock, setClock] = useState(0);
  const storageKey = `ap-ticket-filters-${shared.userId}-${shared.projectId}`;
  const [filtersReady, setFiltersReady] = useState("");
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [attentionFilter, setAttentionFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "{}") as Record<string, unknown>;
      const linked = ["new", "doing", "done", "open", "all"].includes(shared.initialFilters.status) || ["cao", "thuong", "all"].includes(shared.initialFilters.priority) || ["waiting", "overdue", "all"].includes(shared.initialFilters.attention) || ["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"].includes(shared.initialFilters.category) || Boolean(shared.initialFilters.q);
      setStatus(linked ? ["new", "doing", "done", "open", "all"].includes(shared.initialFilters.status) ? shared.initialFilters.status : "all" : typeof saved.status === "string" && ["new", "doing", "done", "open", "all"].includes(saved.status) ? saved.status : "all");
      setQuery(linked ? shared.initialFilters.q.slice(0, 160) : typeof saved.query === "string" ? saved.query.slice(0, 160) : "");
      setPriority(linked ? ["cao", "thuong"].includes(shared.initialFilters.priority) ? shared.initialFilters.priority : "all" : saved.priority === "cao" || saved.priority === "thuong" ? saved.priority : "all");
      setCategoryFilter(linked ? ["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"].includes(shared.initialFilters.category) ? shared.initialFilters.category : "all" : typeof saved.category === "string" && ["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"].includes(saved.category) ? saved.category : "all");
      setAttentionFilter(linked ? ["waiting", "overdue"].includes(shared.initialFilters.attention) ? shared.initialFilters.attention : "all" : saved.attention === "waiting" || saved.attention === "overdue" ? saved.attention : "all");
    } catch { setStatus("all"); setQuery(""); setPriority("all"); setCategoryFilter("all"); setAttentionFilter("all"); }
    setFiltersReady(storageKey);
  }, [storageKey, shared.initialFilters.status, shared.initialFilters.priority, shared.initialFilters.attention, shared.initialFilters.category, shared.initialFilters.q]);
  useEffect(() => {
    if (filtersReady !== storageKey) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ status, query, priority, category: categoryFilter, attention: attentionFilter })); } catch {}
    const params = new URLSearchParams(window.location.search);
    for (const key of ["status", "priority", "attention", "category", "q"]) params.delete(key);
    if (status !== "all") params.set("status", status);
    if (priority !== "all") params.set("priority", priority);
    if (attentionFilter !== "all") params.set("attention", attentionFilter);
    if (categoryFilter !== "all") params.set("category", categoryFilter);
    if (query.trim()) params.set("q", query.trim());
    const next = `${window.location.pathname}${params.size ? `?${params.toString()}` : ""}${window.location.hash}`;
    if (next !== window.location.pathname + window.location.search + window.location.hash) window.history.replaceState(window.history.state, "", next);
  }, [storageKey, filtersReady, status, query, priority, categoryFilter, attentionFilter]);
  useEffect(() => {
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  function chooseStatus(value: string) {
    setStatus(value);
  }
  const sla = {
    responseHours: parseTicketSla(shared.data.settings.find(row => row.key === "first_response_hours")?.value),
    resolutionHours: parseTicketSla(shared.data.settings.find(row => row.key === "resolution_hours")?.value),
  };
  const attention = new Map(shared.data.tickets.map(ticket => [ticket.id, ticketAttention(ticket, sla, clock)]));
  const waitingCount = [...attention.values()].filter(item => item.awaitingResponse).length;
  const overdueCount = [...attention.values()].filter(item => item.responseOverdue || item.resolutionOverdue).length;
  const rows = shared.data.tickets.filter(ticket =>
    (status === "all" || status === "open" && ticket.status !== "done" || ticket.status === status) &&
    (priority === "all" || ticket.priority === priority) &&
    (categoryFilter === "all" || ticket.category === categoryFilter) &&
    (attentionFilter === "all" || (attentionFilter === "waiting" && attention.get(ticket.id)?.awaitingResponse) || (attentionFilter === "overdue" && (attention.get(ticket.id)?.responseOverdue || attention.get(ticket.id)?.resolutionOverdue))) &&
    ticketSearch(`${ticket.unit} ${ticket.title} ${ticket.category || ""} ${ticket.assignee}`).includes(ticketSearch(query.trim()))
  ).sort((a, b) => Number(Boolean(attention.get(b.id)?.responseOverdue || attention.get(b.id)?.resolutionOverdue)) - Number(Boolean(attention.get(a.id)?.responseOverdue || attention.get(a.id)?.resolutionOverdue)) || (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) || (a.priority === "cao" ? 0 : 1) - (b.priority === "cao" ? 0 : 1) || b.createdAt.localeCompare(a.createdAt));
  const selected = shared.data.tickets.find(ticket => ticket.id === selectedId);
  return (
    <div className="desk">
      <Banner shared={shared} title="Chăm sóc cư dân" />
      <Notice error={error} info={info} />
      <ModuleShell
        value={tab}
        onChange={setTab}
        items={[
          { id: "hang", label: "Hàng chờ", group: "Cư dân" },
          { id: "nhom", label: "Nhóm việc", group: "Cư dân" },
          ...(shared.canManageTickets ? [{ id: "han", label: "Thời hạn", group: "Cư dân" }] : []),
        ]}
      >
        {tab === "hang" ? (
          <>
            <div className="ticket-toolbar">
              <div><h2>Yêu cầu cư dân</h2>{shared.data.tickets.length ? <p role="status">{rows.length} / {shared.data.tickets.length} yêu cầu · {shared.data.tickets.filter(item => item.status !== "done" && !item.assignee).length} chưa phân công · {waitingCount} chờ phản hồi{sla.responseHours || sla.resolutionHours ? ` · ${overdueCount} quá hạn` : ""}</p> : null}</div>
              <button type="button" className={creating ? "secondary" : "primary"} aria-expanded={creating} aria-controls="ticket-create" onClick={() => setCreating(value => !value)}>{creating ? "Đóng biểu mẫu" : "Tạo yêu cầu"}</button>
            </div>
            <section id="ticket-create" hidden={!creating} aria-labelledby="ticket-create-title">
              <h3 id="ticket-create-title">Yêu cầu mới</h3>
              <TicketForm act={act} pending={pending} draftKey={ticketDraftKey(shared.userId, shared.projectId, "admin")} onCreated={() => setCreating(false)} />
            </section>
            <div className={`ticket-workspace${selected ? " ticket-is-open" : ""}`}>
              <section className="panel ticket-queue" aria-label="Danh sách yêu cầu">
                <div className="ticket-filters">
                  <label className="labeled"><span>Tìm yêu cầu</span><input type="search" value={query} placeholder="Mã căn, tiêu đề, người xử lý…" onChange={event => setQuery(event.target.value)} /></label>
                  <label className="labeled"><span>Trạng thái</span><select value={status} onChange={event => chooseStatus(event.target.value)}><option value="all">Tất cả</option><option value="open">Chưa xong</option>{Object.entries(TICKET_STATUS).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
                  <label className="labeled"><span>Ưu tiên</span><select value={priority} onChange={event => setPriority(event.target.value)}><option value="all">Tất cả</option><option value="cao">Cao</option><option value="thuong">Thường</option></select></label>
                  <label className="labeled"><span>Nhóm việc</span><select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="all">Tất cả</option>{["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"].map(item => <option key={item}>{item}</option>)}</select></label>
                  <label className="labeled"><span>Cần chú ý</span><select value={attentionFilter} onChange={event => setAttentionFilter(event.target.value)}><option value="all">Tất cả</option><option value="waiting">Chờ phản hồi</option>{sla.responseHours || sla.resolutionHours ? <option value="overdue">Quá hạn</option> : null}</select></label>
                </div>
                {status !== "all" || priority !== "all" || categoryFilter !== "all" || attentionFilter !== "all" || query ? <div className="ticket-filter-summary"><span>Đang lọc · {rows.length} yêu cầu phù hợp</span><button type="button" className="secondary" onClick={() => { setQuery(""); setStatus("all"); setPriority("all"); setCategoryFilter("all"); setAttentionFilter("all"); }}>Xóa lọc</button></div> : null}
                {rows.length ? <ul className="ticket-items">{rows.map(ticket => <li key={ticket.id}>
                  <button type="button" disabled={pending} aria-current={selectedId === ticket.id ? "true" : undefined} onClick={() => setSelectedId(ticket.id)}>
                    <span className="ticket-item-meta"><span>{ticket.unit}</span><TicketStatus status={ticket.status} /></span>
                    <strong>{ticket.title}</strong><small>{ticket.category || "Khác"} · {ticket.priority === "cao" ? "Ưu tiên cao · " : ""}{ticket.assignee || "Chưa phân công"}{attention.get(ticket.id)?.responseOverdue ? " · Quá hạn phản hồi" : attention.get(ticket.id)?.resolutionOverdue ? " · Quá hạn xử lý" : attention.get(ticket.id)?.awaitingResponse ? ` · Chờ phản hồi ${attention.get(ticket.id)?.waitingHours ?? 0} giờ` : ""}</small>
                  </button>
                </li>)}</ul> : <div className="empty-state"><h3>{shared.data.tickets.length ? "Không tìm thấy yêu cầu" : "Chưa có yêu cầu"}</h3><p>{shared.data.tickets.length ? "Thử từ khóa hoặc trạng thái khác." : "Yêu cầu cư dân của tòa này hiện ở đây. Nhận yêu cầu qua điện thoại hoặc tại quầy thì bấm \"Tạo yêu cầu\" để ghi thay cư dân."}</p>{shared.data.tickets.length ? <button type="button" className="secondary" onClick={() => { setQuery(""); chooseStatus("all"); setPriority("all"); setCategoryFilter("all"); setAttentionFilter("all"); }}>Xóa bộ lọc</button> : null}</div>}
              </section>
              <section className="ticket-detail" aria-label="Chi tiết yêu cầu">
                {selected ? <><button type="button" className="secondary ticket-back" onClick={() => setSelectedId(null)}>← Về danh sách</button><div className="panel pad"><p className="hint-line">{attention.get(selected.id)?.firstResponseAt ? `Phản hồi đầu tiên: ${formatVnDateTime(attention.get(selected.id)!.firstResponseAt!)}` : "Chưa có phản hồi công khai từ người khác."}{attention.get(selected.id)?.responseOverdue ? " · Quá hạn phản hồi" : ""}{attention.get(selected.id)?.resolutionOverdue ? " · Quá hạn xử lý" : ""}</p></div><TicketBoard key={selected.id} tickets={[selected]} staff pending={pending} onAct={act} /></> : <div className="panel empty-state"><Icon name="list" size={24} /><h3>Chọn một yêu cầu</h3><p>Xem nội dung, phân công và trao đổi với cư dân tại đây.</p></div>}
              </section>
            </div>
          </>
        ) : tab === "nhom" ? (
          <GroupPane rows={shared.data.groups.filter((row) => row.moduleId === "cs-admin")} act={act} pending={pending} />
        ) : (
          <CsSlaSettings key={shared.projectId} rows={shared.data.settings} act={act} pending={pending} />
        )}
      </ModuleShell>
    </div>
  );
}

function CsSlaSettings({ rows, act, pending }: { rows: SettingRow[]; act: Act; pending: boolean }) {
  const responseSaved = rows.find(row => row.key === "first_response_hours")?.value || "";
  const resolutionSaved = rows.find(row => row.key === "resolution_hours")?.value || "";
  const [responseHours, setResponseHours] = useState(responseSaved);
  const [resolutionHours, setResolutionHours] = useState(resolutionSaved);
  useEffect(() => { setResponseHours(responseSaved); setResolutionHours(resolutionSaved); }, [responseSaved, resolutionSaved]);
  return <section className="panel pad">
    <h2>Thời hạn CSKH</h2>
    <p className="hint-line">Đặt riêng cho dự án đang chọn. Hệ thống tính giờ liên tục từ lúc tạo phiếu; để trống nghĩa là chưa áp dụng cảnh báo. Chỉ tài khoản quản lý CSKH được sửa.</p>
    <form className="form-card form-grid" onSubmit={event => { event.preventDefault(); if (!pending) void act("sla.save", { responseHours, resolutionHours }); }}>
      <label className="labeled"><span>Phản hồi đầu tiên trong (giờ)</span><input type="number" min={1} max={720} step={1} value={responseHours} onChange={event => setResponseHours(event.target.value)} placeholder="Chưa áp dụng" /></label>
      <label className="labeled"><span>Hoàn tất xử lý trong (giờ)</span><input type="number" min={1} max={720} step={1} value={resolutionHours} onChange={event => setResolutionHours(event.target.value)} placeholder="Chưa áp dụng" /></label>
      <button className="primary" type="submit" disabled={pending}>{pending ? "Đang lưu…" : "Lưu thời hạn"}</button>
    </form>
    <p className="hint-line">Cảnh báo chỉ hiển thị trong hàng chờ CSKH. Cần thống nhất quy định giờ làm việc và quy trình thông báo trước khi bật cảnh báo tự động ra ngoài hệ thống.</p>
  </section>;
}

function CsResident(shared: Shared) {
  const { act, error, info, pending } = useAct(shared.moduleId, shared.projectId);
  const [tab, setTab] = useState("gui");
  return (
    <div className="desk">
      <Banner shared={shared} title="Cổng cư dân" />
      <Notice error={error} info={info} />
      <ModuleShell
        value={tab}
        onChange={setTab}
        items={[
          { id: "gui", label: "Gửi yêu cầu", group: "Cổng" },
          { id: "theo", label: "Theo dõi", group: "Cổng" },
        ]}
      >
        {tab === "gui" ? <ResidentRequest units={shared.residentUnits} act={act} pending={pending} draftKey={ticketDraftKey(shared.userId, shared.projectId, "resident")} onCreated={() => setTab("theo")} /> : <TicketBoard tickets={shared.data.tickets} pending={pending} onAct={act} />}
      </ModuleShell>
    </div>
  );
}

function ResidentRequest({ units, act, pending, draftKey, onCreated }: { units: ResidentUnit[]; act: Act; pending: boolean; draftKey: string; onCreated: () => void }) {
  if (!units.length) return <div className="panel pad"><h2>Chưa có căn được cấp</h2><p>Tài khoản của bạn chưa được liên kết với căn trong dự án này. Liên hệ ban quản lý để được cấp căn trước khi gửi yêu cầu: gọi lễ tân tòa nhà hoặc đến quầy ban quản lý, mang theo giấy tờ căn hộ.</p></div>;
  return <TicketForm act={act} pending={pending} draftKey={draftKey} onCreated={onCreated} units={units} />;
}

function TicketForm({ act, pending, draftKey, onCreated, units }: { act: Act; pending: boolean; draftKey: string; onCreated?: () => void; units?: ResidentUnit[] }) {
  const lastSubmission = useRef<{ content: string; id: string } | null>(null);
  const [readyKey, setReadyKey] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [unitTouched, setUnitTouched] = useState(false);
  const [draftStored, setDraftStored] = useState(false);
  const [unit, setUnit] = useState(units?.[0]?.code || "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("Kỹ thuật");
  const [priority, setPriority] = useState("thuong");
  useEffect(() => {
    const saved = readTicketDraft(draftKey);
    if (saved) { setUnit(saved.unit); setTitle(saved.title); setBody(saved.body); setCategory(saved.category); setPriority(saved.priority); }
    setReadyKey(draftKey);
  }, [draftKey]);
  useEffect(() => {
    if (readyKey !== draftKey) return;
    if (title.trim() || body.trim() || (!units && unit.trim())) setDraftStored(writeTicketDraft(draftKey, { unit, title, body, category, priority }));
    else { removeTicketDraft(draftKey); setDraftStored(false); }
  }, [readyKey, draftKey, unit, title, body, category, priority, units]);
  useEffect(() => { if (units?.length && !units.some(item => item.code === unit)) setUnit(units[0].code); }, [units, unit]);
  const unitReady = unit.trim().length > 0 && (!units || units.some(item => item.code === unit));
  const titleReady = title.trim().length > 0;
  const ready = unitReady && titleReady;
  return (
    <form
      className="form-card form-grid ticket-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        const content = JSON.stringify({ unit: unit.trim(), title, body, category, priority });
        if (lastSubmission.current?.content !== content) lastSubmission.current = { content, id: crypto.randomUUID() };
        void act("ticket.create", { unit: unit.trim(), title, body, category, priority, submissionId: lastSubmission.current.id }).then((result) => {
          if (result) {
            lastSubmission.current = null;
            removeTicketDraft(draftKey);
            setDraftStored(false);
            setTitle("");
            setBody("");
            setTitleTouched(false);
            setUnitTouched(false);
            onCreated?.();
          }
        });
      }}
    >
      <label className="labeled">
        <span>Căn</span>
        {units ? <select value={unit} onChange={event => setUnit(event.target.value)} onBlur={() => setUnitTouched(true)} required aria-invalid={unitTouched && !unitReady} aria-describedby={unitTouched && !unitReady ? "ticket-unit-reason" : undefined}>{units.map(item => <option key={item.id} value={item.code}>{item.code}{item.name ? ` · ${item.name}` : ""}</option>)}</select> : <input value={unit} placeholder="Ví dụ A-1208" maxLength={40} onChange={(event) => setUnit(event.target.value)} onBlur={() => setUnitTouched(true)} required aria-invalid={unitTouched && !unitReady} aria-describedby={unitTouched && !unitReady ? "ticket-unit-reason" : undefined} />}
      </label>
      {units ? null : <label className="labeled">
        <span>Mức</span>
        <select value={priority} onChange={(event) => setPriority(event.target.value)}>
          <option value="thuong">Thường</option>
          <option value="cao">Cao</option>
        </select>
      </label>}
      <label className="labeled"><span>Nhóm việc</span><select value={category} onChange={event => setCategory(event.target.value)}>{["Kỹ thuật", "Vệ sinh", "An ninh", "Tài chính", "Khác"].map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="labeled wide">
        <span>Tiêu đề</span>
        <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} onBlur={() => setTitleTouched(true)} aria-invalid={titleTouched && !titleReady} aria-describedby={titleTouched && !titleReady ? "ticket-title-reason" : undefined} required />
        {titleTouched && !titleReady ? <small id="ticket-title-reason" className="field-reason">Nhập tiêu đề để gửi yêu cầu.</small> : null}
      </label>
      <label className="labeled wide">
        <span>Nội dung</span>
        <textarea rows={4} maxLength={800} value={body} onChange={(event) => setBody(event.target.value)} />
      </label>
      {unitReady || !unitTouched ? null : <p id="ticket-unit-reason" className="field-reason">Chọn căn trước khi gửi.</p>}
      {draftStored ? <p className="form-draft-status" role="status">Nội dung đang nhập được lưu tạm trên tab này.</p> : null}
      <button className="primary" disabled={pending || !ready} type="submit" aria-describedby={unitTouched && !unitReady ? "ticket-unit-reason" : titleTouched && !titleReady ? "ticket-title-reason" : undefined}>
        {pending ? "Đang gửi…" : "Gửi yêu cầu"}
      </button>
    </form>
  );
}

function TicketStatus({ status }: { status: Ticket["status"] }) {
  return <span className={`pill ${status === "done" ? "ok" : status === "doing" ? "pri" : "warn"}`}>{TICKET_STATUS[status]}</span>;
}

function TicketAssignment({ ticket, pending, onAct }: { ticket: Ticket; pending: boolean; onAct: Act }) {
  const [status, setStatus] = useState(ticket.status);
  const [assignee, setAssignee] = useState(ticket.assignee);
  const dirty = status !== ticket.status || assignee.trim() !== ticket.assignee;
  return <form className="ticket-assignment" onSubmit={event => { event.preventDefault(); if (dirty && !pending) void onAct("ticket.update", { id: ticket.id, status, assignee: assignee.trim() }); }}>
    <label className="labeled"><span>Trạng thái</span><select value={status} onChange={event => setStatus(event.target.value as Ticket["status"])}>{Object.entries(TICKET_STATUS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
    <label className="labeled"><span>Người xử lý</span><input value={assignee} maxLength={80} onChange={event => setAssignee(event.target.value)} /></label>
    <button className="secondary" type="submit" disabled={pending || !dirty}>{pending ? "Đang lưu…" : "Lưu phân công"}</button>
  </form>;
}

function TicketBoard({
  tickets,
  staff,
  pending,
  onAct,
}: {
  tickets: Ticket[];
  staff?: boolean;
  pending: boolean;
  onAct: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
}) {
  const [text, setText] = useState<Record<string, string>>({});
  const [internal, setInternal] = useState<Record<string, boolean>>({});
  if (!tickets.length) return <EmptyNote title="Chưa có yêu cầu" hint={staff ? "Yêu cầu của cư dân tòa này hiện ở đây." : "Yêu cầu bạn đã gửi hiện ở đây cùng phản hồi của ban quản lý."} />;
  return (
    <div className="stack">
      {tickets.map((ticket) => (
        <article key={ticket.id} className="panel pad">
          <h2>
            {ticket.unit} · {ticket.title}
            <TicketStatus status={ticket.status} />
          </h2>
          <p>{ticket.body || "Không có mô tả thêm."}</p>
          <p className="hint-line">
            {ticket.category || "Khác"} · {ticket.priority === "cao" ? "Ưu tiên cao" : "Ưu tiên thường"} · {ticket.createdName}
            {ticket.assignee ? ` · ${ticket.assignee}` : ""}
          </p>
          {staff ? <TicketAssignment key={`${ticket.id}:${ticket.status}:${ticket.assignee}`} ticket={ticket} pending={pending} onAct={onAct} /> : null}
          <div className="list slim">
            {(staff ? ticket.messages : ticket.messages.filter((message) => !message.internal)).map((message, index) => (
              <div key={`${message.at}-${index}`} className="it static">
                <span className="t">
                  <b>
                    {message.name}
                    {message.internal ? " · nội bộ" : ""}
                  </b>
                  <small>{message.text}</small>
                </span>
              </div>
            ))}
          </div>
          <form
            className="reply"
            onSubmit={(event) => {
              event.preventDefault();
              void onAct("ticket.message", { id: ticket.id, text: text[ticket.id] || "", internal: internal[ticket.id] }).then((result) => {
                if (result) setText({ ...text, [ticket.id]: "" });
              });
            }}
          >
            <input
              aria-label={staff ? "Nội dung trao đổi" : "Nội dung phản hồi"}
              maxLength={500}
              value={text[ticket.id] || ""}
              placeholder={staff ? "Tin cho cư dân hoặc ghi chú" : "Thêm tin"}
              onChange={(event) => setText({ ...text, [ticket.id]: event.target.value })}
            />
            {staff ? (
              <label className="check">
                <input
                  type="checkbox"
                  checked={Boolean(internal[ticket.id])}
                  onChange={(event) => setInternal({ ...internal, [ticket.id]: event.target.checked })}
                />
                Nội bộ
              </label>
            ) : null}
            <button className="primary" type="submit" disabled={pending || !(text[ticket.id] || "").trim()}>
              {internal[ticket.id] ? "Lưu ghi chú" : "Gửi tin"}
            </button>
          </form>
        </article>
      ))}
    </div>
  );
}

const FINANCE_CODES = [
  { code: "F1", group: "Công nợ", label: "Xem báo cáo công nợ" },
  { code: "F2", group: "Công nợ", label: "Cập nhật công nợ" },
  { code: "F3", group: "Ngân sách", label: "Nhập kế hoạch và chi tiêu" },
  { code: "F4", group: "Ngân sách", label: "Duyệt kế hoạch và chi tiêu" },
  { code: "F5", group: "Quản trị", label: "Tạo và sửa tài khoản" },
  { code: "F6", group: "Ngân sách", label: "Xem kế hoạch và tổng quan" },
  { code: "F7", group: "Quản trị", label: "Xóa mềm và chuyển kỳ" },
];

function Finance(shared: Shared) {
  const { act, error, info, pending } = useAct(shared.moduleId, shared.projectId);
  const [tab, setTab] = useState("no");
  const months = shared.data.debtMonths;
  const open = months.find((item) => item.month === shared.data.debtMonth);
  return (
    <div className="desk">
      <Banner shared={shared} title="Ngân sách và công nợ" />
      <p className="hint-line">
        {shared.data.units.length} căn dùng chung với yêu cầu cư dân. Ô trống là chưa có số, không phải bằng không. Công nợ đang mở theo tháng phí.
      </p>
      <Notice error={error} info={info} />
      <ModuleShell
        value={tab}
        onChange={setTab}
        items={[
          { id: "ns", label: "Ngân sách", group: "Vận hành" },
          { id: "chi", label: "Chi tiêu", group: "Vận hành" },
          { id: "xem", label: "Tổng quan", group: "Theo dõi" },
          { id: "lech", label: "Chênh lệch", group: "Theo dõi" },
          { id: "thang", label: "Theo tháng", group: "Theo dõi" },
          { id: "vanhanh", label: "Báo cáo vận hành", group: "Thu" },
          { id: "no", label: "Công nợ", group: "Thu" },
          { id: "tt", label: "Tờ trình", group: "Hồ sơ" },
          { id: "nhat", label: "Nhật ký", group: "Hệ thống" },
          { id: "user", label: "Người dùng", group: "Hệ thống" },
        ]}
      >
        {tab === "no" ? (
          <DebtPane rows={shared.data.debts} months={months} month={shared.data.debtMonth} act={act} pending={pending} />
        ) : null}
        {tab === "ns" ? <BudgetPane rows={shared.data.budgets} act={act} pending={pending} /> : null}
        {tab === "tt" ? <ProposalPane rows={shared.data.proposals} act={act} pending={pending} /> : null}
        {tab === "chi" ? <SpendPane rows={shared.data.spends} budgets={shared.data.budgets} act={act} pending={pending} /> : null}
        {tab === "xem" ? (
          <section className="panel pad">
            <h2>Tổng quan {shared.projectName}</h2>
            <p className="hint-line">
              Tháng {monthLabel(shared.data.debtMonth) || "—"}: phải thu {money(open?.receivable ?? null)} · đã thu {money(open?.collected ?? null)} · còn {money(open?.remaining ?? null)}.
            </p>
            {open && "collectedInMonth" in open ? (
              <p className="hint-line">
                Sổ phát sinh tháng {monthLabel(open.month)}: nợ đầu {money(open.opening ?? null)} · phải thu {money(open.ledgerReceivable ?? null)} · thu trong tháng {money(open.collectedInMonth ?? null)} · khấu trừ thu trước {money(open.prepaidApplied ?? null)} · còn {money(open.ledgerRemaining ?? null)}.
              </p>
            ) : null}
            <p className="hint-line">
              Cả file phí: phải thu {money(sum(months.map((item) => item.receivable)))} · đã thu {money(sum(months.map((item) => item.collected)))} · còn {money(sum(months.map((item) => item.remaining)))}.
            </p>
            <p className="hint-line">
              {shared.data.units.length} căn · {months.reduce((total, item) => total + item.count, 0)} dòng công nợ · {shared.data.budgets.length} dòng ngân sách · {shared.data.spends.length} dòng chi · {shared.data.proposals.length} tờ trình.
            </p>
          </section>
        ) : null}
        {tab === "lech" ? <Variance rows={shared.data.budgets} /> : null}
        {tab === "thang" ? <MonthRoll months={months} budgets={shared.data.budgets} /> : null}
        {tab === "vanhanh" ? <OpsPane rows={shared.data.ops} act={act} pending={pending} /> : null}
        {tab === "nhat" ? (
          <section className="panel pad">
            <h2>Nhật ký</h2>
            <p className="hint-line">Việc đã ghi trong Hub nằm ở lịch sử của tòa đang chọn.</p>
            <Link className="open" href="/activity">
              Mở lịch sử
            </Link>
          </section>
        ) : null}
        {tab === "user" ? (
          <CodeList title="Mã quyền tài chính" hint="F1 đến F7 là mã đang dùng. Tài khoản không có mã thì không xem, không nhập, không duyệt và không xóa được việc tương ứng." rows={FINANCE_CODES} />
        ) : null}
      </ModuleShell>
    </div>
  );
}

function Variance({ rows }: { rows: Budget[] }) {
  return (
    <section className="panel pad">
      <h2>Chênh lệch</h2>
      <p className="hint-line">Chỉ tính khi cả kế hoạch và đã chi đều có số.</p>
      {rows.length === 0 ? <EmptyNote title="Chưa có dòng ngân sách" hint="Kế hoạch và số đã chi hiện ở đây." /> : null}
      <div className="list">
        {rows.map((row) => {
          const gap = row.planned !== null && row.spent !== null ? row.spent - row.planned : null;
          return (
            <div key={row.id} className="it static">
              <span className="t">
                <b>{row.name}</b>
                <small>
                  {row.month} · kế hoạch {money(row.planned)} · đã chi {money(row.spent)} · lệch {money(gap)}
                </small>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MonthRoll({ months, budgets }: { months: DebtMonth[]; budgets: Budget[] }) {
  return (
    <section className="panel pad">
      <h2>Theo tháng</h2>
      <p className="hint-line">Mỗi tháng là một kỳ thu phí. Ô trống là file không có số đó.</p>
      {months.length === 0 ? <EmptyNote title="Chưa có tháng phí" hint="Các kỳ thu phí hiện ở đây." /> : null}
      <div className="list">
        {months.map((item) => (
          <div key={item.month} className="it static">
            <span className="t">
              <b>
                {monthLabel(item.month)} · {item.count} căn
              </b>
              <small>
                phải thu {money(item.receivable)} · đã thu {money(item.collected)} · còn {money(item.remaining)}
                {"collectedInMonth" in item ? ` · sổ phát sinh thu ${money(item.collectedInMonth ?? null)} còn ${money(item.ledgerRemaining ?? null)}` : ""}
                {" · "}
                {budgets.filter((row) => row.month === item.month).length} dòng ngân sách
              </small>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function monthLabel(value: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return value;
  return `${match[2]}/${match[1]}`;
}

function DebtPane({
  rows,
  months,
  month,
  act,
  pending,
}: {
  rows: Debt[];
  months: DebtMonth[];
  month: string;
  act: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
  pending: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(80);
  const open = months.find((item) => item.month === month);
  const [form, setForm] = useState({ unitCode: "", unitName: "", feeMonth: month || thisMonth(), receivable: "", collected: "", remaining: "", detail: "", prepaid: false });
  const needle = query.trim().toLowerCase();
  const matched = needle ? rows.filter((row) => `${row.unitCode} ${row.unitName}`.toLowerCase().includes(needle)) : rows;
  const shown = matched.slice(0, visible);
  const set = (key: string, value: string | boolean) => setForm({ ...form, [key]: value });
  return (
    <>
      <form className="form-card form-grid" onSubmit={(event) => event.preventDefault()}>
        <label className="labeled">
          <span>Tháng phí</span>
          <select value={month} onChange={(event) => router.push(event.target.value ? `/m/finance?fee=${event.target.value}` : "/m/finance")}>
            {months.length === 0 ? <option value="">Chưa có tháng</option> : null}
            {months.map((item) => (
              <option key={item.month} value={item.month}>
                {monthLabel(item.month)} · {item.count} căn
              </option>
            ))}
          </select>
        </label>
        <label className="labeled">
          <span>Lọc căn</span>
          <input value={query} onChange={(event) => { setQuery(event.target.value); setVisible(80); }} placeholder="Mã hoặc tên căn" />
        </label>
      </form>
      <div className="totals">
        <article>
          <span>Phải thu</span>
          <b>{money(open?.receivable ?? null)}</b>
        </article>
        <article>
          <span>Đã thu</span>
          <b>{money(open?.collected ?? null)}</b>
        </article>
        <article>
          <span>Còn phải thu</span>
          <b>{money(open?.remaining ?? null)}</b>
        </article>
      </div>
      <p className="hint-line">
        Tổng của cả tháng {monthLabel(month) || "này"}, không chỉ các dòng đang hiện. Dòng trả trước: {rows.filter((row) => row.prepaid).length}. Đang hiện {shown.length}/{matched.length} căn.
      </p>
      {open && "collectedInMonth" in open ? (
        <p className="hint-line">
          Sổ phát sinh, khác với cột đã thu từng căn: nợ đầu {money(open.opening ?? null)} · phải thu {money(open.ledgerReceivable ?? null)} · thu trong tháng {money(open.collectedInMonth ?? null)} · khấu trừ thu trước {money(open.prepaidApplied ?? null)} · còn {money(open.ledgerRemaining ?? null)}.
        </p>
      ) : null}
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("debt.save", form).then((result) => {
            if (result) setForm({ ...form, unitCode: "", unitName: "", receivable: "", collected: "", remaining: "", detail: "", prepaid: false });
          });
        }}
      >
        <label className="labeled">
          <span>Mã căn</span>
          <input value={form.unitCode} onChange={(event) => set("unitCode", event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Tên căn</span>
          <input value={form.unitName} onChange={(event) => set("unitName", event.target.value)} />
        </label>
        <label className="labeled">
          <span>Tháng phí</span>
          <VnMonthInput value={form.feeMonth} onChange={(next) => set("feeMonth", next)} ariaLabel="Tháng phí" />
        </label>
        <label className="labeled">
          <span>Chi tiết phí</span>
          <input value={form.detail} onChange={(event) => set("detail", event.target.value)} />
        </label>
        <label className="labeled">
          <span>Phải thu</span>
          <input value={form.receivable} onChange={(event) => set("receivable", event.target.value)} placeholder="Để trống nếu chưa có" />
        </label>
        <label className="labeled">
          <span>Đã thu</span>
          <input value={form.collected} onChange={(event) => set("collected", event.target.value)} placeholder="Để trống nếu chưa có" />
        </label>
        <label className="labeled">
          <span>Còn phải thu</span>
          <input value={form.remaining} onChange={(event) => set("remaining", event.target.value)} placeholder="Tự tính nếu cả hai ô kia có số" />
        </label>
        <label className="check">
          <input type="checkbox" checked={form.prepaid} onChange={(event) => set("prepaid", event.target.checked)} />
          Trả trước, tách khỏi còn phải thu
        </label>
        <button className="primary" disabled={pending} type="submit">
          Thêm dòng
        </button>
      </form>
      <div className="list">
        {shown.length === 0 ? <EmptyNote title="Tháng này chưa có dòng công nợ" hint="Dòng phải thu của tháng hiện ở đây." /> : null}
        {shown.map((row) => (
          <div key={row.id} className="it static">
            <span className="t">
              <b>
                {row.unitCode} {row.unitName}
                {row.prepaid ? " · trả trước" : ""}
                {row.source === "overdue" ? " · nợ quá hạn" : ""}
                {row.source === "hub" ? " · nhập trên Hub" : ""}
              </b>
              <small>
                {row.detail || "Không có khoản còn lại"} · phải thu {money(row.receivable)} · đã thu {money(row.collected)} · còn {money(row.remaining)}
              </small>
            </span>
            <button className="open" type="button" onClick={() => void act("debt.remove", { id: row.id })}>
              Gỡ
            </button>
          </div>
        ))}
        {shown.length < matched.length ? <button className="open" type="button" onClick={() => setVisible(value => value + 80)}>Xem thêm {Math.min(80, matched.length - shown.length)} căn</button> : null}
      </div>
    </>
  );
}

function BudgetPane({
  rows,
  act,
  pending,
}: {
  rows: Budget[];
  act: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
  pending: boolean;
}) {
  const [form, setForm] = useState({ code: "", name: "", month: thisMonth(), planned: "", spent: "", note: "", status: "draft" });
  const set = (key: string, value: string) => setForm({ ...form, [key]: value });
  return (
    <>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("budget.save", form);
        }}
      >
        <label className="labeled">
          <span>Mã</span>
          <input value={form.code} onChange={(event) => set("code", event.target.value)} />
        </label>
        <label className="labeled">
          <span>Khoản</span>
          <input value={form.name} onChange={(event) => set("name", event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Tháng</span>
          <VnMonthInput value={form.month} onChange={(next) => set("month", next)} />
        </label>
        <label className="labeled">
          <span>Kế hoạch</span>
          <input value={form.planned} onChange={(event) => set("planned", event.target.value)} placeholder="Trống nếu chưa có" />
        </label>
        <label className="labeled">
          <span>Đã chi</span>
          <input value={form.spent} onChange={(event) => set("spent", event.target.value)} placeholder="Trống nếu chưa chi" />
        </label>
        <label className="labeled">
          <span>Trạng thái</span>
          <select value={form.status} onChange={(event) => set("status", event.target.value)}>
            <option value="draft">Nháp</option>
            <option value="approved">Duyệt</option>
          </select>
        </label>
        <label className="labeled wide">
          <span>Lý do nếu chi vượt</span>
          <input value={form.note} onChange={(event) => set("note", event.target.value)} />
        </label>
        <button className="primary" disabled={pending} type="submit">
          Ghi khoản
        </button>
      </form>
      <div className="list">
        {rows.length === 0 ? <EmptyNote title="Chưa có khoản ngân sách" hint="Khoản đã ghi hiện ở đây." /> : null}
        {rows.map((row) => (
          <div key={row.id} className="it static">
            <span className="t">
              <b>
                {row.name} · {row.month}
              </b>
              <small>
                Kế hoạch {money(row.planned)} · đã chi {money(row.spent)} {row.note ? `· ${row.note}` : ""}
              </small>
            </span>
            <span className={`pill ${row.status === "approved" ? "ok" : "warn"}`}>{row.status === "approved" ? "Đã duyệt" : "Nháp"}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function ProposalPane({
  rows,
  act,
  pending,
}: {
  rows: Proposal[];
  act: (action: string, payload: Record<string, unknown>) => Promise<unknown>;
  pending: boolean;
}) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const label: Record<Proposal["status"], string> = { draft: "Nháp", submitted: "Đã gửi", approved: "Đã duyệt", rejected: "Trả lại" };
  return (
    <>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("proposal.save", { title, amount, reason, status: "submitted" }).then((result) => {
            if (result) {
              setTitle("");
              setAmount("");
              setReason("");
            }
          });
        }}
      >
        <label className="labeled">
          <span>Tiêu đề</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Số tiền</span>
          <input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Trống nếu chưa chốt" />
        </label>
        <label className="labeled wide">
          <span>Lý do</span>
          <input value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <button className="primary" disabled={pending} type="submit">
          Gửi tờ trình
        </button>
      </form>
      <div className="list">
        {rows.length === 0 ? <EmptyNote title="Chưa có tờ trình" hint="Tờ trình đã gửi hiện ở đây." /> : null}
        {rows.map((row) => (
          <div key={row.id} className="it static">
            <span className="t">
              <b>{row.title}</b>
              <small>
                {money(row.amount)} {row.reason ? `· ${row.reason}` : ""}
              </small>
            </span>
            <select value={row.status} onChange={(event) => void act("proposal.status", { id: row.id, status: event.target.value })}>
              {Object.entries(label).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </>
  );
}

const TASK_CODES = [
  { code: "A1", group: "Việc của tôi", label: "Xem việc được giao" },
  { code: "A2", group: "Việc của tôi", label: "Cập nhật tiến độ" },
  { code: "A3", group: "Việc của tôi", label: "Trao đổi việc của mình" },
  { code: "A4", group: "Việc của tôi", label: "Thấy người giao và người làm cùng" },
  { code: "B1", group: "Cùng cấp", label: "Xem việc cùng cấp" },
  { code: "B2", group: "Cùng cấp", label: "Trả lời trao đổi cùng cấp" },
  { code: "B5", group: "Cùng cấp", label: "Đổi hạn việc cùng cấp" },
  { code: "B8", group: "Cùng cấp", label: "Đổi người nhận trong nhóm" },
  { code: "C1", group: "Toàn bộ", label: "Xem toàn bộ việc" },
  { code: "C2", group: "Toàn bộ", label: "Trả lời mọi việc đang thấy" },
  { code: "D1", group: "Giao việc", label: "Sửa nội dung việc" },
  { code: "D2", group: "Giao việc", label: "Tạo việc lớn" },
  { code: "D3", group: "Giao việc", label: "Thêm việc con" },
  { code: "E1", group: "Quản trị", label: "Xem báo cáo" },
  { code: "E2", group: "Quản trị", label: "Tạo và sửa tài khoản" },
  { code: "E3", group: "Quản trị", label: "Bật tắt quyền chi tiết" },
  { code: "E4", group: "Quản trị", label: "Đổi mật khẩu tài khoản" },
];

function Tasks(shared: Shared) {
  const { act, error, info, pending } = useAct(shared.moduleId, shared.projectId);
  const [screen, setScreen] = useState("bang");
  const [filter, setFilter] = useState("all");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [assignee, setAssignee] = useState(shared.userName);
  const [due, setDue] = useState("");
  const [comment, setComment] = useState<Record<string, string>>({});
  const day = today();
  const rows = useMemo(() => {
    return shared.data.tasks.filter((task) => {
      if (filter === "mine") return task.assignee === shared.userName || task.createdBy === shared.userId;
      if (filter === "late") return Boolean(task.due) && task.due < day && task.status !== "done" && task.status !== "cancel";
      return true;
    });
  }, [shared.data.tasks, filter, shared.userName, shared.userId, day]);
  const late = shared.data.tasks.filter((task) => task.due && task.due < day && task.status !== "done" && task.status !== "cancel").length;

  const counts = {
    open: shared.data.tasks.filter((task) => task.status === "open").length,
    doing: shared.data.tasks.filter((task) => task.status === "doing").length,
    done: shared.data.tasks.filter((task) => task.status === "done").length,
    cancel: shared.data.tasks.filter((task) => task.status === "cancel").length,
  };

  return (
    <div className="desk">
      <Banner shared={shared} title="Giao việc" />
      <Notice error={error} info={info} />
      <ModuleShell
        value={screen}
        onChange={setScreen}
        items={[
          { id: "bang", label: "Bảng việc", group: "Việc" },
          { id: "doi", label: "Khối lượng và đội nhóm", group: "Việc" },
          { id: "bao", label: "Báo cáo", group: "Việc" },
          { id: "quyen", label: "Phân quyền", group: "Việc" },
        ]}
      >
      {screen === "doi" ? (
        <>
          <GroupPane rows={shared.data.groups.filter((row) => row.moduleId === "tasks")} act={act} pending={pending} />
          <RosterPane rows={shared.data.roster} groups={shared.data.groups.filter((row) => row.moduleId === "tasks")} act={act} pending={pending} />
        </>
      ) : null}
      {screen === "bao" ? (
        <section className="panel pad">
          <h2>Báo cáo việc</h2>
          <p className="hint-line">
            Mới {counts.open} · đang làm {counts.doing} · xong {counts.done} · hủy {counts.cancel} · quá hạn {late}.
          </p>
        </section>
      ) : null}
      {screen === "quyen" ? (
        <CodeList title="Mã quyền giao việc" hint="Mã A1 đến E4 là quy ước thiết kế. Tài khoản Hub đã có quyền theo tòa, chưa gán từng mã này." rows={TASK_CODES} />
      ) : null}
      {screen === "bang" ? (
      <>
      <p className="hint-line">Quá hạn: {late}. Việc đã xong hoặc đã hủy không tính quá hạn.</p>
      <Tabs
        value={filter}
        onChange={setFilter}
        options={[
          { id: "all", label: "Tất cả" },
          { id: "mine", label: "Việc của tôi" },
          { id: "late", label: "Quá hạn" },
        ]}
      />
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void act("task.create", { title, detail, assignee, due }).then((result) => {
            if (result) {
              setTitle("");
              setDetail("");
            }
          });
        }}
      >
        <label className="labeled">
          <span>Việc</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} required />
        </label>
        <label className="labeled">
          <span>Người nhận</span>
          <input value={assignee} onChange={(event) => setAssignee(event.target.value)} />
        </label>
        <label className="labeled">
          <span>Hạn</span>
          <input type="date" value={due} onChange={(event) => setDue(event.target.value)} />
        </label>
        <label className="labeled">
          <span>Nội dung</span>
          <input value={detail} onChange={(event) => setDetail(event.target.value)} />
        </label>
        <button className="primary" disabled={pending} type="submit">
          Giao
        </button>
      </form>
      <div className="stack">
        {rows.length === 0 ? <EmptyNote title="Không có việc trong bộ lọc này" hint="Thử bộ lọc khác hoặc xem tất cả việc." /> : null}
        {rows.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            day={day}
            comment={comment[task.id] || ""}
            onComment={(value) => setComment({ ...comment, [task.id]: value })}
            onStatus={(status) => void act("task.status", { id: task.id, status })}
            onSend={() =>
              void act("task.comment", { id: task.id, text: comment[task.id] || "" }).then((result) => {
                if (result) setComment({ ...comment, [task.id]: "" });
              })
            }
          />
        ))}
      </div>
      </>
      ) : null}
      </ModuleShell>
    </div>
  );
}

function TaskCard({
  task,
  day,
  comment,
  onComment,
  onStatus,
  onSend,
}: {
  task: TaskItem;
  day: string;
  comment: string;
  onComment: (value: string) => void;
  onStatus: (status: TaskItem["status"]) => void;
  onSend: () => void;
}) {
  const late = Boolean(task.due) && task.due < day && task.status !== "done" && task.status !== "cancel";
  return (
    <article className="panel pad">
      <h2>
        {task.title}
        {late ? <span className="pill bad">Quá hạn</span> : null}
      </h2>
      <p className="hint-line">
        {task.assignee || "Chưa giao"} {task.due ? `· hạn ${task.due}` : ""} · {task.createdName}
      </p>
      {task.detail ? <p>{task.detail}</p> : null}
      <label className="labeled">
        <span>Trạng thái</span>
        <select value={task.status} onChange={(event) => onStatus(event.target.value as TaskItem["status"])}>
          <option value="open">Mới</option>
          <option value="doing">Đang làm</option>
          <option value="done">Xong</option>
          <option value="cancel">Hủy</option>
        </select>
      </label>
      <div className="list slim">
        {task.comments.map((note, index) => (
          <div key={`${note.at}-${index}`} className="it static">
            <span className="t">
              <b>{note.name}</b>
              <small>{note.text}</small>
            </span>
          </div>
        ))}
      </div>
      <form
        className="reply"
        onSubmit={(event) => {
          event.preventDefault();
          onSend();
        }}
      >
        <input value={comment} placeholder="Trao đổi" onChange={(event) => onComment(event.target.value)} />
        <button className="primary" type="submit">
          Gửi
        </button>
      </form>
    </article>
  );
}
