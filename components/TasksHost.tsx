"use client";

import { useEffect, useRef, useState } from "react";
import versions from "@/lib/module-html-version.json";
import { usePrintFrame } from "@/lib/print-frame";

const ITEMS = [
  { id: "work", label: "Bảng việc" },
  { id: "team", label: "Đội nhóm" },
];

export function TasksHost({ projectId, actorId, showReport, taskId = "", person = "", board = "" }: { projectId: string; actorId: string; showReport: boolean; taskId?: string; person?: string; board?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  usePrintFrame(frame);
  const boot = useRef({ projectId, taskId, person });
  boot.current = { projectId, taskId, person };
  function deliverBoot(win: Window | null | undefined) {
    if (!win) return;
    const current = boot.current;
    win.postMessage({ type: "ap:boot", project: current.projectId, task: current.taskId, person: current.person }, window.location.origin);
  }
  const [tab, setTab] = useState("work");
  const [readyProject, setReadyProject] = useState("");
  const [opening, setOpening] = useState(false);
  const [navigationError, setNavigationError] = useState("");
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestedTab = useRef("work");
  const restoredFilters = useRef(false);
  const filterKey = `ap-task-filters-${actorId}-${projectId}`;
  useEffect(() => { restoredFilters.current = false; }, [filterKey, board, taskId, person]);
  function saveFilters() {
    const current = (frame.current?.contentWindow as (Window & { state?: { me?: unknown; board?: string; q?: string; phonePane?: string } }) | null)?.state;
    if (!current?.me) return;
    const board = ["all", "mine", "open", "late", "done"].includes(current.board || "") ? current.board : "all";
    try { sessionStorage.setItem(filterKey, JSON.stringify({ board, q: String(current.q || "").slice(0, 160) })); } catch {}
  }
  function restoreFilters(win: Window & { state?: { board?: string; q?: string } }) {
    if (restoredFilters.current || taskId || person || !win.state) return;
    restoredFilters.current = true;
    if (["all", "mine", "open", "late", "done"].includes(board)) { win.state.board = board; win.state.q = ""; return; }
    try {
      const saved = JSON.parse(sessionStorage.getItem(filterKey) || "{}") as { board?: unknown; q?: unknown };
      if (typeof saved.board === "string" && ["all", "mine", "open", "late", "done"].includes(saved.board)) win.state.board = saved.board;
      if (typeof saved.q === "string") win.state.q = saved.q.slice(0, 160);
    } catch {}
  }
  useEffect(() => () => { if (retryTimer.current) clearTimeout(retryTimer.current); }, [projectId]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || !event.data) return;
      if (event.data.type === "ap:ready") deliverBoot(event.source as Window);
      if (event.data.type === "ap:error") {
        if (retryTimer.current) clearTimeout(retryTimer.current);
        loadFailed.current = true;
        setOpening(false);
        setNavigationError(`Không tải được công việc: ${String(event.data.message || "lỗi máy chủ").slice(0, 160)}`);
        return;
      }
      if (event.data.type !== "ap:navigate") return;
      if (["work", "team", ...(showReport ? ["report"] : [])].includes(event.data.id)) setTab(event.data.id);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [showReport]);
  const items = showReport ? [...ITEMS, { id: "report", label: "Báo cáo" }] : ITEMS;

  function openTab(id: string) {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    requestedTab.current = id;
    setOpening(true);
    setNavigationError("");
    const tryOpen = (left: number) => {
      const win = frame.current?.contentWindow as (Window & { setView?: (name: string) => void; state?: { me?: unknown; board?: string; q?: string; phonePane?: string } }) | null;
      if (win?.state?.me && typeof win.setView === "function") {
        try {
          restoreFilters(win);
          if (id === "work" && win.state) win.state.phonePane = "list";
          win.setView(id);
          setTab(id);
          setReadyProject(projectId);
          setOpening(false);
        } catch {
          setOpening(false);
          setNavigationError("Chưa mở được mục này. Vui lòng thử lại.");
        }
        return;
      }
      if (left > 0) retryTimer.current = setTimeout(() => tryOpen(left - 1), 200);
      else {
        setOpening(false);
        setNavigationError("Nội dung chưa sẵn sàng. Kiểm tra kết nối rồi thử lại.");
      }
    };
    tryOpen(50);
  }

  const handledDoc = useRef<Document | null>(null);
  const loadFailed = useRef(false);
  function handleLoad(el: HTMLIFrameElement) {
    if (!el.contentDocument || handledDoc.current === el.contentDocument) return;
    handledDoc.current = el.contentDocument;
    el.contentWindow?.postMessage({ type: "ap:text-size", size: document.documentElement.dataset.textSize || "normal" }, window.location.origin);
    const win = el.contentWindow;
    const doc = el.contentDocument;
    const remember = (change: Event) => {
      if (change.type === "input" && (change.target as Element | null)?.id !== "q") return;
      if (change.type === "click") {
        if (!(change.target as Element | null)?.closest("#main .chip, #main .metric, #main .member-card button")) return;
        window.setTimeout(saveFilters, 0);
        return;
      }
      saveFilters();
    };
    doc?.addEventListener("input", remember);
    doc?.addEventListener("click", remember, true);
    win?.postMessage({ type: "ap:theme", theme: document.documentElement.dataset.theme || "light" }, window.location.origin);
    deliverBoot(win);
    openTab(requestedTab.current);
  }
  useEffect(() => {
    // The iframe can finish loading before React hydrates and attaches onLoad, so check once on mount.
    const el = frame.current;
    if (el?.contentDocument?.readyState === "complete" && el.contentWindow?.location.href !== "about:blank") handleLoad(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  return (
    <div className={readyProject === projectId ? "finance-host is-ready" : "finance-host"}>
      <nav className="fnbar" data-tour="tasks-nav" aria-label="Chức năng giao việc">
        <div className="fn-group">
          <span className="fn-label" aria-hidden="true">Việc</span>
          {items.map((item) => (
            <button key={item.id} type="button" className={tab === item.id ? "on" : ""} aria-pressed={tab === item.id} onClick={() => openTab(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </nav>
      <div role="status" aria-live="polite">
        {opening || readyProject !== projectId ? <div className="module-load-status">Đang mở nội dung…</div> : null}
        {navigationError ? <div className="module-load-status is-error"><span>{navigationError}</span><button type="button" onClick={() => { if (loadFailed.current) { loadFailed.current = false; frame.current?.contentWindow?.location.reload(); } openTab(requestedTab.current); }}>Thử lại</button></div> : null}
      </div>
      <iframe
        ref={frame}
        title="Giao việc"
        inert={readyProject !== projectId}
        key={projectId}
        src={`/m4/app.html?v=${versions.tasks}`}
        onLoad={(event) => handleLoad(event.currentTarget)}
      />
    </div>
  );
}
