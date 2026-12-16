/**
 * Receipt model + plain-text layout for thermal printers (58 mm / 80 mm)
 * + ESC/POS byte encoder. Pure functions (no DOM) so they are unit-testable
 * and reusable by the browser print preview and the local printing bridge.
 */
import { formatQty, formatRupiahPlain, type Rupiah } from "@/lib/utils/money";

export type PaperWidth = "58" | "80";

/** Characters per line in Font A for common printers. */
export const CHARS_PER_LINE: Record<PaperWidth, number> = { "58": 32, "80": 48 };

export interface ReceiptTemplate {
  paperWidth: PaperWidth;
  showLogo: boolean;
  showAddress: boolean;
  showWhatsapp: boolean;
  showCashier: boolean;
  showCustomer: boolean;
  showSku: boolean;
  headerText: string | null;
  footerText: string | null;
}

export interface ReceiptItem {
  name: string;
  sku?: string;
  quantity: number;
  unitPrice: Rupiah;
  discountAmount: Rupiah;
  lineTotal: Rupiah;
}

export interface ReceiptPayment {
  label: string;
  amount: Rupiah;
  tendered: Rupiah;
}

export interface ReceiptData {
  storeName: string;
  logoUrl?: string | null;
  address?: string | null;
  whatsapp?: string | null;
  branchName?: string | null;
  invoiceNumber: string;
  date: Date;
  timezone?: string;
  cashierName?: string | null;
  customerName?: string | null;
  items: ReceiptItem[];
  subtotal: Rupiah;
  itemDiscountTotal: Rupiah;
  transactionDiscount: Rupiah;
  taxLabel?: string;
  taxAmount: Rupiah;
  taxInclusive: boolean;
  shippingFee: Rupiah;
  grandTotal: Rupiah;
  payments: ReceiptPayment[];
  changeAmount: Rupiah;
  dueAmount: Rupiah;
  note?: string | null;
  isOffline?: boolean;
  isVoided?: boolean;
  isReprint?: boolean;
}

export const DEFAULT_TEMPLATE: ReceiptTemplate = {
  paperWidth: "58",
  showLogo: true,
  showAddress: true,
  showWhatsapp: true,
  showCashier: true,
  showCustomer: true,
  showSku: false,
  headerText: null,
  footerText: "Terima kasih telah berbelanja",
};

export type ReceiptLine =
  | { kind: "text"; text: string; align: "left" | "center" | "right"; bold?: boolean; size?: "normal" | "double" }
  | { kind: "divider"; char: string }
  | { kind: "feed"; lines: number };

function wrap(text: string, width: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (word.length > width) {
      if (current) lines.push(current);
      for (let i = 0; i < word.length; i += width) lines.push(word.slice(i, i + width));
      current = "";
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > width) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

/** "Left ........ Right" on one line (right side never truncated). */
export function twoColumns(left: string, right: string, width: number): string {
  const space = width - right.length;
  if (space <= 1) return `${left}\n${right.padStart(width)}`;
  const l = left.length > space - 1 ? left.slice(0, space - 1) : left;
  return l + " ".repeat(width - l.length - right.length) + right;
}

function formatDate(date: Date, timezone = "Asia/Jakarta"): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(",", "")
    .replace(/\./g, ":");
}

