"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LANGS, LANG_COOKIE, isLang, type Lang } from "@/lib/i18n";

type ApI18n = { setLang: (lang: Lang) => Promise<void> };
declare global { interface Window { apI18n?: ApI18n } }

type Ctx = { lang: Lang; setLang: (lang: Lang) => void };
const LanguageContext = createContext<Ctx>({ lang: "vi", setLang: () => {} });

/** Chờ bộ dịch (public/i18n/translator.js) sẵn sàng rồi áp dụng ngôn ngữ cho toàn trang. */
function whenReady(run: (api: ApI18n) => void, tries = 0) {
  if (window.apI18n) { run(window.apI18n); return; }
  if (tries > 100) { document.documentElement.classList.remove("i18n-pending"); return; }
  window.setTimeout(() => whenReady(run, tries + 1), 30);
}

/**
 * Lưu lựa chọn vào cookie (máy chủ đặt <html lang> và ẩn trang trong lúc dịch) và localStorage,
 * rồi báo cho các phân hệ nhúng đổi theo.
 */
export function LanguageProvider({ initial, children }: { initial: Lang; children: React.ReactNode }) {
  const [lang, setState] = useState<Lang>(initial);
  useEffect(() => { whenReady(api => void api.setLang(initial)); }, [initial]);
  const setLang = useCallback((next: Lang) => {
    if (!isLang(next)) return;
    setState(next);
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    try { localStorage.setItem("apLang", next); } catch { /* không bắt buộc */ }
    whenReady(api => void api.setLang(next));
    document.querySelectorAll("iframe").forEach(frame => { try { frame.contentWindow?.postMessage({ type: "ap:lang", lang: next }, window.location.origin); } catch { /* khung khác nguồn */ } });
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLang() { return useContext(LanguageContext); }

/** Nút chuyển 3 ngôn ngữ: VI | EN | 한. Nhãn nút giữ nguyên ở mọi ngôn ngữ. */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  return <div className={`lang-switch ${className}`} role="group" aria-label="Ngôn ngữ" data-no-translate>
    {LANGS.map(item => <button key={item.id} type="button" lang={item.id} aria-pressed={lang === item.id} className={lang === item.id ? "on" : ""} title={item.label} onClick={() => setLang(item.id)}>{item.short}</button>)}
  </div>;
}
