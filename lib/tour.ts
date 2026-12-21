// Spotlight tour: danh mục tour theo trang và bộ nạp lười cho public/tour/tour.js.
// Hub không tải tour.js/tour.css cho tới khi người dùng bấm xem hướng dẫn.

/** Đổi khi sửa public/tour/*; giữ khớp VERSION trong tour.js (scripts/test-tour.cjs kiểm tra). */
export const TOUR_ASSET_VERSION = "18";

export type TourEntry = { id: string; title: string; steps: number; file: "hub" | "finance" | "tasks"; requires?: string };
/** Trang phân hệ chỉ có tour khi nội dung thật hiện ra (không phải màn "chưa có quyền"). */
const MODULE = '[data-tour="module-header"]';

/** Số bước phải khớp tệp tour (scripts/test-tour.cjs kiểm tra). */
export const PAGE_TOURS: Record<string, TourEntry[]> = {
  "/": [{ id: "hub:home", title: "Trang chính", steps: 10, file: "hub" }],
  "/notifications": [{ id: "hub:notifications", title: "Thông báo", steps: 8, file: "hub" }],
  "/activity": [{ id: "hub:activity", title: "Lịch sử hoạt động", steps: 6, file: "hub" }],
  "/me": [{ id: "hub:me", title: "Tài khoản", steps: 6, file: "hub" }],
  "/m/onoff": [{ id: "hub:onoff", title: "Lịch ON/OFF", steps: 10, file: "hub", requires: MODULE }],
  "/m/incidents": [{ id: "hub:incidents", title: "Báo cáo sự cố", steps: 9, file: "hub", requires: MODULE }],
  "/m/patrol-field": [{ id: "hub:patrol-field", title: "Quét tuần tra", steps: 8, file: "hub", requires: MODULE }],
  "/m/patrol-admin": [{ id: "hub:patrol-admin", title: "Tuần tra", steps: 10, file: "hub", requires: MODULE }],
  "/m/cs-admin": [{ id: "hub:cs-admin", title: "Chăm sóc cư dân", steps: 8, file: "hub", requires: MODULE }],
  "/m/cs-resident": [{ id: "hub:cs-resident", title: "Cổng cư dân", steps: 8, file: "hub", requires: MODULE }],
  "/m/bmb": [{ id: "hub:bmb", title: "Báo cáo tháng", steps: 9, file: "hub", requires: MODULE }],
  "/admin/accounts": [{ id: "hub:accounts", title: "Quản lý tài khoản", steps: 9, file: "hub" }],
  "/admin/permissions": [{ id: "hub:permissions", title: "Phân quyền", steps: 10, file: "hub" }],
  "/admin/roles": [{ id: "hub:roles", title: "Vai trò", steps: 8, file: "hub" }],
  "/modules": [{ id: "hub:modules", title: "Danh mục phân hệ", steps: 7, file: "hub" }],
  "/admin": [{ id: "hub:admin", title: "Cấu hình phân hệ", steps: 6, file: "hub" }],
  "/admin/residents": [{ id: "hub:residents", title: "Gán căn hộ", steps: 6, file: "hub" }],
  "/m/finance": [
    { id: "finance:budget-create", title: "Tạo ngân sách", steps: 11, file: "finance", requires: MODULE },
    { id: "finance:budget", title: "Ngân sách: tổng quan", steps: 9, file: "finance", requires: MODULE },
    { id: "finance:spend", title: "Chi tiêu: duyệt và trả lại", steps: 7, file: "finance", requires: MODULE },
    { id: "hub:cashflow", title: "Dòng tiền: tải mẫu và nạp dự kiến", steps: 5, file: "hub", requires: MODULE },
  ],
  "/m/tasks": [
    { id: "tasks:assign", title: "Giao việc: từng bước", steps: 9, file: "tasks", requires: MODULE },
    { id: "tasks:work", title: "Bảng việc", steps: 6, file: "tasks", requires: MODULE },
  ],
};

