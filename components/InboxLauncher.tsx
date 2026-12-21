"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CreateForm, api, type AssignContext } from "./TaskBoard";
import "@/app/tasks.css";

type Notice = { id: string; projectId: string; kind: string; taskId: string; from: string; title: string; body: string; at: string; read: boolean };
type Thread = { with: string; last: string; lastFrom: string; at: string; unread: number };
type Message = { id: string; from: string; to: string; body: string; at: string; mine: boolean };
type Contact = { name: string; email: string };
type Unread = { notices: number; messages: number };
type Tab = "notices" | "messages";

const KIND: Record<string, { icon: string; label: string }> = {
  assign: { icon: "📌", label: "Giao việc" },
  review: { icon: "🕒", label: "Chờ xác nhận" },
  done: { icon: "✅", label: "Hoàn thành" },
  return: { icon: "↩️", label: "Trả lại" },
  comment: { icon: "💬", label: "Trao đổi" },
  notify: { icon: "📣", label: "Thông báo" },
};
const VN = "Asia/Ho_Chi_Minh";
function dayKey(iso: string) { return new Intl.DateTimeFormat("en-CA", { timeZone: VN }).format(new Date(iso)); }
function dayLabel(iso: string) {
  const key = dayKey(iso);
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86400000).toISOString());
  if (key === today) return "Hôm nay";
  if (key === yesterday) return "Hôm qua";
  return new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: VN }).format(new Date(iso));
}
function clock(iso: string) { return new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: VN }).format(new Date(iso)); }

