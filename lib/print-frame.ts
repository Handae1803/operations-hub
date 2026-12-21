"use client";

import { useEffect, type RefObject } from "react";

export function usePrintFrame(frame: RefObject<HTMLIFrameElement | null>) {
  useEffect(() => {
    const media = window.matchMedia("print");
    let timer = 0;
    function apply() {
      const node = frame.current;
      if (!node) return;
      if (!media.matches) {
        node.style.height = "";
        return;
      }
      const doc = node.contentDocument;
      const height = doc ? Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0) : 0;
      if (height > 0) node.style.height = `${height}px`;
    }
    function schedule() {
      window.clearTimeout(timer);
      apply();
      timer = window.setTimeout(apply, 60);
    }
    if (media.matches) schedule();
    media.addEventListener("change", schedule);
    window.addEventListener("beforeprint", schedule);
    window.addEventListener("afterprint", apply);
    return () => {
      window.clearTimeout(timer);
      media.removeEventListener("change", schedule);
      window.removeEventListener("beforeprint", schedule);
      window.removeEventListener("afterprint", apply);
    };
  }, [frame]);
}
