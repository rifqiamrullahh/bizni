import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ReceiptData, ReceiptTemplate } from "@/features/printing/receipt";

export interface SaleDetail {
  id: string;
  invoiceNumber: string;
  status: "completed" | "voided" | "partially_returned" | "returned";
  paymentStatus: "paid" | "partial" | "unpaid";
  createdAt: string;
  branchName: string;
  cashierName: string;
  customerName: string | null;
  source: "online" | "offline";
  needsReview: boolean;
  reviewReason: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  grandTotal: number;
  totalCost: number;
  receipt: ReceiptData;
  template: ReceiptTemplate;
  logoUrl: string | null;
}

export async function loadSaleDetail(tenantId: string, saleId: string): Promise<SaleDetail | null> {
  const supabase = await createSupabaseServerClient();
  const { data: sale, error } = await supabase
    .from("sales")
    .select(
      "*, branches(name), customers(name), sale_items(product_name, variant_name, sku, quantity, unit_price, discount_amount, line_total), sale_payments(amount, tendered, type, payment_methods(name))",
    )
    .eq("tenant_id", tenantId)
    .eq("id", saleId)
    .maybeSingle();
  if (error) throw error;
  if (!sale) return null;

  const [{ data: settings }, { data: template }, { data: cashier }] = await Promise.all([
    supabase.from("store_settings").select("*").eq("tenant_id", tenantId).single(),
    supabase.from("receipt_templates").select("*").eq("tenant_id", tenantId).eq("is_default", true).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", sale.cashier_id).maybeSingle(),
  ]);

  const logoUrl = settings?.logo_path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/store-assets/${settings.logo_path}` : null;
  return {
    id: sale.id,
    invoiceNumber: sale.invoice_number,
    status: sale.status,
    paymentStatus: sale.payment_status,
    createdAt: sale.created_at,
    branchName: sale.branches?.name ?? "",
    cashierName: cashier?.full_name || "Kasir",
    customerName: sale.customers?.name ?? null,
    source: sale.source as "online" | "offline",
    needsReview: sale.needs_review,
    reviewReason: sale.review_reason,
    voidReason: sale.void_reason,
    voidedAt: sale.voided_at,
    grandTotal: sale.grand_total,
    totalCost: sale.total_cost,
    logoUrl,
    template: {
      paperWidth: (template?.paper_width ?? settings?.receipt_paper) === "80" ? "80" : "58",
      showLogo: template?.show_logo ?? true,
      showAddress: template?.show_address ?? true,
      showWhatsapp: template?.show_whatsapp ?? true,
      showCashier: template?.show_cashier ?? true,
      showCustomer: template?.show_customer ?? true,
      showSku: template?.show_sku ?? false,
      headerText: template?.header_text ?? null,
      footerText: template?.footer_text ?? null,
    },
    receipt: {
      storeName: settings?.store_name ?? "",
      address: settings?.address,
      whatsapp: settings?.whatsapp,
      branchName: sale.branches?.name ?? null,
      invoiceNumber: sale.invoice_number,
      date: new Date(sale.created_at),
      timezone: settings?.timezone ?? "Asia/Jakarta",
      cashierName: cashier?.full_name || "Kasir",
      customerName: sale.customers?.name ?? null,
      items: sale.sale_items.map((i) => ({
        name: [i.product_name, i.variant_name].filter(Boolean).join(" - "),
        sku: i.sku,
        quantity: i.quantity,
        unitPrice: i.unit_price,
        discountAmount: i.discount_amount,
        lineTotal: i.line_total,
      })),
      subtotal: sale.subtotal,
      itemDiscountTotal: sale.item_discount_total,
      transactionDiscount: sale.transaction_discount,
      taxLabel: settings?.tax_label ?? "Pajak",
      taxAmount: sale.tax_amount,
      taxInclusive: sale.tax_inclusive,
      shippingFee: sale.shipping_fee,
      grandTotal: sale.grand_total,
      payments: sale.sale_payments.map((p) => ({ label: p.payment_methods?.name ?? p.type, amount: p.amount, tendered: p.tendered })),
      changeAmount: sale.change_amount,
      dueAmount: sale.due_amount,
      note: sale.note,
      isVoided: sale.status === "voided",
      isReprint: true,
    },
  };
}
