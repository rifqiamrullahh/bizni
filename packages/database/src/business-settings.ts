import { assertLocalAuthorization } from "./authorization";
import type { SqliteMigrationAdapter } from "./migrations";

export interface LocalBusinessSettings {
  allowNegativeStock?:boolean;receiptHeader?:string;receiptFooter?:string;barcodePrefix?:string;barcodeFormat?:string;
  businessName: string;
  storeName: string;
  address: string | null;
  whatsapp: string | null;
  email: string | null;
  taxEnabled: boolean;
  taxRateBp: number;
  taxInclusive: boolean;
  taxLabel: string;
  invoicePrefix: string;
  invoiceReset: "daily" | "monthly" | "yearly" | "never";
  allowCreditSales: boolean;
  maxCashierDiscountBp: number;
}
export type LocalBusinessSettingsInput = Omit<LocalBusinessSettings, "businessName"> & { businessName: string };

export async function getLocalBusinessSettings(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string },
): Promise<LocalBusinessSettings> {
  await assertLocalAuthorization(database, { ...input, permission: "settings.manage" });
  const rows = await database.query<{
    allow_negative_stock:number;receipt_header:string;receipt_footer:string;barcode_prefix:string;barcode_format:string;business_name: string; store_name: string; address: string | null; whatsapp: string | null; email: string | null;
    tax_enabled: number; tax_rate_bp: number; tax_inclusive: number; tax_label: string; invoice_prefix: string;
    invoice_reset: "daily" | "monthly" | "yearly" | "never"; allow_credit_sales: number; max_cashier_discount_bp: number;
  }>(`SELECT t.name AS business_name, s.allow_negative_stock,s.receipt_header,s.receipt_footer,s.barcode_prefix,s.barcode_format,s.store_name, s.address, s.whatsapp, s.email,
      s.tax_enabled, s.tax_rate_bp, s.tax_inclusive, s.tax_label, s.invoice_prefix, s.invoice_reset,
      s.allow_credit_sales, s.max_cashier_discount_bp
    FROM tenants t JOIN store_settings s ON s.tenant_id=t.id WHERE t.id=? LIMIT 1;`, [input.tenantId]);
  const row = rows[0];
  if (!row) throw new Error("Pengaturan usaha tidak ditemukan.");
  return {
    allowNegativeStock:row.allow_negative_stock===1,receiptHeader:row.receipt_header,receiptFooter:row.receipt_footer,barcodePrefix:row.barcode_prefix,barcodeFormat:row.barcode_format,
    businessName: row.business_name, storeName: row.store_name, address: row.address, whatsapp: row.whatsapp,
    email: row.email, taxEnabled: row.tax_enabled === 1, taxRateBp: Number(row.tax_rate_bp),
    taxInclusive: row.tax_inclusive === 1, taxLabel: row.tax_label, invoicePrefix: row.invoice_prefix,
    invoiceReset: row.invoice_reset, allowCreditSales: row.allow_credit_sales === 1,
    maxCashierDiscountBp: Number(row.max_cashier_discount_bp),
  };
}

export async function saveLocalBusinessSettings(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; settings: LocalBusinessSettingsInput; now?: string },
): Promise<LocalBusinessSettings> {
  const s = input.settings;
  const businessName = s.businessName.trim(), storeName = s.storeName.trim(), taxLabel = s.taxLabel.trim();
  const invoicePrefix = s.invoicePrefix.trim().toUpperCase();
  const address = s.address?.trim() || null, whatsapp = s.whatsapp?.trim() || null, email = s.email?.trim() || null;
  if (businessName.length < 2 || businessName.length > 120) throw new Error("Nama usaha harus 2–120 karakter.");
  if (storeName.length < 1 || storeName.length > 120) throw new Error("Nama toko harus 1–120 karakter.");
  if (address && address.length > 500) throw new Error("Alamat maksimal 500 karakter.");
  if (whatsapp && (whatsapp.length < 6 || whatsapp.length > 20)) throw new Error("Nomor WhatsApp harus 6–20 karakter.");
  if (email && (email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))) throw new Error("Format email tidak valid.");
  if (!Number.isInteger(s.taxRateBp) || s.taxRateBp < 0 || s.taxRateBp > 10000) throw new Error("Tarif pajak harus 0–100 persen.");
  if (!Number.isInteger(s.maxCashierDiscountBp) || s.maxCashierDiscountBp < 0 || s.maxCashierDiscountBp > 10000) throw new Error("Batas diskon harus 0–100 persen.");
  if (!taxLabel || taxLabel.length > 24) throw new Error("Label pajak harus 1–24 karakter.");
  if (!/^[A-Z0-9-]{1,10}$/.test(invoicePrefix)) throw new Error("Awalan nomor nota hanya boleh huruf kapital, angka, dan tanda hubung (maks. 10).");
  if (!["daily", "monthly", "yearly", "never"].includes(s.invoiceReset)) throw new Error("Periode reset nomor nota tidak valid.");
  return database.transaction(async () => {
    const auth = await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "settings.manage" });
    if (!auth.isOwner) throw new Error("Hanya pemilik usaha yang dapat mengubah pengaturan usaha.");
    const now = input.now ?? new Date().toISOString();
    await database.query("UPDATE tenants SET name=?,updated_at=? WHERE id=? RETURNING id;", [businessName, now, input.tenantId]);
    await database.query(`UPDATE store_settings SET store_name=?,address=?,whatsapp=?,email=?,tax_enabled=?,tax_rate_bp=?,
      tax_inclusive=?,tax_label=?,invoice_prefix=?,invoice_reset=?,allow_credit_sales=?,max_cashier_discount_bp=?,updated_at=?
      WHERE tenant_id=? RETURNING tenant_id;`, [storeName,address,whatsapp,email,s.taxEnabled?1:0,s.taxRateBp,s.taxInclusive?1:0,
      taxLabel,invoicePrefix,s.invoiceReset,s.allowCreditSales?1:0,s.maxCashierDiscountBp,now,input.tenantId]);
    if(s.barcodePrefix!==undefined&&!/^\d{0,6}$/.test(s.barcodePrefix))throw Error("Prefix barcode maksimal 6 angka.");
    await database.query("UPDATE store_settings SET allow_negative_stock=COALESCE(?,allow_negative_stock),receipt_header=COALESCE(?,receipt_header),receipt_footer=COALESCE(?,receipt_footer),barcode_prefix=COALESCE(?,barcode_prefix),barcode_format=COALESCE(?,barcode_format) WHERE tenant_id=?",
     [s.allowNegativeStock===undefined?null:Number(s.allowNegativeStock),s.receiptHeader??null,s.receiptFooter??null,s.barcodePrefix??null,s.barcodeFormat??null,input.tenantId]);
    return getLocalBusinessSettings(database, { userId: input.userId, tenantId: input.tenantId });
  });
}