export function buildReceiptLines(data: ReceiptData, template: ReceiptTemplate): ReceiptLine[] {
  const width = CHARS_PER_LINE[template.paperWidth];
  const out: ReceiptLine[] = [];
  const center = (text: string, bold = false, size: "normal" | "double" = "normal") =>
    wrap(text, size === "double" ? Math.floor(width / 2) : width).forEach((t) =>
      out.push({ kind: "text", text: t, align: "center", bold, size }),
    );
  const left = (text: string, bold = false) => out.push({ kind: "text", text, align: "left", bold });
  const row = (l: string, r: string, bold = false) =>
    twoColumns(l, r, width).split("\n").forEach((t) => left(t, bold));
  const divider = (char = "-") => out.push({ kind: "divider", char });

  center(data.storeName, true, "double");
  if (data.branchName) center(data.branchName);
  if (template.showAddress && data.address) center(data.address);
  if (template.showWhatsapp && data.whatsapp) center(`WA: ${data.whatsapp}`);
  if (template.headerText) center(template.headerText);
  divider("=");

  row("No", data.invoiceNumber);
  row("Tanggal", formatDate(data.date, data.timezone));
  if (template.showCashier && data.cashierName) row("Kasir", data.cashierName);
  if (template.showCustomer && data.customerName) row("Pelanggan", data.customerName);
  if (data.isOffline) center("** TRANSAKSI OFFLINE - MENUNGGU SINKRON **");
  if (data.isVoided) center("*** DIBATALKAN ***", true);
  if (data.isReprint) center("-- CETAK ULANG --");
  divider();

  for (const item of data.items) {
    wrap(item.name, width).forEach((t) => left(t));
    if (template.showSku && item.sku) left(`  ${item.sku}`);
    row(`  ${formatQty(item.quantity)} x ${formatRupiahPlain(item.unitPrice)}`, formatRupiahPlain(item.lineTotal + item.discountAmount));
    if (item.discountAmount > 0) row("  Diskon", `-${formatRupiahPlain(item.discountAmount)}`);
  }
  divider();

  row("Subtotal", formatRupiahPlain(data.subtotal - data.itemDiscountTotal));
  if (data.transactionDiscount > 0) row("Diskon", `-${formatRupiahPlain(data.transactionDiscount)}`);
  if (data.taxAmount > 0) {
    const label = `${data.taxLabel ?? "Pajak"}${data.taxInclusive ? " (termasuk)" : ""}`;
    row(label, formatRupiahPlain(data.taxAmount));
  }
  if (data.shippingFee > 0) row("Ongkos kirim", formatRupiahPlain(data.shippingFee));
  row("TOTAL", formatRupiahPlain(data.grandTotal), true);
  divider();

  for (const p of data.payments) row(p.label, formatRupiahPlain(p.tendered));
  if (data.changeAmount > 0) row("Kembalian", formatRupiahPlain(data.changeAmount), true);
  if (data.dueAmount > 0) row("Sisa tagihan (tempo)", formatRupiahPlain(data.dueAmount), true);

  if (data.note) {
    divider();
    wrap(`Catatan: ${data.note}`, width).forEach((t) => left(t));
  }
  if (template.footerText) {
    divider();
    center(template.footerText);
  }
  out.push({ kind: "feed", lines: 3 });
  return out;
}

/** Plain text (monospace) rendering — used for preview, tests and share. */
export function renderReceiptText(lines: ReceiptLine[], paper: PaperWidth): string {
  const width = CHARS_PER_LINE[paper];
  return lines
    .flatMap((line) => {
      if (line.kind === "divider") return [line.char.repeat(width)];
      if (line.kind === "feed") return [];
      const text = line.text;
      if (line.align === "center") {
        const pad = Math.max(0, Math.floor((width - text.length * (line.size === "double" ? 2 : 1)) / 2));
        return [" ".repeat(pad) + text];
      }
      if (line.align === "right") return [text.padStart(width)];
      return [text];
    })
    .join("\n");
}

// --------------------------------------------------------------------
// ESC/POS encoder
// --------------------------------------------------------------------
const ESC = 0x1b;
const GS = 0x1d;

/** Thermal printers default to code page PC437; strip non-ASCII safely. */
function toAscii(text: string): number[] {
  return Array.from(text.normalize("NFD").replace(/[̀-ͯ]/g, "")).map((ch) => {
    const code = ch.charCodeAt(0);
    return code >= 0x20 && code <= 0x7e ? code : 0x3f; // '?'
  });
}

export function encodeEscPos(lines: ReceiptLine[], paper: PaperWidth, options: { cut?: boolean; openDrawer?: boolean } = {}): Uint8Array {
  const width = CHARS_PER_LINE[paper];
  const bytes: number[] = [ESC, 0x40]; // initialize
  const LF = 0x0a;
  for (const line of lines) {
    if (line.kind === "feed") {
      bytes.push(ESC, 0x64, Math.min(line.lines, 10));
      continue;
    }
    if (line.kind === "divider") {
      bytes.push(ESC, 0x61, 0, ...toAscii(line.char.repeat(width)), LF);
      continue;
    }
    const align = line.align === "center" ? 1 : line.align === "right" ? 2 : 0;
    bytes.push(ESC, 0x61, align);
    bytes.push(ESC, 0x45, line.bold ? 1 : 0);
    bytes.push(GS, 0x21, line.size === "double" ? 0x11 : 0x00);
    bytes.push(...toAscii(line.text), LF);
  }
  bytes.push(ESC, 0x45, 0, GS, 0x21, 0, ESC, 0x61, 0);
  if (options.openDrawer) bytes.push(ESC, 0x70, 0, 0x19, 0xfa);
  if (options.cut ?? true) bytes.push(GS, 0x56, 0x42, 0x00); // partial cut with feed
  return Uint8Array.from(bytes);
}


/** Builds a readable plain-text receipt for sharing through WhatsApp. */
export function buildWhatsAppReceiptMessage(data: ReceiptData, template: ReceiptTemplate): string {
  const body = renderReceiptText(buildReceiptLines(data, template), template.paperWidth)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
  return [data.isOffline ? "NOTA SEMENTARA (TRANSAKSI OFFLINE)" : "NOTA PEMBELIAN", body].filter(Boolean).join("\n\n");
}
