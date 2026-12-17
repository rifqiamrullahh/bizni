"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { paymentMethodSchema, receiptTemplateSchema, storeSettingsSchema, type ReceiptTemplateInput, type StoreSettingsInput } from "./schemas";

export interface ActionResult {
  ok: boolean;
  error?: string;
}

function fail(error: unknown): ActionResult {
  if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Data tidak valid" };
  if (error instanceof Error) return { ok: false, error: error.message };
  return { ok: false, error: "Gagal menyimpan" };
}

export async function saveStoreSettingsAction(input: StoreSettingsInput): Promise<ActionResult> {
  try {
    const ctx = await requireApiContext("settings.manage");
    const v = storeSettingsSchema.parse(input);
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("store_settings")
      .update({
        store_name: v.storeName,
        theme_color: v.themeColor,
        logo_path: v.logoPath,
        address: v.address,
        whatsapp: v.whatsapp,
        email: v.email,
        social_links: { instagram: v.instagram, facebook: v.facebook, tiktok: v.tiktok, website: v.website },
        timezone: v.timezone,
        tax_enabled: v.taxEnabled,
        tax_rate_bp: v.taxRateBp,
        tax_inclusive: v.taxInclusive,
        tax_label: v.taxLabel,
        receipt_paper: v.receiptPaper,
        barcode_format: v.barcodeFormat,
        barcode_prefix: v.barcodePrefix,
        invoice_prefix: v.invoicePrefix,
        invoice_reset: v.invoiceReset,
        max_cashier_discount_bp: v.maxCashierDiscountBp,
        allow_negative_stock: v.allowNegativeStock,
        allow_credit_sales: v.allowCreditSales,
      })
      .eq("tenant_id", ctx.tenantId);
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveReceiptTemplateAction(input: ReceiptTemplateInput): Promise<ActionResult> {
  try {
    const ctx = await requireApiContext("settings.manage");
    const v = receiptTemplateSchema.parse(input);
    const supabase = await createSupabaseServerClient();
    const row = {
      paper_width: v.paperWidth,
      show_logo: v.showLogo,
      show_address: v.showAddress,
      show_whatsapp: v.showWhatsapp,
      show_cashier: v.showCashier,
      show_customer: v.showCustomer,
      show_sku: v.showSku,
      header_text: v.headerText,
      footer_text: v.footerText,
    };
    const { data: existing } = await supabase.from("receipt_templates").select("id").eq("tenant_id", ctx.tenantId).eq("is_default", true).maybeSingle();
    const { error } = existing
      ? await supabase.from("receipt_templates").update(row).eq("id", existing.id)
      : await supabase.from("receipt_templates").insert({ ...row, tenant_id: ctx.tenantId, name: "Default", is_default: true });
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function addPaymentMethodAction(input: z.input<typeof paymentMethodSchema>): Promise<ActionResult> {
  try {
    const ctx = await requireApiContext("settings.manage");
    const v = paymentMethodSchema.parse(input);
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from("payment_methods").insert({ tenant_id: ctx.tenantId, type: v.type, name: v.name, account_info: v.accountInfo, sort_order: 50 });
    if (error) throw new Error(error.code === "23505" ? "Nama metode sudah ada" : error.message);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function togglePaymentMethodAction(id: string, active: boolean): Promise<ActionResult> {
  try {
    const ctx = await requireApiContext("settings.manage");
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from("payment_methods").update({ is_active: active }).eq("tenant_id", ctx.tenantId).eq("id", z.uuid().parse(id));
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
