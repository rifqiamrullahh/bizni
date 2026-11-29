import { z } from "zod";
import type { TypedSupabaseClient } from "@/lib/supabase/client";
import { getMeta, setMeta, type KasirProDB } from "@/features/sync/db";

export const posConfigSchema = z.object({
  storeName: z.string(),
  logoPath: z.string().nullable(),
  address: z.string().nullable(),
  whatsapp: z.string().nullable(),
  branchName: z.string(),
  timezone: z.string(),
  taxEnabled: z.boolean(),
  taxRateBp: z.number().int(),
  taxInclusive: z.boolean(),
  taxLabel: z.string(),
  maxCashierDiscountBp: z.number().int(),
  allowCreditSales: z.boolean(),
  allowNegativeStock: z.boolean(),
  receipt: z.object({
    paperWidth: z.enum(["58", "80"]),
    showLogo: z.boolean(),
    showAddress: z.boolean(),
    showWhatsapp: z.boolean(),
    showCashier: z.boolean(),
    showCustomer: z.boolean(),
    showSku: z.boolean(),
    headerText: z.string().nullable(),
    footerText: z.string().nullable(),
  }),
});
export type PosConfig = z.infer<typeof posConfigSchema>;

const key = (tenantId: string, branchId: string) => `posConfig:${tenantId}:${branchId}`;

export async function fetchPosConfig(supabase: TypedSupabaseClient, tenantId: string, branchId: string): Promise<PosConfig> {
  const [settings, template, branch] = await Promise.all([
    supabase.from("store_settings").select("*").eq("tenant_id", tenantId).single(),
    supabase.from("receipt_templates").select("*").eq("tenant_id", tenantId).eq("is_default", true).maybeSingle(),
    supabase.from("branches").select("name").eq("id", branchId).single(),
  ]);
  if (settings.error) throw new Error(settings.error.message);
  const s = settings.data;
  const t = template.data;
  return {
    storeName: s.store_name,
    logoPath: s.logo_path,
    address: s.address,
    whatsapp: s.whatsapp,
    branchName: branch.data?.name ?? "",
    timezone: s.timezone,
    taxEnabled: s.tax_enabled,
    taxRateBp: s.tax_rate_bp,
    taxInclusive: s.tax_inclusive,
    taxLabel: s.tax_label,
    maxCashierDiscountBp: s.max_cashier_discount_bp,
    allowCreditSales: s.allow_credit_sales,
    allowNegativeStock: s.allow_negative_stock,
    receipt: {
      paperWidth: (t?.paper_width ?? s.receipt_paper) === "80" ? "80" : "58",
      showLogo: t?.show_logo ?? true,
      showAddress: t?.show_address ?? true,
      showWhatsapp: t?.show_whatsapp ?? true,
      showCashier: t?.show_cashier ?? true,
      showCustomer: t?.show_customer ?? true,
      showSku: t?.show_sku ?? false,
      headerText: t?.header_text ?? null,
      footerText: t?.footer_text ?? "Terima kasih telah berbelanja",
    },
  };
}

export async function cachePosConfig(db: KasirProDB, tenantId: string, branchId: string, config: PosConfig): Promise<void> {
  await setMeta(db, key(tenantId, branchId), JSON.stringify(config));
}

export async function loadCachedPosConfig(db: KasirProDB, tenantId: string, branchId: string): Promise<PosConfig | null> {
  const raw = await getMeta(db, key(tenantId, branchId));
  if (typeof raw !== "string") return null;
  try {
    const parsed = posConfigSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
