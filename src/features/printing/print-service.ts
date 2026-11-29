"use client";
import { buildReceiptLines, encodeEscPos, type ReceiptData, type ReceiptTemplate } from "./receipt";

/**
 * Printing adapters.
 *  - "browser": window.print() on the receipt preview (works everywhere,
 *    choose the thermal printer & paper size in the OS print dialog)
 *  - "bridge": raw ESC/POS bytes POSTed to a local printing bridge
 *    (see tools/print-bridge). Needs NEXT_PUBLIC_PRINT_BRIDGE_URL or a URL
 *    saved per device in localStorage ("kp.printBridgeUrl").
 */
export type PrintMode = "browser" | "bridge";

const STORAGE_KEY = "kp.printBridgeUrl";
const MODE_KEY = "kp.printMode";

export function getBridgeUrl(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_KEY) || process.env.NEXT_PUBLIC_PRINT_BRIDGE_URL || null;
}

export function setBridgeUrl(url: string | null): void {
  if (url) window.localStorage.setItem(STORAGE_KEY, url);
  else window.localStorage.removeItem(STORAGE_KEY);
}

export function getPrintMode(): PrintMode {
  if (typeof window === "undefined") return "browser";
  return window.localStorage.getItem(MODE_KEY) === "bridge" && getBridgeUrl() ? "bridge" : "browser";
}

export function setPrintMode(mode: PrintMode): void {
  window.localStorage.setItem(MODE_KEY, mode);
}

export async function printViaBridge(data: ReceiptData, template: ReceiptTemplate, options: { openDrawer?: boolean } = {}): Promise<void> {
  const url = getBridgeUrl();
  if (!url) throw new Error("Alamat printing bridge belum diatur");
  const bytes = encodeEscPos(buildReceiptLines(data, template), template.paperWidth, { cut: true, openDrawer: options.openDrawer });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/print`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Blob([bytes as BlobPart]),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Printer bridge menolak (${res.status})`);
  } catch (error) {
    throw new Error(error instanceof Error && error.name === "AbortError" ? "Printer bridge tidak merespons" : error instanceof Error ? error.message : "Gagal mencetak");
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBridge(): Promise<boolean> {
  const url = getBridgeUrl();
  if (!url) return false;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Browser printing: the caller renders <ReceiptPreview className="print-area" /> first. */
export function printViaBrowser(): void {
  window.print();
}
