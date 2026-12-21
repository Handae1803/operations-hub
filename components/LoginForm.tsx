"use client";

import { useEffect, useRef, useState } from "react";
import { FirstLoginForm } from "@/components/FirstLoginForm";

type DemoAccount = { account: string; name: string };

export function LoginForm({ demos, next = "" }: { demos: DemoAccount[]; next?: string }) {
  const submitting = useRef(false);
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [opening, setOpening] = useState(false);
  const [firstLogin, setFirstLogin] = useState(false);
  const errorMessage = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) errorMessage.current?.focus();
  }, [error]);

  async function login(payload: { account: string; password?: string; demo?: boolean }) {
    if (submitting.current) return;
    submitting.current = true;
    let navigating = false;
    setPending(true); setError("");
    try {
      const response = await fetch("/api/login", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      });
      if (!response.ok) {
        if (response.status === 428) { setPassword(""); setFirstLogin(true); return; }
        setError(response.status === 429 ? "Đã thử quá nhiều lần. Vui lòng thử lại sau." : response.status === 401 ? "Tài khoản hoặc mật khẩu chưa đúng. Kiểm tra rồi thử lại." : "Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.");
        return;
      }
      // Rebuild the page after the cookie is set; the client router may hold
      // protected route responses fetched before authentication.
      setOpening(true);
      window.location.assign(next || "/?start=1");
      navigating = true;
    } catch { setError("Không kết nối được máy chủ. Vui lòng thử lại."); }
    finally {
      if (!navigating) {
        setOpening(false);
        submitting.current = false;
        setPending(false);
      }
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    await login({ account, password });
  }

  if (firstLogin) return <FirstLoginForm next={next} initialEmail={account.includes("@") ? account : ""} onBack={() => setFirstLogin(false)} />;

  return (
    <form className="hub-login-form" onSubmit={onSubmit}>
      <label className="field">
        <span>Tài khoản</span>
        <input
          value={account}
          onChange={(event) => setAccount(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Tài khoản được cấp"
          required
        />
      </label>
      <div className="field">
        <label htmlFor="login-password">Mật khẩu</label>
        <span className="pw">
          <input
            id="login-password"
            type={show ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            placeholder="Mật khẩu"
            required
          />
          <button className="eye" type="button" aria-controls="login-password" aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"} onClick={() => setShow((value) => !value)}>
            {show ? "Ẩn" : "Hiện"}
          </button>
        </span>
      </div>
      {error ? <p className="error" ref={errorMessage} tabIndex={-1}>{error}</p> : null}
      <button className="primary block" type="submit" disabled={pending} aria-busy={pending}>
        {opening ? "Đang mở trang…" : pending ? "Đang đăng nhập…" : "Đăng nhập"}
      </button>
      <button className="secondary" type="button" disabled={pending} onClick={() => {
        setPassword(""); setError(""); setFirstLogin(true);
      }}>Đăng nhập lần đầu ?</button>
      <p className="login-help">Không vào được? Liên hệ quản trị viên Demo Property.</p>
      {demos.length ? <div className="demo">
        <p>Dùng thử trên máy này</p>
        <div className="demo-row">
          {demos.map((item) => (
            <button
              key={item.account}
              className="dchip"
              type="button"
              disabled={pending}
              onClick={() => void login({ account: item.account, demo: true })}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div> : null}
    </form>
  );
}
