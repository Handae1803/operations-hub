"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { Icon } from "./icons";

type Mode = "light" | "dark" | "system";
type TextSize = "compact" | "normal" | "large";
const KEY = "ap-appearance-v2";
const TEXT_KEY = "ap-text-size-v1";
const AppearanceContext = createContext<{ mode: Mode; setMode: (mode: Mode) => void; textSize: TextSize; setTextSize: (size: TextSize) => void }>({ mode: "light", setMode: () => {}, textSize: "normal", setTextSize: () => {} });

function storedMode(value: string | null): Mode {
  return value === "dark" || value === "system" ? value : "light";
}
function storedTextSize(value: string | null): TextSize { return value === "compact" || value === "large" ? value : "normal"; }

function apply(mode: Mode) {
  const theme = mode === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll("iframe").forEach(frame => frame.contentWindow?.postMessage({ type: "ap:theme", theme }, location.origin));
}
function applyTextSize(size: TextSize) {
  document.documentElement.dataset.textSize = size;
  document.querySelectorAll("iframe").forEach(frame => frame.contentWindow?.postMessage({ type: "ap:text-size", size }, location.origin));
}

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const [mode, setState] = useState<Mode>("light");
  const [textSize, setTextState] = useState<TextSize>("normal");
  useEffect(() => {
    let current: Mode = "light";
    try { current = storedMode(localStorage.getItem(KEY)); } catch {}
    setState(current); apply(current);
    const media = matchMedia("(prefers-color-scheme: dark)");
    const refresh = () => apply(current);
    const storage = (event: StorageEvent) => {
      if (event.key !== KEY) return;
      current = storedMode(event.newValue);
      setState(current); apply(current);
    };
    media.addEventListener("change", refresh); window.addEventListener("storage", storage);
    const change = (event: Event) => { current = (event as CustomEvent<Mode>).detail; };
    window.addEventListener("ap:appearance-mode", change);
    return () => { media.removeEventListener("change", refresh); window.removeEventListener("storage", storage); window.removeEventListener("ap:appearance-mode", change); };
  }, []);
  useEffect(() => {
    let current: TextSize = "normal";
    try { current = storedTextSize(localStorage.getItem(TEXT_KEY)); } catch {}
    setTextState(current);
    applyTextSize(current);
    const storage = (event: StorageEvent) => {
      if (event.key !== TEXT_KEY) return;
      current = storedTextSize(event.newValue);
      setTextState(current);
      applyTextSize(current);
    };
    window.addEventListener("storage", storage);
    return () => window.removeEventListener("storage", storage);
  }, []);
  function setMode(next: Mode) {
    setState(next); apply(next);
    try { localStorage.setItem(KEY, next); } catch {}
    window.dispatchEvent(new CustomEvent("ap:appearance-mode", { detail: next }));
  }
  function setTextSize(next: TextSize) {
    setTextState(next);
    applyTextSize(next);
    try { localStorage.setItem(TEXT_KEY, next); } catch {}
  }
  return <AppearanceContext.Provider value={{ mode, setMode, textSize, setTextSize }}>{children}</AppearanceContext.Provider>;
}

export function AppearanceSelect() {
  const { mode, setMode } = useContext(AppearanceContext);
  return <label className="appearance-select" title="Giao diện sáng, tối hoặc theo thiết bị"><Icon name="sun" size={17}/><span className="sr-only">Chế độ giao diện</span><select aria-label="Chế độ giao diện" value={mode} onChange={event => setMode(event.target.value as Mode)}><option value="system">Theo máy</option><option value="light">Sáng</option><option value="dark">Tối</option></select></label>;
}
export function TextSizeSelect({ inMenu = false }: { inMenu?: boolean }) {
  const { textSize, setTextSize } = useContext(AppearanceContext);
  return <label className={`text-size-select${inMenu ? " in-menu" : ""}`}><span>Cỡ chữ</span><select aria-label="Cỡ chữ giao diện" value={textSize} onChange={event => setTextSize(event.target.value as TextSize)}><option value="compact">Gọn</option><option value="normal">Chuẩn</option><option value="large">Lớn</option></select></label>;
}
