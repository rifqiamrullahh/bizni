export type ProductImportSource = "sid-retail" | "generic";
export interface ProductImportRecord {
  sourceRow: number;
  sku: string;
  barcode: string | null;
  alternateBarcode: string | null;
  name: string;
  costPrice: number;
  sellPrice: number;
  stockMilli: number | null;
  unit: string | null;
  category: string | null;
  variantName: string;
  warnings: string[];
  errors: string[];
}
export type ProductImportField = keyof typeof aliases;
export type ProductImportMapping = Partial<Record<ProductImportField, string | null>>;
export interface ProductImportPreview {
  source: ProductImportSource;
  headers: string[];
  mapping: ProductImportMapping;
  records: ProductImportRecord[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateBarcodes: string[];
  duplicateSkus: string[];
}
type Cell = string | number | boolean | Date | null | undefined;
type RawRow = Record<string, Cell>;

const aliases: Record<string, string[]> = {
  sku: ["KODE_BARANG", "SKU", "KODE", "KODE PRODUK", "PRODUCT CODE"],
  barcode: ["KODE_BARCODE", "BARCODE", "EAN", "UPC", "KODE BARCODE"],
  alternateBarcode: ["KODE_BARCODE_2", "BARCODE_2", "BARCODE 2", "BARCODE TAMBAHAN"],
  name: ["NAMA", "NAMA BARANG", "NAMA PRODUK", "PRODUCT NAME", "ITEM NAME"],
  costPrice: ["HPP", "HARGA MODAL", "COST", "COST PRICE"],
  sellPrice: ["HARGA_TOKO_1", "HARGA JUAL", "HARGA", "SELL PRICE", "PRICE"],
  stock: ["TOKO", "STOK", "STOCK", "QTY", "JUMLAH STOK"],
  unit: ["SATUAN_1", "SATUAN", "UNIT"],
  category: ["KATEGORI", "CATEGORY"],
  variantName: ["UKURAN", "VARIAN", "VARIANT", "WARNA"],
};
function key(value: unknown): string {
  return String(value ?? "").trim().toLocaleUpperCase("id-ID").replace(/[\s-]+/g, "_");
}
function value(row: RawRow, header: string | undefined): Cell {
  if (!header) return null;
  return row[header] ?? null;
}
function asText(input: Cell): string {
  if (input == null) return "";
  if (input instanceof Date) return input.toISOString();
  return String(input).trim();
}
function asMoney(input: Cell): number | null {
  if (typeof input === "number") return Number.isSafeInteger(input) && input >= 0 ? input : null;
  const raw = asText(input).replace(/^(Rp|IDR)\s*/i, "").replace(/\s/g, "");
  if (!raw) return null;
  const normalized = raw.includes(",") && raw.includes(".")
    ? (raw.lastIndexOf(",") > raw.lastIndexOf(".") ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, ""))
    : raw.replace(/\./g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}
function asQuantityMilli(input: Cell): number | null {
  if (input == null || asText(input) === "") return null;
  const parsed = typeof input === "number" ? input : Number(asText(input).replace(",", "."));
  if (!Number.isFinite(parsed) || Math.abs(parsed) > 1_000_000) return null;
  return Math.round(parsed * 1000);
}
export function previewProductImport(headers: string[], rows: RawRow[], manualMapping: ProductImportMapping = {}): ProductImportPreview {
  const headerByKey = new Map(headers.map(header => [key(header), header]));
  const find = (field: ProductImportField): string | undefined => {
    if (Object.prototype.hasOwnProperty.call(manualMapping, field)) {
      const requested = manualMapping[field];
      return requested && headers.includes(requested) ? requested : undefined;
    }
    return (aliases[field] ?? []).map(alias => headerByKey.get(key(alias))).find((header): header is string => Boolean(header));
  };
  const mapped = Object.fromEntries(Object.keys(aliases).map(field => [field, find(field as keyof typeof aliases)])) as Record<keyof typeof aliases, string | undefined>;
  const sidRetail = Boolean(mapped.sku && mapped.barcode && mapped.name && headerByKey.has("HARGA_TOKO_1"));
  const records: ProductImportRecord[] = rows.map((row, index) => {
    const warnings: string[] = [];
    const errors: string[] = [];
    const name = asText(value(row, mapped.name));
    const sku = asText(value(row, mapped.sku));
    const barcode = asText(value(row, mapped.barcode)) || null;
    const alternateBarcode = asText(value(row, mapped.alternateBarcode)) || null;
    const costPrice = asMoney(value(row, mapped.costPrice)) ?? 0;
    const sellPrice = asMoney(value(row, mapped.sellPrice));
    const stockMilli = asQuantityMilli(value(row, mapped.stock));
    if (!name) errors.push("Nama barang kosong.");
    if (!sellPrice && sellPrice !== 0) errors.push("Harga jual kosong atau tidak valid.");
    if (!sku) warnings.push("SKU kosong; Bizni akan membuat SKU saat impor.");
    if (costPrice === 0) warnings.push("Harga modal Rp0 atau tidak tersedia.");
    if (stockMilli === null && mapped.stock) warnings.push("Stok kosong atau tidak valid; stok awal tidak diimpor.");
    if (stockMilli !== null && stockMilli < 0) warnings.push("Stok sumber negatif; stok awal dilewati dan perlu penyesuaian manual.");
    return {
      sourceRow: index + 2, sku, barcode, alternateBarcode, name, costPrice,
      sellPrice: sellPrice ?? 0, stockMilli, unit: asText(value(row, mapped.unit)) || null,
      category: asText(value(row, mapped.category)) || null,
      variantName: mapped.variantName ? asText(value(row, mapped.variantName)) : Object.prototype.hasOwnProperty.call(manualMapping, "variantName") ? "" : [...new Set((aliases.variantName ?? []).map(alias => headerByKey.get(key(alias))).filter((header): header is string => Boolean(header)).map(header => asText(value(row, header))).filter(Boolean))].join(" / "),
      warnings, errors,
    };
  }).filter(record => record.name || record.sku || record.barcode);
  const countDuplicates = (selector: (record: ProductImportRecord) => string[]) => {
    const counts = new Map<string, number>();
    for (const record of records) {
      for (const item of selector(record)) if (item) counts.set(item, (counts.get(item) ?? 0) + 1);
    }
    return [...counts].filter(([, count]) => count > 1).map(([item]) => item);
  };
  const duplicateBarcodes = countDuplicates(record => [record.barcode, record.alternateBarcode].filter((item): item is string => Boolean(item)));
  const duplicateSkuKeys = countDuplicates(record => record.sku ? [record.sku.toLocaleLowerCase("id-ID")] : []);
  const duplicateSkus = duplicateSkuKeys.map(duplicate => records.find(record => record.sku.toLocaleLowerCase("id-ID") === duplicate)?.sku ?? duplicate);
  const duplicateSkuKeySet = new Set(duplicateSkuKeys);
  for (const record of records) {
    if ([record.barcode, record.alternateBarcode].some(barcode => barcode && duplicateBarcodes.includes(barcode))) record.errors.push("Barcode utama/alternatif duplikat di dalam file.");
    if (record.sku && duplicateSkuKeySet.has(record.sku.toLocaleLowerCase("id-ID"))) record.errors.push("SKU duplikat di dalam file.");
  }
  return {
    source: sidRetail ? "sid-retail" : "generic",
    headers: [...headers],
    mapping: Object.fromEntries(Object.entries(mapped).filter((entry): entry is [string, string] => typeof entry[1] === "string")) as ProductImportMapping,
    records,
    totalRows: rows.length,
    validRows: records.filter(record => record.errors.length === 0).length,
    invalidRows: records.filter(record => record.errors.length > 0).length,
    duplicateBarcodes,
    duplicateSkus,
  };
}
