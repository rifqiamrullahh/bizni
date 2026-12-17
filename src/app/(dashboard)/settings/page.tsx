import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SettingsView } from "@/features/settings/components/settings-view";

export const metadata: Metadata = { title: "Pengaturan" };

function social(links: unknown, key: string): string | null {
  if (links && typeof links === "object" && key in links) {
    const v = (links as Record<string, unknown>)[key];
    return typeof v === "string" ? v : null;
  }
  return null;
}

export default async function SettingsPage() {
  const ctx = await requirePageContext("settings.manage");
  const supabase = await createSupabaseServerClient();
  const [{ data: s, error }, { data: t }, { data: methods }, { data: branches }] = await Promise.all([
    supabase.from("store_settings").select("*").eq("tenant_id", ctx.tenantId).single(),
    supabase.from("receipt_templates").select("*").eq("tenant_id", ctx.tenantId).eq("is_default", true).maybeSingle(),
    supabase.from("payment_methods").select("id, type, name, is_active").eq("tenant_id", ctx.tenantId).order("sort_order"),
    supabase.from("branches").select("id, code, name, address, phone, status").eq("tenant_id", ctx.tenantId).order("name"),
  ]);
  if (error || !s) throw new Error("Pengaturan toko tidak ditemukan");
  return (
    <SettingsView
      settings={{
        storeName: s.store_name,
        themeColor: s.theme_color ?? "#2563EB",
        logoPath: s.logo_path,
        address: s.address,
        whatsapp: s.whatsapp,
        email: s.email,
        instagram: social(s.social_links, "instagram"),
        facebook: social(s.social_links, "facebook"),
        tiktok: social(s.social_links, "tiktok"),
        website: social(s.social_links, "website"),
        timezone: (["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"].includes(s.timezone) ? s.timezone : "Asia/Jakarta") as "Asia/Jakarta",
        taxEnabled: s.tax_enabled,
        taxRateBp: s.tax_rate_bp,
        taxInclusive: s.tax_inclusive,
        taxLabel: s.tax_label,
        receiptPaper: s.receipt_paper === "80" ? "80" : "58",
        barcodeFormat: s.barcode_format,
        barcodePrefix: s.barcode_prefix,
        invoicePrefix: s.invoice_prefix,
        invoiceReset: s.invoice_reset as "daily",
        maxCashierDiscountBp: s.max_cashier_discount_bp,
        allowNegativeStock: s.allow_negative_stock,
        allowCreditSales: s.allow_credit_sales,
      }}
      template={{
        paperWidth: (t?.paper_width ?? s.receipt_paper) === "80" ? "80" : "58",
        showLogo: t?.show_logo ?? true,
        showAddress: t?.show_address ?? true,
        showWhatsapp: t?.show_whatsapp ?? true,
        showCashier: t?.show_cashier ?? true,
        showCustomer: t?.show_customer ?? true,
        showSku: t?.show_sku ?? false,
        headerText: t?.header_text ?? null,
        footerText: t?.footer_text ?? null,
      }}
      methods={(methods ?? []).map((m) => ({ id: m.id, type: m.type, name: m.name, isActive: m.is_active }))}
      branches={(branches ?? []).map((b) => ({ id: b.id, code: b.code, name: b.name, address: b.address, phone: b.phone, active: b.status === "active" }))}
    />
  );
}
