"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { TOUR_ASSET_VERSION } from "@/lib/tour";
import versions from "@/lib/module-html-version.json";
import { usePrintFrame } from "@/lib/print-frame";
import { CashflowReport } from "./CashflowReport";
import { useAllowedProjects } from "./ProjectAccess";

const GROUPS = [
  {
    label: "Chính",
    items: [
      { id: "tab-dashboard", label: "Tổng quan" },
      { id: "tab-plans", label: "Ngân sách" },
      { id: "tab-actuals", label: "Chi tiêu" },
      { id: "tab-cashflow", label: "Dòng tiền" },
      { id: "tab-debt", label: "Công nợ" },
    ],
  },
  {
    label: "Báo cáo khác",
    items: [
      { id: "tab-variance", label: "Chênh lệch" },
      { id: "tab-monthly", label: "Theo tháng" },
      { id: "tab-operations", label: "Báo cáo vận hành" },
    ],
  },
];

const SYSTEM = {
  admin: [
    { id: "tab-audit", label: "Nhật ký" },
    { id: "tab-admin", label: "Người dùng" },
  ],
  finance: [{ id: "tab-audit", label: "Nhật ký" }],
};
// Below this height the iframe is not squeezed to fit the viewport; the page scrolls instead.
const MIN_FIT_HEIGHT = 360;
const PRIMARY_TABS = [
  { id: "tab-dashboard", label: "Tổng quan" },
  { id: "tab-plans", label: "Ngân sách" },
  { id: "tab-actuals", label: "Chi tiêu" },
  { id: "tab-cashflow", label: "Dòng tiền" },
  { id: "tab-debt", label: "Công nợ" },
];