type ApTour = {
  start: (id: string, options?: { onEnd?: (result: { id: string; completed: boolean }) => void }) => boolean;
  get: (id: string) => { id: string; steps: unknown[] } | null;
  hasSeen: (id: string) => boolean;
  markSeen: (id: string) => void;
  setUser: (id: string | null) => void;
  setBottomInset?: (px: number) => void;
  active: { id: string } | null;
};
type TourWindow = Window & { apTour?: ApTour };

/** Khóa lưu tour đã xem: giống seenKey trong tour.js để Hub đọc được mà không cần tải engine. */
export function tourSeenKey(user: string | null | undefined) {
  const id = String(user ?? "").trim().replace(/[^A-Za-z0-9._@-]/g, "_").slice(0, 80);
  return `apTour:seen:${id || "guest"}`;
}

let tourUser = "";
export function setTourUser(id: string) {
  tourUser = id;
  try { sessionStorage.setItem("apTour:user", id); } catch { /* không bắt buộc */ }
  (window as TourWindow).apTour?.setUser(id);
}
function readSeen(): string[] {
  try { const list = JSON.parse(localStorage.getItem(tourSeenKey(tourUser)) || "[]"); return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
export function hasSeenTour(id: string) { return readSeen().includes(id); }
export function markTourSeen(id: string) {
  const list = readSeen();
  if (list.includes(id)) return;
  try { localStorage.setItem(tourSeenKey(tourUser), JSON.stringify([...list, id].slice(-200))); } catch { /* không bắt buộc */ }
}

const loads = new WeakMap<Document, Map<string, Promise<void>>>();
function inject(doc: Document, kind: "script" | "style", src: string) {
  let cache = loads.get(doc);
  if (!cache) { cache = new Map(); loads.set(doc, cache); }
  const known = cache.get(src);
  if (known) return known;
  const promise = new Promise<void>((resolve, reject) => {
    const node = kind === "script" ? Object.assign(doc.createElement("script"), { src, async: false }) : Object.assign(doc.createElement("link"), { rel: "stylesheet", href: src });
    node.dataset.apTour = "";
    node.addEventListener("load", () => resolve(), { once: true });
    node.addEventListener("error", () => { cache.delete(src); node.remove(); reject(new Error(src)); }, { once: true });
    (kind === "script" ? doc.body : doc.head).appendChild(node);
  });
  cache.set(src, promise);
  return promise;
}

/** Tải engine + tệp tour vào cửa sổ (Hub, hoặc iframe cùng nguồn của phân hệ). */
async function ensureTour(win: TourWindow, { file, id, steps }: TourEntry) {
  const doc = win.document;
  const v = TOUR_ASSET_VERSION;
  const styled = doc.querySelector('link[href^="/tour/tour.css"]');
  await Promise.all([styled ? Promise.resolve() : inject(doc, "style", `/tour/tour.css?v=${v}`), win.apTour ? Promise.resolve() : inject(doc, "script", `/tour/tour.js?v=${v}`)]);
  // Load the current script if the iframe registered an older set of steps.
  if (win.apTour && win.apTour.get(id)?.steps.length !== steps) await inject(doc, "script", `/tour/tours/${file}.js?v=${v}`);
  if (!win.apTour) throw new Error("tour unavailable");
  if (tourUser) win.apTour.setUser(tourUser);
  return win.apTour;
}

/** Cửa sổ chạy tour: Hub, hoặc iframe phân hệ (Tài chính, Giao việc) cùng nguồn. */
function hostWindow(entry: TourEntry): TourWindow | null {
  // Giao việc chạy ở Hub (chỉ được cả thanh chức năng của Hub lẫn nội dung trong khung nhờ bộ chọn "frame:").
  if (entry.file === "hub" || entry.file === "tasks") return window as TourWindow;
  const frame = document.querySelector<HTMLIFrameElement>("#noi-dung iframe");
  try { return frame?.contentWindow?.document?.body ? frame.contentWindow as TourWindow : null; } catch { return null; }
}

/**
 * Tour phù hợp với màn hình đang mở, đưa lên đầu danh sách:
 * Dòng tiền → tour nạp dự kiến; Chi tiêu → duyệt chi; còn lại → Tạo ngân sách.
 */
export function orderToursForScreen(entries: TourEntry[]): TourEntry[] {
  if (entries.length < 2) return entries;
  const finance = entries.some(entry => entry.id.startsWith("finance:"));
  if (!finance) return entries;
  let id = "finance:budget-create";
  try {
    if (document.querySelector(".finance-host--cashflow")) id = "hub:cashflow";
    else {
      const win = hostWindow(entries.find(entry => entry.file === "finance") || entries[0]);
      const shown = (selector: string) => { const node = win?.document.querySelector(selector); return !!node && node.getClientRects().length > 0; };
      if (shown("#tab-actuals") && !shown('[data-tour="budget-toolbar"]')) id = "finance:spend";
    }
  } catch { /* khung chưa sẵn sàng */ }
  const first = entries.find(entry => entry.id === id);
  return first ? [first, ...entries.filter(entry => entry !== first)] : entries;
}

/** Tour dùng được trên màn hình hiện tại (trang phân hệ không hiện khi tài khoản chưa có quyền). */
export function tourAvailable(entry: TourEntry) {
  return !entry.requires || !!document.querySelector(entry.requires);
}

export function frameTourReady(entry: TourEntry) { return entry.file === "hub" || hostWindow(entry) !== null; }

/** Dòng tiền đang che khung: chỉ kéo về Ngân sách/Chi tiêu khi tour thật sự chạy trong iframe. */
async function revealFinanceFrame(entry: TourEntry) {
  if (entry.file !== "finance") return;
  const host = document.querySelector(".finance-host");
  if (!host?.classList.contains("finance-host--cashflow")) return;
  const tab = entry.id === "finance:spend" ? "tab-actuals" : "tab-plans";
  host.querySelector<HTMLButtonElement>(`[data-finance-tab="${tab}"]`)?.click();
  const start = Date.now();
  while (host.classList.contains("finance-host--cashflow") && Date.now() - start < 1500) {
    await new Promise(resolve => window.setTimeout(resolve, 40));
  }
}

export async function startTour(entry: TourEntry, options: { beforeStart?: () => void; onEnd?: (completed: boolean) => void } = {}) {
  const { beforeStart, onEnd } = options;
  await revealFinanceFrame(entry);
  const win = hostWindow(entry);
  if (!win) throw new Error("frame not ready");
  const api = await ensureTour(win, entry);
  if (api.get(entry.id)?.steps.length !== entry.steps) throw new Error("tour unavailable");
  beforeStart?.();
  if (win !== window) {
    // Thanh điều hướng điện thoại của Hub nằm đè lên đáy khung nhúng: báo cho engine để nâng bottom sheet.
    const frame = document.querySelector<HTMLIFrameElement>("#noi-dung iframe");
    const bar = document.querySelector<HTMLElement>(".tabbar");
    const barRect = bar && bar.getClientRects().length ? bar.getBoundingClientRect() : null;
    const frameRect = frame?.getBoundingClientRect();
    api.setBottomInset?.(barRect && frameRect ? Math.max(0, Math.round(frameRect.bottom - barRect.top)) : 0);
    try { (win as Window).focus(); } catch { /* khung khác */ }
  }
  const started = api.start(entry.id, { onEnd: result => { markTourSeen(entry.id); onEnd?.(result.completed); } });
  if (!started) throw new Error("tour not started");
  window.dispatchEvent(new CustomEvent("aptour:hub-start", { detail: { id: entry.id } }));
}
