"use client";
import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Camera barcode scanner (ZXing). Debounces repeated reads of the same code. */
export function CameraScanner({ open, onOpenChange, onDetected }: { open: boolean; onOpenChange: (open: boolean) => void; onDetected: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const onDetectedRef = useRef(onDetected);
  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;
    let controls: IScannerControls | null = null;
    let cancelled = false;
    let last = { code: "", at: 0 };
    void (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const reader = new BrowserMultiFormatReader();
        if (cancelled || !videoRef.current) return;
        controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: "environment" } } }, videoRef.current, (result) => {
          if (!result) return;
          const code = result.getText();
          const now = Date.now();
          if (code === last.code && now - last.at < 1500) return;
          last = { code, at: now };
          navigator.vibrate?.(60);
          onDetectedRef.current(code);
        });
        if (cancelled) controls.stop();
      } catch (e) {
        setError(e instanceof Error && e.name === "NotAllowedError" ? "Izin kamera ditolak. Aktifkan izin kamera di browser." : "Kamera tidak tersedia di perangkat ini.");
      }
    })();
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, [open]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setError(null);
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Scan barcode</DialogTitle>
          <DialogDescription>Arahkan kamera ke barcode. Produk otomatis masuk keranjang.</DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>
        ) : (
          <div className="relative overflow-hidden rounded-lg bg-black">
            <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
