"use client";
import { Icon } from "@/components/icons";

import { useEffect, useRef, useState } from "react";
import { parsePatrolQr } from "@/lib/patrol-qr";

export function PatrolQrScanner({ projectId, points, onDetected }: {
  projectId: string;
  points: { id: string; active: boolean }[];
  onDetected: (pointId: string, token: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const callbackRef = useRef(onDetected);
  callbackRef.current = onDetected;
  const pointsRef = useRef(points);
  pointsRef.current = points;

  useEffect(() => {
    if (!open) return;
    const video = videoRef.current;
    let alive = true;
    let controls: { stop: () => void } | null = null;
    void (async () => {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        if (!alive || !videoRef.current) return;
        const reader = new BrowserQRCodeReader();
        const started = await reader.decodeFromConstraints({ video: { facingMode: "environment" }, audio: false }, videoRef.current, (result, _scanError, activeControls) => {
          if (!result || !alive) return;
          const parsed = parsePatrolQr(result.getText(), window.location.origin);
          if (!parsed || parsed.projectId !== projectId) { setError("Mã QR không thuộc dự án đang chọn."); return; }
          const point = pointsRef.current.find(item => item.id === parsed.pointId);
          if (!point?.active) { setError("Điểm này không còn mở trong dự án."); return; }
          alive = false;
          activeControls.stop();
          callbackRef.current(point.id, parsed.token);
          setError("");
          setOpen(false);
        });
        if (alive) controls = started;
        else started.stop();
      } catch (cause) {
        const denied = cause instanceof Error && (cause.name === "NotAllowedError" || cause.name === "SecurityError");
        if (alive) setError(denied ? "Camera chưa được cấp quyền. Mở cài đặt quyền của trang web, cho phép Camera rồi bấm đóng và mở lại camera." : "Không mở được camera. Hãy cấp quyền camera hoặc dùng ứng dụng Camera của điện thoại để quét tem.");
      }
    })();
    return () => {
      alive = false;
      controls?.stop();
      const stream = video?.srcObject;
      if (stream instanceof MediaStream) stream.getTracks().forEach(track => track.stop());
      if (video) video.srcObject = null;
    };
  }, [open, projectId]);

  return <div className="patrol-scanner wide">
    <button type="button" className={open ? "secondary patrol-scan-button" : "primary patrol-scan-button"} aria-expanded={open} onClick={() => { setError(""); setOpen(value => !value); }}><Icon name="camera" size={20} />{open ? "Đóng camera" : "Quét mã QR"}</button>
    {open ? <p className="hint-line" role="status">Đưa toàn bộ mã QR vào khung hình, giữ máy ổn định và tránh ánh sáng phản chiếu.</p> : null}
    {open ? <video ref={videoRef} autoPlay muted playsInline aria-label="Khung camera quét mã QR" /> : null}
    {error ? <p role="alert" className="hint-line">{error}</p> : null}
  </div>;
}
