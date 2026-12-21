"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { PAGE_TOURS, hasSeenTour, markTourSeen, setTourUser, startTour, tourAvailable, type TourEntry } from "@/lib/tour";
import { useLang } from "@/components/Language";
import { translate } from "@/lib/i18n";
import "@/app/tour-help.css";

/** Gợi ý nhỏ, tự tắt được, ở lần đầu mở một trang có hướng dẫn từng bước. Không tải tour.js cho tới khi bấm xem. */
export function TourPrompt({ userId }: { userId: string }) {
  const pathname = usePathname();
  const { lang } = useLang();
  const [entry, setEntry] = useState<TourEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const tr = (text: string) => translate(lang, text);
  useEffect(() => { setTourUser(userId); }, [userId]);
  useEffect(() => {
    setEntry(null);
    const candidate = (PAGE_TOURS[pathname] ?? []).find(item => item.file === "hub");
    // Màn quét đã chia sẵn từng bước; gợi ý nổi chỉ che nút trên điện thoại. Hướng dẫn vẫn mở được bằng nút “?”.
    if (!candidate || hasSeenTour(candidate.id) || pathname === "/m/patrol-field") return;
    const timer = window.setTimeout(() => { if (!hasSeenTour(candidate.id) && tourAvailable(candidate) && !document.querySelector(".ap-tour")) setEntry(candidate); }, 1200);
    return () => window.clearTimeout(timer);
  }, [pathname, userId]);
  useEffect(() => {
    const hide = () => setEntry(null);
    window.addEventListener("aptour:hub-start", hide);
    return () => window.removeEventListener("aptour:hub-start", hide);
  }, []);
  if (!entry) return null;
  async function start(current: TourEntry) {
    setBusy(true);
    try { await startTour(current); setEntry(null); }
    catch { setBusy(false); return; }
    setBusy(false);
  }
  function dismiss(current: TourEntry) { markTourSeen(current.id); setEntry(null); }
  return <aside className="tour-prompt" aria-label={tr("Gợi ý hướng dẫn")} aria-live="polite" data-no-translate>
    <span className="tour-prompt-icon" aria-hidden="true">?</span>
    <p><b>{tr("Lần đầu dùng trang này?")}</b></p>
    <div className="tour-prompt-actions">
      <button type="button" className="tour-prompt-start" disabled={busy} onClick={() => void start(entry)}>{busy ? tr("Đang mở…") : tr("Xem hướng dẫn 1 phút")}</button>
      <button type="button" className="tour-prompt-later" onClick={() => dismiss(entry)}>{tr("Để sau")}</button>
    </div>
    <button type="button" className="tour-prompt-close" aria-label={tr("Đóng gợi ý")} title={tr("Đóng gợi ý")} onClick={() => dismiss(entry)}>×</button>
  </aside>;
}
