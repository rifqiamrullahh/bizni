/**
 * Excel <-> product mapping (pure, unit-tested). The route handlers use
 * exceljs only for reading/writing the workbook.
 */
import { productSchema, type ProductData } from "./schemas";

export const EXCEL_COLUMNS = [
  { key: "product", header: "Nama Produk", width: 32 },
  { key: "variant", header: "Varian", width: 16 },
  { key: "sku", header: "SKU", width: 16 },
  { key: "barcode", header: "Barcode", width: 16 },
  { key: "barcodeFormat", header: "Format Barcode", width: 14 },
  { key: "category", header: "Kategori", width: 16 },
  { key: "brand", header: "Merek", width: 14 },
  { key: "unit", header: "Satuan", width: 10 },
  { key: "costPrice", header: "Harga Modal", width: 14 },
  { key: "sellPrice", header: "Harga Jual", width: 14 },
  { key: "wholesalePrice", header: "Harga Grosir", width: 14 },
  { key: "wholesaleMinQty", header: "Min Qty Grosir", width: 14 },
  { key: "memberPrice", header: "Harga Member", width: 14 },
  { key: "minStock", header: "Stok Minimum", width: 12 },
  { key: "status", header: "Status", width: 10 },
] as const;

export type ExcelKey = (typeof EXCEL_COLUMNS)[number]["key"];
export type ExcelRow = Partial<Record<ExcelKey, string | number | null>>;

export interface ParsedImportProduct {
  rowNumbers: number[];
  categoryName: string | null;
  brandName: string | null;
  unitName: string | null;
  data: ProductData;
}

export interface ImportRowError {
  row: number;
  message: string;
}

function str(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/** Rupiah has no decimals: "50.000", "Rp 50,000" and 50000 all mean 50000. */
function money(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value) : NaN;
  const s = str(value);
  if (s === "") return null;
  if (!/^(rp\.?\s*)?-?[0-9][0-9.,\s]*$/i.test(s)) return NaN;
  return Number(s.replace(/[^0-9-]/g, ""));
}

function num(value: unknown): number | null {
  const s = str(value).replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Groups rows by product name; each row is a variant. Row numbers are 1-based incl. header. */
export function parseImportRows(rows: ExcelRow[], firstDataRow = 2): { products: ParsedImportProduct[]; errors: ImportRowError[] } {
  const groups = new Map<string, { rows: { row: ExcelRow; n: number }[] }>();
  const errors: ImportRowError[] = [];
  rows.forEach((row, i) => {
    const n = i + firstDataRow;
    const name = str(row.product);
    if (!name && !str(row.sku)) return; // blank line
    if (!name) {
      errors.push({ row: n, message: "Nama Produk wajib diisi" });
      return;
    }
    const key = name.toLowerCase();
    const group = groups.get(key) ?? { rows: [] };
    group.rows.push({ row, n });
    groups.set(key, group);
  });

  const products: ParsedImportProduct[] = [];
  for (const group of groups.values()) {
    const first = group.rows[0]!.row;
    const candidate = {
      name: str(first.product),
      status: str(first.status).toLowerCase() === "nonaktif" ? "inactive" : "active",
      variants: group.rows.map(({ row }) => ({
        sku: str(row.sku),
        name: str(row.variant),
        costPrice: money(row.costPrice) ?? 0,
        sellPrice: money(row.sellPrice),
        wholesalePrice: money(row.wholesalePrice),
        wholesaleMinQty: num(row.wholesaleMinQty),
        memberPrice: money(row.memberPrice),
        minStock: num(row.minStock) ?? 0,
        barcode: str(row.barcode) || null,
        barcodeFormat: (str(row.barcodeFormat).toUpperCase().replace("-", "") || "CODE128") as "CODE128",
      })),
    };
    const parsed = productSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const variantIndex = issue.path[0] === "variants" && typeof issue.path[1] === "number" ? issue.path[1] : 0;
      const field = issue.path.at(-1);
      errors.push({
        row: group.rows[variantIndex]?.n ?? group.rows[0]!.n,
        message: `${typeof field === "string" ? field + ": " : ""}${issue.message}`,
      });
      continue;
    }
    products.push({
      rowNumbers: group.rows.map((r) => r.n),
      categoryName: str(first.category) || null,
      brandName: str(first.brand) || null,
      unitName: str(first.unit) || null,
      data: parsed.data,
    });
  }
  return { products, errors };
}