export function FinanceHost({
  projectId,
  hubRole,
  who,
  actorId,
  codes,
  approvePlans,
  initialTab = "",
  initialFee = "",
  savedDebtMonth = "",
  savedDebtFee = "",
}: {
  projectId: string;
  hubRole: "admin" | "finance";
  who: string;
  actorId: string;
  codes: string;
  approvePlans: boolean;
  initialTab?: string;
  initialFee?: string;
  savedDebtMonth?: string;
  savedDebtFee?: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  usePrintFrame(frame);
  // Phone/desktop single-scroll: size the iframe to exactly the space left below the Hub
  // header and function rows and above the fixed phone tab bar, then lock the outer page
  // scroll so only the legacy app's own <main> scrolls (see ui-layout-next.css).
  const [fit, setFit] = useState<{ height: number; lock: boolean } | null>(null);
  const [tab, setTab] = useState("tab-plans");
  const [year, setYear] = useState("2026");
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [exportPreview, setExportPreview] = useState<{ title: string; scope: string[]; note: string } | null>(null);
  const exportButton = useRef<HTMLButtonElement | null>(null);
  const exportBypass = useRef(false);
  const boot = useRef({ project: projectId, role: hubRole, who, actor: actorId, codes, plan: approvePlans ? "1" : "0" });
  boot.current = { project: projectId, role: hubRole, who, actor: actorId, codes, plan: approvePlans ? "1" : "0" };
  const readyFor = useRef("");
  // Ô Dự án trên đầu trang: mặc định "Tất cả dự án" ("") mỗi lần mở Tài chính; chọn một dự án thì cả iframe theo dự án đó.
  const [scope, setScope] = useState("");
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const projectName = useAllowedProjects().find((project) => project.id === projectId)?.name ?? "dự án đang làm việc";
  function sendScope(win: Window | null | undefined) {
    try { win?.postMessage({ type: "ap:scope", project: scopeRef.current }, window.location.origin); } catch { /* the frame reapplies the scope on its next ready */ }
  }
  if (typeof window !== "undefined") {
    try { sessionStorage.setItem("ap-finance-boot", JSON.stringify(boot.current)); } catch { /* the frame can still receive the boot message */ }
  }
  const openTabRef = useRef<(id: string) => void>(() => {});
  const appliedDebt = useRef("");
  const tabKey = `ap-finance-tab-${actorId}-${projectId}`;
  const debtMonthKey = `ap-debt-month-${actorId}-${projectId}`;
  const filterKey = `ap-finance-filters-${actorId}-${projectId}`;
  const allowed = [...GROUPS, { label: "Hệ thống", items: SYSTEM[hubRole] }].flatMap((group) => group.items.map((item) => item.id));
  const moreGroups = [...GROUPS, { label: "Hệ thống", items: SYSTEM[hubRole] }].map((group) => ({ ...group, items: group.items.filter((item) => !PRIMARY_TABS.some((primary) => primary.id === item.id)) })).filter((group) => group.items.length);
  const names: Record<string, string> = { "tab-plans": "Ngân sách", "tab-actuals": "Chi tiêu", "tab-dashboard": "Tổng quan", "tab-variance": "Chênh lệch", "tab-monthly": "Theo tháng", "tab-operations": "Báo cáo vận hành", "tab-cashflow": "Dòng tiền", "tab-debt": "Công nợ", "tab-audit": "Nhật ký", "tab-admin": "Người dùng" };
  function remember(tabId: string, month = "") {
    const name = names[tabId];
    if (!name) return;
    const fee = /^\d{4}-\d{2}$/.test(month) ? month : "";
    const label = tabId === "tab-debt" && fee ? `${name} ${fee.slice(5)}/${fee.slice(0, 4)}` : name;
    const href = `/m/finance?tab=${encodeURIComponent(tabId)}${fee ? `&fee=${fee}` : ""}`;
    try {
      const key = `ap-workspace-${actorId}`;
      const saved = JSON.parse(localStorage.getItem(key) || "{}") as { pins?: unknown; recent?: unknown };
      const pins = Array.isArray(saved.pins) ? saved.pins : [];
      const raw = Array.isArray(saved.recent) ? saved.recent : [];
      const rest = raw.filter((item) => !(typeof item === "string" ? item === "finance" : item && typeof item === "object" && (item as { id?: string }).id === "finance"));
      localStorage.setItem(key, JSON.stringify({ pins, recent: [{ id: "finance", href, label }, ...rest].slice(0, 4) }));
    } catch { /* the open screen is still kept for this visit */ }
  }
  function deliverBoot(win: Window | null | undefined) {
    if (!win) return;
    try { win.postMessage({ type: "ap:boot", ...boot.current }, window.location.origin); } catch { /* the frame is still blank */ }
  }
  function markReady(project: string) {
    if (project !== boot.current.project || readyFor.current === project) return;
    readyFor.current = project;
    setFrameLoaded(true);
    sendScope(frame.current?.contentWindow);
    const saved = sessionStorage.getItem(tabKey);
    const preferred = initialTab && allowed.includes(initialTab) ? initialTab : "";
    openTabRef.current(preferred || (saved && allowed.includes(saved) ? saved : "tab-plans"));
    const frameWindow = frame.current?.contentWindow as (Window & { eval?: (source: string) => unknown }) | null;
    const current = frameWindow?.eval?.("String(currentFiscalYear)");
    if (typeof current === "string" && /^\d{4}$/.test(current)) setYear(current);
  }
  useEffect(() => {
    readyFor.current = "";
    setFrameLoaded(false);
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const win = frame.current?.contentWindow as (Window & { __hubBooted?: string }) | null;
      deliverBoot(win);
      if (win?.__hubBooted === projectId) {
        markReady(projectId);
        window.clearInterval(timer);
        return;
      }
      if (tries > 50) window.clearInterval(timer);
    }, 200);
    return () => window.clearInterval(timer);
  }, [projectId, hubRole, who, actorId, codes, approvePlans]);
  useEffect(() => {
    const onScope = (event: Event) => setScope(String((event as CustomEvent<{ project?: string }>).detail?.project ?? ""));
    window.addEventListener("ap:project-scope", onScope);
    return () => window.removeEventListener("ap:project-scope", onScope);
  }, []);
  useEffect(() => { if (frameLoaded) sendScope(frame.current?.contentWindow); }, [scope, frameLoaded]);
  useEffect(() => {
    const fromQuery = initialTab && allowed.includes(initialTab) ? initialTab : "";
    const saved = sessionStorage.getItem(tabKey);
    const next = fromQuery || (saved && allowed.includes(saved) ? saved : "");
    if (next) setTab(next);
  }, [hubRole, initialTab, tabKey]);
  useEffect(() => {
    if (!frameLoaded) return;
    const win = frame.current?.contentWindow as (Window & { onDebtFilterChange?: () => void }) | null;
    const doc = frame.current?.contentDocument;
    if (!win || !doc) return;
    const ids = new Set(["debt-global-search", "debt-only-debt", "debt-hide-zero"]);
    const persist = () => {
      const search = doc.getElementById("debt-global-search") as HTMLInputElement | null;
      const onlyDebt = doc.getElementById("debt-only-debt") as HTMLInputElement | null;
      const hideZero = doc.getElementById("debt-hide-zero") as HTMLInputElement | null;
      try { sessionStorage.setItem(filterKey, JSON.stringify({ search: search?.value.slice(0, 160) || "", onlyDebt: Boolean(onlyDebt?.checked), hideZero: Boolean(hideZero?.checked) })); } catch {}
    };
    const save = (event: Event) => {
      if (ids.has((event.target as Element | null)?.id || "")) persist();
    };
    const reset = (event: Event) => {
      if ((event.target as Element | null)?.closest('button[onclick="resetDebtFilters()"]')) window.setTimeout(persist, 0);
    };
    doc.addEventListener("input", save);
    doc.addEventListener("change", save);
    doc.addEventListener("click", reset);
    let tries = 30;
    let timer = 0;
    const restore = () => {
      const search = doc.getElementById("debt-global-search") as HTMLInputElement | null;
      const onlyDebt = doc.getElementById("debt-only-debt") as HTMLInputElement | null;
      const hideZero = doc.getElementById("debt-hide-zero") as HTMLInputElement | null;
      if (!search || !onlyDebt || !hideZero) {
        if (tries-- > 0) timer = window.setTimeout(restore, 400);
        return;
      }
      try {
        const saved = JSON.parse(sessionStorage.getItem(filterKey) || "{}") as { search?: unknown; onlyDebt?: unknown; hideZero?: unknown };
        if (typeof saved.search === "string") search.value = saved.search.slice(0, 160);
        if (typeof saved.onlyDebt === "boolean") onlyDebt.checked = saved.onlyDebt;
        if (typeof saved.hideZero === "boolean") hideZero.checked = saved.hideZero;
        if (saved.search !== undefined || saved.onlyDebt !== undefined || saved.hideZero !== undefined) win.onDebtFilterChange?.();
      } catch {}
    };
    restore();
    return () => { doc.removeEventListener("input", save); doc.removeEventListener("change", save); doc.removeEventListener("click", reset); window.clearTimeout(timer); };
  }, [frameLoaded, filterKey]);
  useEffect(() => {
    if (!frameLoaded || tab !== "tab-debt") return;
    const month = initialTab === "tab-debt" && /^\d{4}-\d{2}$/.test(initialFee) ? initialFee : savedDebtMonth;
    const fee = savedDebtFee;
    if (!month && !fee) return;
    const key = `${projectId}|${month}|${fee}`;
    if (appliedDebt.current === key) return;
    let tries = 30;
    const handle = { timer: 0 };
    const apply = () => {
      const win = frame.current?.contentWindow as (Window & { eval?: (source: string) => boolean }) | null;
      const applied = win && typeof win.eval === "function" ? win.eval(`(() => {
        const monthEl = document.getElementById('debt-month-filter');
        const feeEl = document.getElementById('debt-fee-filter');
        const wantedMonth = ${JSON.stringify(month)};
        const wantedFee = ${JSON.stringify(fee)};
        if (!monthEl || (wantedMonth && monthEl.options.length < 2)) return false;
        if (wantedMonth && ![...monthEl.options].some((option) => option.value === wantedMonth)) return false;
        if (wantedFee && (!feeEl || ![...feeEl.options].some((option) => option.value === wantedFee))) return false;
        if (wantedMonth) monthEl.value = wantedMonth;
        if (wantedFee && feeEl) feeEl.value = wantedFee;
        if (typeof onDebtFilterChange === 'function') onDebtFilterChange();
        return true;
      })()`) : false;
      if (applied) appliedDebt.current = key;
      if (!applied && tries > 0) { tries -= 1; handle.timer = window.setTimeout(apply, 400); }
    };
    apply();
    return () => window.clearTimeout(handle.timer);
  }, [frameLoaded, tab, projectId, initialTab, initialFee, savedDebtMonth, savedDebtFee]);
  useEffect(() => {
    if (!frameLoaded || initialTab !== "tab-debt" || !/^\d{4}-\d{2}$/.test(initialFee)) return;
    let tries = 20;
    const handle = { timer: 0 };
    const apply = () => {
      const win = frame.current?.contentWindow as (Window & { eval?: (source: string) => boolean }) | null;
      const fee = JSON.stringify(initialFee);
      const applied = win && typeof win.eval === "function" ? win.eval(`(() => { const el = document.getElementById('debt-month-filter'); if (!el || el.options.length < 2) return false; el.value = ${fee}; if (el.value !== ${fee}) return false; if (typeof onDebtFilterChange === 'function') onDebtFilterChange(); return true; })()`) : false;
      if (!applied && tries > 0) { tries -= 1; handle.timer = window.setTimeout(apply, 400); }
    };
    apply();
    return () => window.clearTimeout(handle.timer);
  }, [frameLoaded, initialTab, initialFee]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || !event.data) return;
      if (event.data.type === "ap:ready") deliverBoot(event.source as Window);
      if (event.data.type === "ap:booted") markReady(String(event.data.project || ""));
      if (event.data.type === "ap:navigate" && allowed.includes(event.data.id)) setTab(event.data.id);
      // Budget entry grid: the frame asks for the whole screen below the top nav while it is open.
      if (event.data.type === "ap:focus") {
        document.documentElement.classList.toggle("ap-finance-focus", event.data.on === true);
        window.dispatchEvent(new Event("resize"));
      }
      if (event.origin === window.location.origin && event.source === frame.current?.contentWindow && event.data?.type === "ap:year" && /^\d{4}$/.test(String(event.data.year || ""))) setYear(String(event.data.year));
      if (event.origin === window.location.origin && event.source === frame.current?.contentWindow && event.data?.type === "ap:debt-month") {
        const month = String(event.data.month || "");
        const fee = String(event.data.fee || "");
        const debtProject = String(event.data.project || "");
        try { sessionStorage.setItem(debtMonthKey, month); } catch { /* the month still filters this page */ }
        if (debtProject) void fetch("/api/prefs", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", body: JSON.stringify({ kind: "debt", projectId: debtProject, month, fee }) });
        const current = sessionStorage.getItem(tabKey) || "";
        if (current === "tab-debt") remember("tab-debt", month);
      }
    };
    window.addEventListener("message", receive);
    return () => { window.removeEventListener("message", receive); document.documentElement.classList.remove("ap-finance-focus"); };
  }, [hubRole, initialTab, tabKey, debtMonthKey]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const iframe = frame.current;
      const stage = host.querySelector<HTMLElement>(".finance-stage");
      if (!iframe || !stage) return;
      const bar = document.querySelector<HTMLElement>(".tabbar");
      const barStyle = bar ? window.getComputedStyle(bar) : null;
      const barHeight = bar && barStyle && barStyle.display !== "none" && barStyle.position === "fixed" ? bar.getBoundingClientRect().height : 0;
      const top = stage.getBoundingClientRect().top + window.scrollY;
      const available = Math.floor(window.innerHeight - barHeight - top);
      const lock = available >= MIN_FIT_HEIGHT;
      const height = Math.max(available, MIN_FIT_HEIGHT);
      setFit((prev) => (prev && prev.height === height && prev.lock === lock ? prev : { height, lock }));
    };
    const schedule = () => { if (!raf) raf = window.requestAnimationFrame(measure); };
    const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    const watch = () => {
      if (!sizes) return;
      sizes.disconnect();
      const chrome = document.querySelector(".chrome");
      if (chrome) sizes.observe(chrome);
      Array.from(host.children).forEach((child) => { if (child !== frame.current) sizes.observe(child); });
    };
    const rows = typeof MutationObserver === "function" ? new MutationObserver(() => { watch(); schedule(); }) : null;
    rows?.observe(host, { childList: true });
    watch();
    schedule();
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", schedule);
    return () => {
      window.cancelAnimationFrame(raf);
      sizes?.disconnect();
      rows?.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", schedule);
    };
  }, []);
  useEffect(() => {
    if (!fit?.lock) return;
    const root = document.documentElement;
    root.classList.add("ap-finance-fit");
    if (window.scrollY) window.scrollTo(0, 0);
    return () => root.classList.remove("ap-finance-fit");
  }, [fit?.lock]);

  function openTab(id: string) {
    const next = allowed.includes(id) ? id : "tab-plans";
    setTab(next);
    try { sessionStorage.setItem(tabKey, next); } catch { /* the tab still changes in this view */ }
    remember(next, next === "tab-debt" ? sessionStorage.getItem(debtMonthKey) || "" : "");
    const win = frame.current?.contentWindow as (Window & { switchTab?: (next: string) => void }) | null;
    if (next !== "tab-cashflow" && win && typeof win.switchTab === "function") win.switchTab(next);
  }
  openTabRef.current = openTab;

  // Opens the same file picker as the "Nhập công nợ" button of the debt tab.
  function openDebtImport() {
    const input = frame.current?.contentDocument?.querySelector<HTMLInputElement>('#tab-debt label input[type="file"]');
    if (input) input.click();
  }

  function chooseYear(next: string) {
    setYear(next);
    const win = frame.current?.contentWindow as (Window & { hubSetYear?: (year: string) => void }) | null;
    if (win && typeof win.hubSetYear === "function") win.hubSetYear(next);
  }

  const loadingCopy = tab === "tab-debt" ? "Đang tải công nợ…" : tab === "tab-actuals" ? "Đang tải chi tiêu…" : tab === "tab-plans" ? "Đang tải ngân sách…" : "Đang tải tài chính…";
  const lastYear = Math.max(2028, new Date().getFullYear() + 2, Number(year) + 2);
  const yearChoices = Array.from({ length: lastYear - 2024 + 1 }, (_, index) => String(2024 + index));

  return (
    <div ref={hostRef} className={`finance-host${frameLoaded ? " is-ready" : ""}${fit ? " finance-host--fit" : ""}${tab === "tab-cashflow" ? " finance-host--cashflow" : ""}`} style={fit ? ({ "--finance-fit-h": `${fit.height}px` } as CSSProperties) : undefined}>
      <label className="finance-tab-select"><span>Chức năng tài chính</span><select value={tab} disabled={!frameLoaded} onChange={(event) => openTab(event.target.value)}>{[...GROUPS, { label: "Hệ thống", items: SYSTEM[hubRole] }].map((group) => <optgroup key={group.label} label={group.label}>{group.items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>)}</select></label>
      <label className="finance-year finance-year-mobile"><span>Năm</span><select aria-label="Năm tài chính" value={year} disabled={!frameLoaded} onChange={(event) => chooseYear(event.target.value)}>{yearChoices.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <nav className="fnbar" aria-label="Chức năng tài chính">
        <div className="fn-group finance-primary">{PRIMARY_TABS.map((item) => <button key={item.id} type="button" data-finance-tab={item.id} className={tab === item.id ? "on" : ""} aria-pressed={tab === item.id} disabled={!frameLoaded} onClick={() => openTab(item.id)}>{item.label}</button>)}</div>
        <label className={`finance-more${PRIMARY_TABS.some((item) => item.id === tab) ? "" : " on"}`}><span className="sr-only">Báo cáo khác</span><select aria-label="Báo cáo khác" value={PRIMARY_TABS.some((item) => item.id === tab) ? "" : tab} disabled={!frameLoaded} onChange={(event) => openTab(event.target.value)}><option value="" disabled>Báo cáo khác</option>{moreGroups.map((group) => <optgroup key={group.label} label={group.label}>{group.items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</optgroup>)}</select></label>
        <label className="finance-year"><span>Năm</span><select aria-label="Năm tài chính" value={year} disabled={!frameLoaded} onChange={(event) => chooseYear(event.target.value)}>{yearChoices.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      </nav>
      
      <div role="status" aria-live="polite">{!frameLoaded ? <div className="module-load-status">{loadingCopy}</div> : null}</div>
      {exportPreview ? <div className="finance-export-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setExportPreview(null); }}><div className="finance-export-dialog" role="dialog" aria-modal="true" aria-labelledby="finance-export-title"><h2 id="finance-export-title">Kiểm tra trước khi xuất</h2><p><strong>{exportPreview.title}</strong></p><ul>{exportPreview.scope.map(item => <li key={item}>{item}</li>)}</ul><p className="finance-export-note">{exportPreview.note}</p><div><button type="button" onClick={() => setExportPreview(null)}>Quay lại</button><button type="button" onClick={() => { const button = exportButton.current; setExportPreview(null); if (button) { exportBypass.current = true; button.click(); exportBypass.current = false; } }}>Tiếp tục xuất</button></div></div></div> : null}
      <div className="finance-stage">
      {!scope && (tab === "tab-cashflow" || tab === "tab-debt") ? <p className="finance-scope-note" role="note">{`${tab === "tab-debt" ? "Công nợ" : "Dòng tiền"} xem theo từng dự án: đang hiện ${projectName}. Chọn dự án khác ở ô Dự án phía trên.`}</p> : null}
      {tab === "tab-cashflow" ? <CashflowReport projectId={projectId} /> : null}
      <iframe
        ref={frame}
        className={tab === "tab-cashflow" ? "is-parked" : undefined}
        title="Ngân sách và công nợ"
        inert={!frameLoaded}
        src={`/m3/app.html?v=${versions.finance}-tour${TOUR_ASSET_VERSION}`}
        onLoad={(event) => {
          const win = event.currentTarget.contentWindow;
          win?.postMessage({ type: "ap:theme", theme: document.documentElement.dataset.theme || "light" }, window.location.origin);
          win?.postMessage({ type: "ap:text-size", size: document.documentElement.dataset.textSize || "normal" }, window.location.origin);
          win?.document.addEventListener("click", (click) => {
            if (exportBypass.current) return;
            const target = click.target as Element | null;
            const button = target?.closest<HTMLButtonElement>("button[onclick^='export'], button[onclick^='downloadDebtTableExcel']");
            if (!button || button.disabled) return;
            click.preventDefault(); click.stopImmediatePropagation();
            exportButton.current = button;
            const doc = win.document;
            const selected = (id: string) => { const select = doc.getElementById(id) as HTMLSelectElement | null; return select?.selectedOptions[0]?.textContent?.trim() || "Tất cả"; };
            const input = (id: string) => (doc.getElementById(id) as HTMLInputElement | null)?.value.trim() || "Không lọc";
            const debt = !!button.closest("#tab-debt");
            const onclick = button.getAttribute("onclick") || "";
            const budgetDoc = /exportBudget(?:OfficialDoc|Report|HtmlReport)\(/.test(onclick);
            const scope = debt ? [`Dự án: ${selected("debt-project-filter")}`, `Năm: ${selected("debt-year-filter")}`, `Tháng phí: ${selected("debt-month-filter")}`, `Loại phí: ${selected("debt-fee-filter")}`, `Tìm kiếm: ${input("debt-global-search")}`, `Chỉ còn nợ: ${(doc.getElementById("debt-only-debt") as HTMLInputElement | null)?.checked ? "Có" : "Không"}`, `Ẩn phí bằng 0: ${(doc.getElementById("debt-hide-zero") as HTMLInputElement | null)?.checked ? "Có" : "Không"}`] : budgetDoc ? [`Dự án: ${selected("project-filter")}`, `Năm tài chính: ${selected("fiscal-year-select")}`, "Phạm vi: chọn trong hộp trình ký (Chi phí / Doanh thu / Cả hai, cả năm hoặc chờ duyệt)"] : [`Dự án: ${selected("project-filter")}`, `Năm tài chính: ${selected("fiscal-year-select")}`];
            const format = /downloadDebtTableExcel|exportBudgetReport\(\)/.test(onclick) ? "Excel" : /OfficialDoc/.test(onclick) ? "PDF" : /HtmlReport|HTML/.test(onclick) ? "HTML" : "Theo báo cáo";
            const note = budgetDoc ? "PDF, Excel và HTML dùng cùng phạm vi đã chọn trong hộp trình ký. Ô tìm, trạng thái và tab quỹ trên màn hình không cắt bớt." : "Tệp sẽ dùng dữ liệu và bộ lọc hiện tại của màn hình này.";
            setExportPreview({ title: `${debt ? "Công nợ" : "Tài chính"} · ${button.textContent?.trim() || button.title || "Báo cáo"}`, scope: [...scope, `Định dạng: ${format}`], note });
          }, true);
          deliverBoot(win);
        }}
      />
      </div>
    </div>
  );
}