function ago(iso: string) {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "vừa xong";
  if (min < 60) return `${min} phút`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} giờ`;
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));
}
function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts.length > 1 ? parts[parts.length - 2][0] : "") + (parts[parts.length - 1]?.[0] || "")).toUpperCase();
}

async function inbox<T>(query: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`/api/inbox${query}`, body ? { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { credentials: "same-origin", cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Không đọc được hộp thư.");
  return json as T;
}

export function InboxLauncher({ projectId, canAssign }: { projectId: string; canAssign: boolean }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("messages");
  const [unread, setUnread] = useState<Unread>({ notices: 0, messages: 0 });
  const [notices, setNotices] = useState<Notice[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [people, setPeople] = useState<Contact[]>([]);
  const [me, setMe] = useState("");
  const [chatWith, setChatWith] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [assign, setAssign] = useState<AssignContext | null>(null);
  const [toast, setToast] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const total = unread.notices + unread.messages;

  const refreshCounts = useCallback(async () => {
    try { setUnread(await inbox<Unread>("?view=counts")); } catch { /* giữ số cũ */ }
  }, []);
  const refreshAll = useCallback(async () => {
    try {
      const data = await inbox<{ me: string; notices: Notice[]; threads: Thread[]; people: Contact[]; unread: Unread }>("?view=all");
      setMe(data.me); setNotices(data.notices); setThreads(data.threads); setPeople(data.people); setUnread(data.unread); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, []);
  const loadThread = useCallback(async (name: string) => {
    try { const data = await inbox<{ messages: Message[] }>(`?view=thread&with=${encodeURIComponent(name)}`); setMessages(data.messages); void refreshCounts(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [refreshCounts]);

  useEffect(() => {
    void refreshCounts();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void (open ? refreshAll() : refreshCounts()); }, 30000);
    const focus = () => void refreshCounts();
    window.addEventListener("focus", focus);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", focus); };
  }, [open, refreshAll, refreshCounts]);
  useEffect(() => {
    if (!open) return;
    // Mở hộp thư: có thông báo mới mà không có tin nhắn mới thì vào Thông báo, còn lại vào Chat.
    setTab(unread.notices && !unread.messages ? "notices" : "messages");
    void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, refreshAll]);
  useEffect(() => {
    if (!chatWith) return;
    void loadThread(chatWith);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void loadThread(chatWith); }, 10000);
    return () => window.clearInterval(timer);
  }, [chatWith, loadThread]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !assign) setOpen(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, assign]);

  async function openNotice(item: Notice) {
    try {
      if (!item.read) await inbox("", { action: "read", ids: [item.id] });
      if (item.taskId) {
        if (item.projectId !== projectId) await fetch("/api/project", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId: item.projectId }) });
        window.location.href = `/m/tasks?task=${encodeURIComponent(item.taskId)}`;
        return;
      }
      void refreshAll();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  async function readAll() {
    try { await inbox("", { action: "read" }); await refreshAll(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !chatWith) return;
    try {
      const data = await inbox<{ message: Message }>("", { action: "send", to: chatWith, body });
      setMessages((list) => [...list, data.message]); setDraft("");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  async function quickAssign() {
    try { setAssign(await api<AssignContext>("assignContext")); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  const needle = q.trim().toLocaleLowerCase("vi");
  const match = (name: string, email = "") => !needle || name.toLocaleLowerCase("vi").includes(needle) || email.toLowerCase().includes(needle);
  const talked = new Set(threads.map((item) => item.with));
  const shownThreads = threads.filter((item) => match(item.with, people.find((p) => p.name === item.with)?.email));
  const others = people.filter((person) => !talked.has(person.name) && match(person.name, person.email));
  const partner = people.find((person) => person.name === chatWith);
  const startChat = (name: string) => { setChatWith(name); setQ(""); setMessages([]); };

  return (
    <>
      <button type="button" className={open ? "ib-fab on" : "ib-fab"} aria-label={total ? `Hộp thư, ${total} chưa đọc` : "Hộp thư"} aria-expanded={open} aria-controls="hub-inbox" onClick={() => setOpen((v) => !v)}>
        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12 2.5C6.48 2.5 2 6.66 2 11.8c0 2.93 1.46 5.54 3.75 7.24V22.5l3.43-1.88c.9.25 1.84.38 2.82.38 5.52 0 10-4.16 10-9.2S17.52 2.5 12 2.5Zm1.02 12.38-2.55-2.72-4.97 2.72 5.47-5.81 2.61 2.72 4.91-2.72-5.47 5.81Z" /></svg>
        {total ? <span className="ib-badge">{total > 99 ? "99+" : total}</span> : null}
      </button>
      {open ? (
        <div className="ib-panel" id="hub-inbox" ref={panel} role="dialog" aria-label="Hộp thư">
          <div className="ib-head">
            {chatWith ? (
              <>
                <button type="button" className="ib-back" aria-label="Về danh sách chat" onClick={() => { setChatWith(""); void refreshAll(); }}>←</button>
                <span className="ib-av ib-av-head" aria-hidden="true">{initials(chatWith)}</span>
                <span className="ib-head-title"><strong>{chatWith}</strong>{partner?.email ? <small>{partner.email}</small> : null}</span>
              </>
            ) : <span className="ib-head-title"><strong>Hộp thư</strong></span>}
            <span className="ib-head-tools">
              {canAssign ? <button type="button" className="ib-assign" onClick={() => void quickAssign()}>+ Giao việc</button> : null}
              <button type="button" className="ib-close" aria-label="Đóng hộp thư" onClick={() => setOpen(false)}>×</button>
            </span>
          </div>
          {!chatWith ? (
            <div className="ib-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === "messages"} className={tab === "messages" ? "on" : ""} onClick={() => setTab("messages")}>💬 Chat{unread.messages ? <span>{unread.messages}</span> : null}</button>
              <button type="button" role="tab" aria-selected={tab === "notices"} className={tab === "notices" ? "on" : ""} onClick={() => setTab("notices")}>🔔 Thông báo{unread.notices ? <span>{unread.notices}</span> : null}</button>
            </div>
          ) : null}
          {error ? <p className="ib-error" role="alert">{error}</p> : null}
          {toast ? <p className="ib-toast" role="status">{toast}</p> : null}

          {!chatWith && tab === "notices" ? (
            <div className="ib-body">
              {unread.notices ? <div className="ib-bar"><span>{unread.notices} chưa đọc</span><button type="button" className="ib-link" onClick={() => void readAll()}>Đánh dấu đã đọc hết</button></div> : null}
              <ul className="ib-list">
                {notices.map((item, index) => {
                  const kind = KIND[item.kind] || { icon: "🔔", label: "Thông báo" };
                  const newDay = index === 0 || dayKey(notices[index - 1].at) !== dayKey(item.at);
                  return (
                    <li key={item.id}>
                      {newDay ? <p className="ib-day">{dayLabel(item.at)}</p> : null}
                      <button type="button" className={item.read ? "ib-item" : "ib-item unread"} onClick={() => void openNotice(item)}>
                        <span className={`ib-icon k-${item.kind}`} aria-hidden="true">{kind.icon}</span>
                        <span className="ib-text"><span className="ib-row"><i>{kind.label}</i><em>{ago(item.at)}</em></span><b>{item.title}</b>{item.body ? <small>{item.body}</small> : null}</span>
                        {!item.read ? <span className="ib-unread-dot" aria-label="Chưa đọc" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {!notices.length ? <p className="ib-empty">Chưa có thông báo.</p> : null}
            </div>
          ) : null}

          {!chatWith && tab === "messages" ? (
            <div className="ib-body">
              <div className="ib-search">
                <input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="🔍 Tìm người" aria-label="Tìm người để chat" />
              </div>
              {shownThreads.length ? <p className="ib-section">Cuộc trò chuyện</p> : null}
              <ul className="ib-list">
                {shownThreads.map((item) => (
                  <li key={item.with}><button type="button" className={item.unread ? "ib-item unread" : "ib-item"} onClick={() => startChat(item.with)}>
                    <span className="ib-av">{initials(item.with)}</span>
                    <span className="ib-text"><span className="ib-row"><b>{item.with}</b><em>{ago(item.at)}</em></span><small>{item.lastFrom === me ? "Bạn: " : ""}{item.last}</small></span>
                    {item.unread ? <span className="ib-dot">{item.unread}</span> : null}
                  </button></li>
                ))}
              </ul>
              {others.length ? <p className="ib-section">Mọi người</p> : null}
              <ul className="ib-list">
                {others.map((person) => (
                  <li key={person.name}><button type="button" className="ib-item" onClick={() => startChat(person.name)}>
                    <span className="ib-av soft">{initials(person.name)}</span>
                    <span className="ib-text"><b>{person.name}</b>{person.email ? <small>{person.email}</small> : null}</span>
                    <span className="ib-go" aria-hidden="true">Chat</span>
                  </button></li>
                ))}
              </ul>
              {!shownThreads.length && !others.length ? <p className="ib-empty">{q ? "Không tìm thấy ai." : "Chưa có ai cùng dự án."}</p> : null}
            </div>
          ) : null}

          {chatWith ? (
            <>
              <div className="ib-body ib-chat">
                {messages.map((item, index) => {
                  const prev = messages[index - 1];
                  const newDay = !prev || dayKey(prev.at) !== dayKey(item.at);
                  const together = (x: Message | undefined, y: Message | undefined) => !!x && !!y && dayKey(x.at) === dayKey(y.at) && x.mine === y.mine && Math.abs(Date.parse(y.at) - Date.parse(x.at)) < 5 * 60000;
                  const sameRun = together(prev, item);
                  const continues = together(item, messages[index + 1]);
                  return (
                    <div key={item.id} className="ib-msg-wrap">
                      {newDay ? <p className="ib-day center">{dayLabel(item.at)}</p> : null}
                      <div className={`ib-msg${item.mine ? " mine" : ""}${sameRun ? " run" : ""}${continues ? " cont" : ""}`}>
                        {!item.mine ? <span className="ib-av mini" aria-hidden="true">{continues ? "" : initials(item.from)}</span> : null}
                        <div><p>{item.body}</p><small>{clock(item.at)}</small></div>
                      </div>
                    </div>
                  );
                })}
                {!messages.length ? <div className="ib-empty"><span className="ib-av big">{initials(chatWith)}</span><p>Chưa có tin nhắn.</p></div> : null}
                <div ref={end} />
              </div>
              <form className="ib-compose" onSubmit={send}>
                <textarea rows={1} value={draft} maxLength={1000} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(event); } }} placeholder="Nhắn tin…" aria-label={`Tin nhắn cho ${chatWith}`} />
                <button className="ib-send" disabled={!draft.trim()} aria-label="Gửi"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3.4 10.1 16 12 3.4 13.9z" /></svg></button>
              </form>
            </>
          ) : null}
        </div>
      ) : null}
      {assign ? <CreateForm board={assign} parent={null} onClose={() => setAssign(null)} onDone={(ids) => { setAssign(null); window.dispatchEvent(new Event("hub:tasks-changed")); setToast(ids.length > 1 ? `Đã giao ${ids.length} việc.` : "Đã giao việc."); window.setTimeout(() => setToast(""), 4000); }} /> : null}
    </>
  );
}
