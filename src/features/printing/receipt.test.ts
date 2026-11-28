import { describe, expect, it } from "vitest";
import { buildReceiptLines, CHARS_PER_LINE, DEFAULT_TEMPLATE, encodeEscPos, renderReceiptText, twoColumns, type ReceiptData } from "./receipt";

const data: ReceiptData = {
  storeName: "Toko Batik Sekar",
  address: "Jl. Slamet Riyadi No. 10, Solo",
  whatsapp: "081234567890",
  invoiceNumber: "INV-PST-20261128-0001",
  date: new Date("2026-11-28T03:15:00Z"),
  cashierName: "Rina",
  customerName: "Bu Sari",
  items: [
    { name: "Batik Tulis Parang Kusumo Sutra Premium Extra Panjang", quantity: 2, unitPrice: 250_000, discountAmount: 10_000, lineTotal: 490_000 },
  ],
  subtotal: 500_000,
  itemDiscountTotal: 10_000,
  transactionDiscount: 49_000,
  taxAmount: 0,
  taxInclusive: false,
  shippingFee: 15_000,
  grandTotal: 456_000,
  payments: [{ label: "Tunai", amount: 456_000, tendered: 500_000 }],
  changeAmount: 44_000,
  dueAmount: 0,
};

describe("receipt", () => {
  it.each(["58", "80"] as const)("never exceeds paper width (%s mm)", (paper) => {
    const text = renderReceiptText(buildReceiptLines(data, { ...DEFAULT_TEMPLATE, paperWidth: paper }), paper);
    for (const line of text.split("\n")) expect(line.length).toBeLessThanOrEqual(CHARS_PER_LINE[paper]);
    expect(text).toContain("INV-PST-20261128-0001");
    expect(text).toContain("456.000");
    expect(text).toContain("Kembalian");
    expect(text).toContain("28/11/2026 10:15");
  });
  it("aligns two columns", () => {
    expect(twoColumns("Total", "1.000", 12)).toBe("Total  1.000");
  });
  it("encodes ESC/POS with init and cut", () => {
    const bytes = encodeEscPos(buildReceiptLines(data, DEFAULT_TEMPLATE), "58");
    expect(Array.from(bytes.slice(0, 2))).toEqual([0x1b, 0x40]);
    expect(Array.from(bytes.slice(-4))).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });
  it("marks offline and voided receipts", () => {
    const text = renderReceiptText(buildReceiptLines({ ...data, isOffline: true, isVoided: true }, DEFAULT_TEMPLATE), "58");
    expect(text).toContain("OFFLINE");
    expect(text).toContain("DIBATALKAN");
  });
});
