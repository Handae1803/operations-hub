"use client";

import { useEffect, useId, useRef, useState } from "react";
import { keepTabInView } from "@/lib/horizontal-tab";

export type ShellItem = { id: string; label: string; group?: string };

export function ModuleShell({
  items,
  value,
  onChange,
  children,
}: {
  items: ShellItem[];
  value: string;
  onChange: (id: string) => void;
  children: React.ReactNode;
}) {
  const contentId = useId();
  const tabs = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = tabs.current;
    const selected = node?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (node && selected) keepTabInView(node, selected);
  }, [value]);
  function navigateTabs(event: React.KeyboardEvent<HTMLElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(tabs.current?.querySelectorAll<HTMLButtonElement>("button") || []);
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0 || !buttons.length) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next].focus();
    buttons[next].click();
  }
  const groups: { label: string; items: ShellItem[] }[] = [];
  for (const item of items) {
    const label = item.group || "";
    const last = groups[groups.length - 1];
    if (!last || last.label !== label) groups.push({ label, items: [item] });
    else last.items.push(item);
  }
  // Một nhóm duy nhất thì tên nhóm chỉ lặp lại tên phân hệ ("Menu", "Cư dân"…) và trông như một tab: không hiện.
  const showGroups = groups.length > 1;
  return (
    <div className="app-screen">
      <label className="mobile-tab-picker" data-tour="module-tabs-picker"><span>Chức năng</span><select aria-controls={contentId} aria-label="Chọn chức năng" value={value} onChange={(event) => onChange(event.target.value)}>{items.map(item => <option key={item.id} value={item.id}>{showGroups && item.group ? `${item.group} · ` : ""}{item.label}</option>)}</select></label>
      <nav ref={tabs} className="fnbar module-shell-tabs" data-tour="module-tabs" aria-label="Chức năng" onKeyDown={navigateTabs}>
        {groups.map((group) => (
          <div className="fn-group" key={group.label || "chuc-nang"}>
            {showGroups && group.label ? <span>{group.label}</span> : null}
            {group.items.map((item) => (
              <button key={item.id} type="button" data-tour={`fn-${item.id}`} className={item.id === value ? "on" : ""} aria-controls={contentId} aria-pressed={item.id === value} onClick={() => onChange(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div id={contentId} className="app-body" role="region" aria-label={items.find(item => item.id === value)?.label || "Nội dung phân hệ"}>{children}</div>
    </div>
  );
}

export function DraftTable({
  title,
  hint,
  columns,
}: {
  title: string;
  hint: string;
  columns: string[];
}) {
  const [rows, setRows] = useState<string[][]>([]);
  const [draft, setDraft] = useState<string[]>(() => columns.map(() => ""));
  return (
    <section className="panel pad">
      <h2>{title}</h2>
      <p className="hint-line">{hint}</p>
      <form
        className="form-card form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.every((cell) => !cell.trim())) return;
          setRows([draft.map((cell) => cell.trim()), ...rows]);
          setDraft(columns.map(() => ""));
        }}
      >
        {columns.map((column, index) => (
          <label key={column} className="labeled">
            <span>{column}</span>
            <input
              value={draft[index] || ""}
              onChange={(event) => {
                const next = [...draft];
                next[index] = event.target.value;
                setDraft(next);
              }}
            />
          </label>
        ))}
        <button className="primary" type="submit">
          Thêm trên màn hình
        </button>
      </form>
      {rows.length === 0 ? <div className="empty-state"><h3>Chưa có dòng</h3><p>Dòng thêm trên màn hình này hiện ở đây.</p></div> : null}
      <div className="list">
        {rows.map((row, index) => (
          <div key={`${row.join("-")}-${index}`} className="it static">
            <span className="t">
              <b>{row[0] || "Dòng"}</b>
              <small>{row.slice(1).filter(Boolean).join(" · ")}</small>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function CodeList({
  title,
  hint,
  rows,
}: {
  title: string;
  hint: string;
  rows: { code: string; group: string; label: string }[];
}) {
  return (
    <section className="panel pad">
      <h2>{title}</h2>
      <p className="hint-line">{hint}</p>
      <div className="list">
        {rows.map((row) => (
          <div key={row.code} className="it static">
            <span className="t">
              <b>
                {row.code} · {row.label}
              </b>
              <small>{row.group}</small>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
