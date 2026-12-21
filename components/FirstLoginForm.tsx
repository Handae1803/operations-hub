"use client";

import { useRef, useState } from "react";

export function FirstLoginForm({ next, initialEmail, onBack }: { next: string; initialEmail: string; onBack: () => void }) {
  const sending = useRef(false);
  const [stage, setStage] = useState<"send" | "verify" | "set-password">("send");
  const [email, setEmail] = useState(initialEmail);
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [code, setCode] = useState("");
  const [grant, setGrant] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function backToEmail() {
    setTemporaryPassword(""); setCode(""); setGrant(""); setPassword(""); setConfirmation("");
    setError(""); setStage("send");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    if (stage === "set-password" && password !== confirmation) {
      setError("Hai lần nhập mật khẩu mới chưa giống nhau.");
      return;
    }
    sending.current = true;
    setBusy(true); setError("");
    const payload = stage === "send" ? {} : stage === "verify" ? { temporaryPassword: temporaryPassword.trim(), code: code.trim() } : { grant, password, confirmation };
    try {
      const response = await fetch("/api/login/first", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: stage, email: email.trim(), ...payload }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; grant?: string };
      if (!response.ok) { setError(body.error || "Chưa thực hiện được yêu cầu. Vui lòng thử lại."); return; }
      if (stage === "send") setStage("verify");
      else if (stage === "verify") {
        if (!body.grant) { setError("Không nhận được phiên xác nhận. Vui lòng thử lại."); return; }
        setGrant(body.grant);
        setTemporaryPassword(""); setCode("");
        setStage("set-password");
      } else {
        setGrant(""); setPassword(""); setConfirmation("");
        window.location.assign(next || "/?start=1");
      }
    } catch { setError("Không kết nối được máy chủ. Vui lòng thử lại."); }
    finally { sending.current = false; setBusy(false); }
  }

  return <form className="hub-login-form" onSubmit={submit}>
    <h2>{stage === "send" ? "Đăng nhập lần đầu" : stage === "verify" ? "Xác nhận email" : "Đặt mật khẩu của bạn"}</h2>
    {stage === "send" ? <label className="field">
      <span>Email / Outlook đã đăng ký</span>
      <input type="email" autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} required autoFocus />
    </label> : null}
    {stage === "verify" ? <>
      <p className="login-help" role="status">Nếu email đã được đăng ký cho lần đầu, bạn sẽ nhận mật khẩu tạm thời và mã xác nhận. Kiểm tra cả thư rác. Thông tin xác nhận có hiệu lực 10 phút.</p>
      <label className="field"><span>Mật khẩu tạm thời</span><input type="password" autoComplete="off" maxLength={16} value={temporaryPassword} onChange={event => setTemporaryPassword(event.target.value)} required autoFocus /></label>
      <label className="field"><span>Mã xác nhận</span><input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value)} required /></label>
    </> : null}
    {stage === "set-password" ? <>
      <p className="login-help">Bạn đã xác nhận email. Hãy đặt mật khẩu mới trước khi vào hệ thống.</p>
      <label className="field"><span>Mật khẩu mới, ít nhất 12 ký tự</span><input type="password" autoComplete="new-password" minLength={12} maxLength={1024} value={password} onChange={event => setPassword(event.target.value)} required autoFocus /></label>
      <label className="field"><span>Nhập lại mật khẩu mới</span><input type="password" autoComplete="new-password" minLength={12} maxLength={1024} value={confirmation} onChange={event => setConfirmation(event.target.value)} required /></label>
    </> : null}
    {error ? <p className="error" role="alert">{error}</p> : null}
    <button className="primary block" type="submit" disabled={busy} aria-busy={busy}>{busy ? "Đang xử lý…" : stage === "send" ? "Gửi email xác nhận" : stage === "verify" ? "Xác nhận" : "Lưu mật khẩu và đăng nhập"}</button>
    {stage !== "send" ? <button className="secondary" type="button" disabled={busy} onClick={backToEmail}>Yêu cầu gửi lại</button> : null}
    <button className="secondary" type="button" disabled={busy} onClick={onBack}>Quay lại đăng nhập</button>
  </form>;
}
