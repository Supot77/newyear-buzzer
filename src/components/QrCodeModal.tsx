"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Maximize2, Minimize2, X } from "lucide-react";

interface QrCodeModalProps {
  open: boolean;
  onClose: () => void;
  joinUrl: string;
  subtitle?: string;
  initialFullscreen?: boolean;
}

export function QrCodeModal({
  open,
  onClose,
  joinUrl,
  subtitle,
  initialFullscreen = false,
}: QrCodeModalProps) {
  const [dataUrl, setDataUrl] = useState<string>("");
  const [isFullscreen, setIsFullscreen] = useState(initialFullscreen);

  useEffect(() => {
    if (open) {
      setIsFullscreen(initialFullscreen);
    }
  }, [open, initialFullscreen]);

  useEffect(() => {
    if (!open || !joinUrl) return;
    void QRCode.toDataURL(joinUrl, { width: 720, margin: 2 })
      .then(setDataUrl)
      .catch(() => setDataUrl(""));
  }, [open, joinUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="QR Code สำหรับผู้เล่นสแกนเข้าห้อง"
      className={`fixed inset-0 z-50 flex items-center justify-center ${isFullscreen ? "p-0" : "p-4"}`}
      style={{ backgroundColor: "var(--overlay-scrim)" }}
      onClick={onClose}
    >
      <div
        className={
          isFullscreen
            ? "flex h-[100dvh] w-full flex-col justify-between p-6 sm:p-10 text-center"
            : "w-full max-w-sm rounded-2xl border p-6 text-center shadow-2xl"
        }
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          color: "var(--ink-primary)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className={`font-extrabold ${isFullscreen ? "text-2xl sm:text-3xl" : "text-lg"}`}>
            สแกนเพื่อเข้าเล่น
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              aria-label={isFullscreen ? "ย่อขนาดหน้าต่าง QR Code" : "ขยาย QR Code เต็มจอ"}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-bold hover:bg-[var(--bg-muted)]"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  ย่อขนาด
                </>
              ) : (
                <>
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  เต็มจอ
                </>
              )}
            </button>
            <button
              type="button"
              aria-label="ปิดหน้าต่าง QR Code"
              onClick={onClose}
              className="cursor-pointer rounded-lg p-2 hover:bg-[var(--bg-muted)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="my-4 flex flex-1 flex-col items-center justify-center gap-3">
          {dataUrl && (
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              aria-label={isFullscreen ? "คลิกเพื่อย่อขนาด QR Code" : "คลิกเพื่อขยาย QR Code เต็มจอ"}
              className="cursor-pointer rounded-2xl border p-2 transition-transform hover:scale-[1.02]"
              style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-surface)" }}
            >
              <img
                src={dataUrl}
                alt="QR Code เข้าห้องตอบคำถาม"
                className={
                  isFullscreen
                    ? "h-[min(64dvh,64vw,520px)] w-[min(64dvh,64vw,520px)] rounded-xl"
                    : "h-64 w-64 rounded-xl"
                }
              />
            </button>
          )}
          {subtitle && (
            <p className={`font-semibold ${isFullscreen ? "text-lg sm:text-xl" : "text-sm"}`}>
              {subtitle}
            </p>
          )}
          <p
            className={`break-all text-[var(--ink-secondary)] ${
              isFullscreen ? "text-base sm:text-lg" : "text-sm"
            }`}
          >
            {joinUrl}
          </p>
        </div>
      </div>
    </div>
  );
}
