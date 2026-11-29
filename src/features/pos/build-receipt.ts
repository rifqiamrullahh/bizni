import type { CartTotals } from "@/features/sales/pricing";
import type { Settlement } from "@/features/sales/payments";
import type { ReceiptData, ReceiptTemplate } from "@/features/printing/receipt";
import type { CatalogItem, CachedPaymentMethod } from "@/features/sync/db";
import type { PosConfig } from "./pos-config";

export function buildPosReceipt(args: {
  config: PosConfig;
  totals: CartTotals;
  settlement: Settlement;
  catalog: ReadonlyMap<string, CatalogItem>;
  methods: ReadonlyMap<string, CachedPaymentMethod>;
  invoiceNumber: string;
  cashierName: string;
  customerName: string | null;
  note: string | null;
  offline: boolean;
  date?: Date;
}): { data: ReceiptData; template: ReceiptTemplate } {
  const { config, totals, settlement } = args;
  return {
    template: config.receipt,
    data: {
      storeName: config.storeName,
      address: config.address,
      whatsapp: config.whatsapp,
      branchName: config.branchName,
      invoiceNumber: args.invoiceNumber,
      date: args.date ?? new Date(),
      timezone: config.timezone,
      cashierName: args.cashierName,
      customerName: args.customerName,
      items: totals.lines.map((l) => {
        const item = args.catalog.get(l.variantId);
        return {
          name: [item?.productName ?? "Produk", item?.variantName].filter(Boolean).join(" - "),
          sku: item?.sku,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          discountAmount: l.discountAmount,
          lineTotal: l.lineTotal,
        };
      }),
      subtotal: totals.subtotal,
      itemDiscountTotal: totals.itemDiscountTotal,
      transactionDiscount: totals.transactionDiscount,
      taxLabel: config.taxLabel,
      taxAmount: totals.taxAmount,
      taxInclusive: totals.taxInclusive,
      shippingFee: totals.shippingFee,
      grandTotal: totals.grandTotal,
      payments: settlement.payments.map((p) => ({ label: args.methods.get(p.methodId)?.name ?? p.type, amount: p.amount, tendered: p.tendered })),
      changeAmount: settlement.changeAmount,
      dueAmount: settlement.dueAmount,
      note: args.note,
      isOffline: args.offline,
    },
  };
}
