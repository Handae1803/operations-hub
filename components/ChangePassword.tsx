"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Đổi mật khẩu của chính mình. Cần mật khẩu hiện tại; mật khẩu mới ít nhất 8 ký tự. */
export function ChangePassword({ openFromMenu = false }: { openFromMenu?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(openFromMenu);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const problem = next && next.length < 8 ? "Mật khẩu mới cần ít nhất 8 ký tự." : again && again !== next ? "Hai lần nhập mật khẩu mới chưa giống nhau." : "";
  useEffect(() => {
    if (openFromMenu) { setOpen(true); setDone(false); }
  }, [openFromMenu]);
  function closeForm() {
    setCurrent("");
    setNext("");
    setAgain("");
    setShow(false);
    setError("");
    setOpen(false);
    if (openFromMenu) router.replace("/me#doi-mat-khau", { scroll: false });
  }
  if (!open) return <div className="list">
    <div className="it static">
      <span className="t"><b>Mật khẩu</b><small role="status">{done ? "Đã đổi mật khẩu. Các phiên đăng nhập khác đã bị đăng xuất." : "Đổi mật khẩu đăng nhập của bạn."}</small></span>
      <button className="secondary slim" type="button" onClick={() => { setOpen(true); setDone(false); }}>Đổi mật khẩu</button>
    </div>
  </div>;
  return <form className="form-card form-grid change-password" onSubmit={async (event) => {
    event.preventDefault();
    if (busy) return;
    if (problem || !current || !next || next !== again) { setError(problem || "Điền đủ ba ô."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/me/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ current, next }) });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) { setError(body.error || "Không đổi được mật khẩu."); return; }
      closeForm(); setDone(true);
    } catch { setError("Mất kết nối. Thử lại."); }
    finally { setBusy(false); }
  }}>
    <label className="labeled wide"><span>Mật khẩu hiện tại</span><input type={show ? "text" : "password"} autoComplete="current-password" maxLength={1024} value={current} onChange={event => setCurrent(event.target.value)} autoFocus required /></label>
    <label className="labeled wide"><span>Mật khẩu mới (ít nhất 8 ký tự)</span><input type={show ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={1024} value={next} onChange={event => setNext(event.target.value)} required /></label>
    <label className="labeled wide"><span>Nhập lại mật khẩu mới</span><input type={show ? "text" : "password"} autoComplete="new-password" maxLength={1024} value={again} onChange={event => setAgain(event.target.value)} required /></label>
    <label className="check wide"><input type="checkbox" checked={show} onChange={event => setShow(event.target.checked)} /> Hiện mật khẩu</label>
    {problem || error ? <p className="scan-error wide" role="alert">{error || problem}</p> : null}
    <button className="primary" type="submit" disabled={busy || Boolean(problem)}>{busy ? "Đang đổi…" : "Lưu mật khẩu mới"}</button>
    <button className="secondary" type="button" disabled={busy} onClick={closeForm}>Hủy</button>
  </form>;
}
