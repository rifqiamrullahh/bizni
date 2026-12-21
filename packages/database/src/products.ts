import { randomUUID } from "node:crypto";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";

type ProductStatus = "active" | "inactive";
type BarcodeFormat = "EAN13" | "EAN8" | "UPC" | "CODE128" | "CODE39";

export interface LocalProductVariantInput {
  id?: string | null;
  sku: string;
  name?: string;
  costPrice: number;
  sellPrice: number;
  wholesalePrice?: number | null;
  wholesaleMinQtyMilli?: number | null;
  memberPrice?: number | null;
  minStockMilli?: number;
  barcode?: string | null;
  alternateBarcodes?: string[];
  barcodeFormat?: BarcodeFormat;
  initialStockMilli?: number | null;
  status?: ProductStatus;
}

export interface LocalProductInput {
  id?: string | null;
  name: string;
  description?: string | null;
  categoryId?: string | null;
  brandId?: string | null;
  unitId?: string | null;
  trackStock?: boolean;
  status?: ProductStatus;
  variants: LocalProductVariantInput[];
}

export interface LocalProductListRow {
  id: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  brandId: string | null;
  unitId: string | null;
  trackStock: boolean;
  status: ProductStatus;
  variants: Array<{
    id: string; sku: string; name: string; costPrice: number; sellPrice: number;
    wholesalePrice: number | null; wholesaleMinQtyMilli: number | null;
    memberPrice: number | null; minStockMilli: number; barcode: string | null;
    alternateBarcodes?:string[]; barcodeFormat: BarcodeFormat | null; stockMilli: number; status: ProductStatus;
  }>;
}

export interface LocalProductOptions {
  barcodePrefix?:string;barcodeFormat?:string;
  categories: Array<{ id: string; name: string }>;
  brands: Array<{ id: string; name: string }>;
  units: Array<{ id: string; name: string; allowDecimal: boolean }>;
}

function text(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== "string") throw new Error(`${label} tidak valid.`);
  const result = value.trim();
  if (result.length < min || result.length > max) throw new Error(`${label} harus ${min}–${max} karakter.`);
  return result;
}
function optionalId(value: unknown, label: string): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.length > 64) throw new Error(`${label} tidak valid.`);
  return value;
}
function money(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0 || Number(value) > 1_000_000_000_000) {
    throw new Error(`${label} harus berupa angka rupiah bulat yang tidak negatif.`);
  }
  return Number(value);
}
function quantity(value: unknown, label: string, allowZero = true): number {
  if (!Number.isSafeInteger(value) || Number(value) < (allowZero ? 0 : 1) || Number(value) > 1_000_000_000) {
    throw new Error(`${label} harus berupa kuantitas bilangan bulat dalam satuan 1/1000.`);
  }
  return Number(value);
}
function status(value: unknown): ProductStatus {
  if (value === undefined || value === "active") return "active";
  if (value === "inactive") return "inactive";
  throw new Error("Status produk tidak valid.");
}
function barcodeFormat(value: unknown): BarcodeFormat {
  const format = value ?? "CODE128";
  if (format !== "EAN13" && format !== "EAN8" && format !== "UPC" && format !== "CODE128" && format !== "CODE39") {
    throw new Error("Format barcode tidak valid.");
  }
  return format;
}
function validateProduct(input: LocalProductInput): Required<Omit<LocalProductInput, "variants">> & { variants: Array<Required<LocalProductVariantInput>> } {
  if (!input || typeof input !== "object" || !Array.isArray(input.variants) || input.variants.length < 1 || input.variants.length > 200) {
    throw new Error("Produk harus memiliki 1–200 varian.");
  }
  const variants = input.variants.map((raw) => {
    const sku = text(raw.sku, "SKU", 1, 64);
    if (!/^[A-Za-z0-9._/-]+$/.test(sku)) throw new Error("SKU hanya boleh berisi huruf, angka, titik, garis bawah, garis miring, dan tanda hubung.");
    const wholesalePrice = raw.wholesalePrice == null ? null : money(raw.wholesalePrice, "Harga grosir");
    const wholesaleMinQtyMilli = raw.wholesaleMinQtyMilli == null ? null : quantity(raw.wholesaleMinQtyMilli, "Minimal kuantitas grosir", false);
    if ((wholesalePrice === null) !== (wholesaleMinQtyMilli === null)) throw new Error("Harga grosir dan minimal kuantitas harus diisi bersama.");
    const barcode = raw.barcode == null || raw.barcode === "" ? null : text(raw.barcode, "Barcode", 1, 64);
    if (barcode && !/^[A-Za-z0-9 .$/+%-]+$/.test(barcode)) throw new Error("Karakter barcode tidak valid.");
    const alternateBarcodes = Array.isArray(raw.alternateBarcodes) ? raw.alternateBarcodes.map((item) => text(item, "Barcode alternatif", 1, 64)) : [];
    if (alternateBarcodes.length > 10 || alternateBarcodes.includes(barcode ?? "")) throw new Error("Barcode alternatif tidak valid.");
    if (new Set(alternateBarcodes).size !== alternateBarcodes.length) throw new Error("Barcode alternatif tidak boleh duplikat.");
    const initialStockMilli = raw.initialStockMilli == null ? null : quantity(raw.initialStockMilli, "Stok awal");
    return {
      id: optionalId(raw.id, "ID varian"),
      sku, name: raw.name == null ? "" : text(raw.name, "Nama varian", 0, 120),
      costPrice: money(raw.costPrice, "Harga modal"),
      sellPrice: money(raw.sellPrice, "Harga jual"),
      wholesalePrice, wholesaleMinQtyMilli,
      memberPrice: raw.memberPrice == null ? null : money(raw.memberPrice, "Harga member"),
      minStockMilli: quantity(raw.minStockMilli ?? 0, "Batas stok minimum"),
      barcode, alternateBarcodes, barcodeFormat: barcodeFormat(raw.barcodeFormat),
      initialStockMilli, status: status(raw.status),
    };
  });
  const skus = new Set<string>();
  const barcodes = new Set<string>();
  for (const variant of variants) {
    const key = variant.sku.toLowerCase();
    if (skus.has(key)) throw new Error("SKU tidak boleh duplikat dalam satu produk.");
    skus.add(key);
    if (variant.barcode) {
      if (barcodes.has(variant.barcode)) throw new Error("Barcode tidak boleh duplikat dalam satu produk.");
      barcodes.add(variant.barcode);
    }
  }
  return {
    id: optionalId(input.id, "ID produk"),
    name: text(input.name, "Nama produk", 1, 160),
    description: input.description == null || input.description === "" ? null : text(input.description, "Deskripsi", 1, 4000),
    categoryId: optionalId(input.categoryId, "Kategori"),
    brandId: optionalId(input.brandId, "Merek"),
    unitId: optionalId(input.unitId, "Satuan"),
    trackStock: input.trackStock !== false,
    status: status(input.status),
    variants,
  };
}

export async function listLocalProducts(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; productId?:string; search?: string; status?: ProductStatus | "all" },
): Promise<LocalProductListRow[]> {
  await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "products.view", branchId: input.branchId });
  const term = (input.search ?? "").trim().slice(0, 100);
  const products = await database.query<{
    id: string; name: string; description: string | null; category_id: string | null;
    category_name: string | null; brand_id: string | null; unit_id: string | null;
    track_stock: number; status: ProductStatus;
  }>(
    `SELECT p.id, p.name, p.description, p.category_id, c.name AS category_name,
       p.brand_id, p.unit_id, p.track_stock, p.status
     FROM products p LEFT JOIN categories c
       ON c.tenant_id = p.tenant_id AND c.id = p.category_id AND c.deleted_at IS NULL
     WHERE p.tenant_id = ? AND p.deleted_at IS NULL
       AND (? IS NULL OR p.id=?) AND (? = '' OR p.name LIKE '%' || ? || '%' OR EXISTS (
         SELECT 1 FROM product_variants pv WHERE pv.tenant_id = p.tenant_id
           AND pv.product_id = p.id AND pv.deleted_at IS NULL AND (pv.sku LIKE '%' || ? || '%' OR EXISTS(SELECT 1 FROM product_barcodes bc WHERE bc.tenant_id=p.tenant_id AND bc.variant_id=pv.id AND bc.barcode=?))
       ))
       AND (? = 'all' OR p.status = ?)
     ORDER BY p.name COLLATE NOCASE LIMIT 500;`,
    [input.tenantId,input.productId??null,input.productId??null, term, term, term,term, input.status ?? "all", input.status ?? "all"],
  );
  if (products.length === 0) return [];
  const ids = products.map((p) => p.id);
  const placeholders = ids.map(() => "?").join(",");
  const variants = await database.query<{
    id: string; product_id: string; sku: string; name: string; cost_price: number; sell_price: number;
    wholesale_price: number | null; wholesale_min_qty_milli: number | null; member_price: number | null;
    min_stock_milli: number; barcode: string | null; extra_codes:string; barcode_format: BarcodeFormat | null;
    stock_milli: number | null; status: ProductStatus;
  }>(
    `SELECT pv.id, pv.product_id, pv.sku, pv.name, pv.cost_price, pv.sell_price,
       pv.wholesale_price, pv.wholesale_min_qty_milli, pv.member_price, pv.min_stock_milli,
       (SELECT json_group_array(pb.barcode) FROM product_barcodes pb WHERE pb.tenant_id=pv.tenant_id AND pb.variant_id=pv.id AND pb.is_primary=0) AS extra_codes,
       (SELECT pb.barcode FROM product_barcodes pb WHERE pb.tenant_id = pv.tenant_id
          AND pb.variant_id = pv.id AND pb.is_primary=1 LIMIT 1) AS barcode,
       (SELECT pb.format FROM product_barcodes pb WHERE pb.tenant_id = pv.tenant_id
          AND pb.variant_id = pv.id AND pb.is_primary=1 LIMIT 1) AS barcode_format,
       sb.quantity_milli AS stock_milli, pv.status
     FROM product_variants pv
     LEFT JOIN warehouses w ON w.tenant_id = pv.tenant_id AND w.branch_id = ? AND w.is_default = 1
     LEFT JOIN stock_balances sb ON sb.tenant_id = pv.tenant_id AND sb.warehouse_id = w.id AND sb.variant_id = pv.id
     WHERE pv.tenant_id = ? AND pv.product_id IN (${placeholders}) AND pv.deleted_at IS NULL
     ORDER BY pv.is_default DESC, pv.created_at ASC;`,
    [input.branchId, input.tenantId, ...ids],
  );
  const grouped = new Map<string, LocalProductListRow["variants"]>();
  for (const v of variants) {
    const list = grouped.get(v.product_id) ?? [];
    list.push({
      id: v.id, sku: v.sku, name: v.name, costPrice: Number(v.cost_price), sellPrice: Number(v.sell_price),
      wholesalePrice: v.wholesale_price == null ? null : Number(v.wholesale_price),
      wholesaleMinQtyMilli: v.wholesale_min_qty_milli == null ? null : Number(v.wholesale_min_qty_milli),
      memberPrice: v.member_price == null ? null : Number(v.member_price),
      minStockMilli: Number(v.min_stock_milli), barcode: v.barcode, alternateBarcodes:JSON.parse(v.extra_codes), barcodeFormat: v.barcode_format,
      stockMilli: Number(v.stock_milli ?? 0), status: v.status,
    });
    grouped.set(v.product_id, list);
  }
  return products.map((p) => ({
    id: p.id, name: p.name, description: p.description, categoryId: p.category_id,
    categoryName: p.category_name, brandId: p.brand_id, unitId: p.unit_id,
    trackStock: p.track_stock === 1, status: p.status, variants: grouped.get(p.id) ?? [],
  }));
}

export async function getLocalProductOptions(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string },
): Promise<LocalProductOptions> {
  await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "products.view", branchId: input.branchId });
  const [config]=await database.query<{barcode_prefix:string;barcode_format:string}>("SELECT barcode_prefix,barcode_format FROM store_settings WHERE tenant_id=?",[input.tenantId]);
  const [categories, brands, units] = await Promise.all([
    database.query<{ id: string; name: string }>("SELECT id, name FROM categories WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY name;", [input.tenantId]),
    database.query<{ id: string; name: string }>("SELECT id, name FROM brands WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY name;", [input.tenantId]),
    database.query<{ id: string; name: string; allow_decimal: number }>("SELECT id, name, allow_decimal FROM units WHERE tenant_id = ? ORDER BY name;", [input.tenantId]),
  ]);
  return {
    barcodePrefix:config?.barcode_prefix,barcodeFormat:config?.barcode_format,categories, brands,
    units: units.map((u) => ({ id: u.id, name: u.name, allowDecimal: u.allow_decimal === 1 })),
  };
}

export async function getLocalProduct(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; productId: string },
): Promise<LocalProductListRow | null> {
  await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "products.view", branchId: input.branchId });
  const rows = await listLocalProducts(database, { ...input, search: "" });
  const product = rows.find((p) => p.id === input.productId);
  if (!product) return null;
  const details = await database.query<{
    description: string | null; category_id: string | null; brand_id: string | null; unit_id: string | null;
    track_stock: number; status: ProductStatus;
  }>("SELECT description, category_id, brand_id, unit_id, track_stock, status FROM products WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL;", [input.tenantId, input.productId]);
  const detail = details[0];
  if (!detail) return null;
  return { ...product, description: detail.description, categoryId: detail.category_id, brandId: detail.brand_id, unitId: detail.unit_id, trackStock: detail.track_stock === 1, status: detail.status };
}

export async function saveLocalProduct(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; product: LocalProductInput },
): Promise<{ id: string; created: boolean; variantsSaved: number }> {
  const product = validateProduct(input.product);
  return database.transaction(async () => {
    await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "products.manage", branchId: input.branchId });
    const now = new Date().toISOString();
    const branchRows = await database.query<{ id: string }>(
      "SELECT id FROM warehouses WHERE tenant_id = ? AND branch_id = ? AND is_default = 1 AND status = 'active' LIMIT 1;",
      [input.tenantId, input.branchId],
    );
    if (!branchRows[0]) throw new Error("Gudang utama cabang tidak ditemukan.");
    const warehouseId = branchRows[0].id;
    const existing = product.id
      ? await database.query<{ id: string }>("SELECT id FROM products WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL;", [input.tenantId, product.id])
      : [];
    if (product.id && !existing[0]) throw new Error("Produk tidak ditemukan atau sudah diarsipkan.");
    const productId = product.id ?? randomUUID();
    const created = !existing[0];

    const references: Array<[string | null, string, string, string]> = [
      [product.categoryId, "categories", "Kategori", "deleted_at IS NULL"],
      [product.brandId, "brands", "Merek", "deleted_at IS NULL"],
      [product.unitId, "units", "Satuan", "1 = 1"],
    ];
    for (const [id, table, label, active] of references) {
      if (!id) continue;
      const found = await database.query<{ id: string }>(`SELECT id FROM ${table} WHERE tenant_id = ? AND id = ? AND ${active} LIMIT 1;`, [input.tenantId, id]);
      if (!found[0]) throw new Error(`${label} tidak ditemukan.`);
    }
    const currentVariants = created ? [] : await database.query<{ id: string }>(
      "SELECT id FROM product_variants WHERE tenant_id = ? AND product_id = ? AND deleted_at IS NULL;",
      [input.tenantId, productId],
    );
    const currentIds = new Set(currentVariants.map((v) => v.id));
    for (const variant of product.variants) {
      if (variant.id && !currentIds.has(variant.id)) throw new Error("Varian tidak ditemukan pada produk ini.");
    }

    if (created) {
      await database.query(
        `INSERT INTO products (id, tenant_id, name, description, category_id, brand_id, unit_id,
          has_variants, track_stock, status, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
        [productId, input.tenantId, product.name, product.description, product.categoryId, product.brandId,
          product.unitId, product.variants.length > 1 ? 1 : 0, product.trackStock ? 1 : 0,
          product.status, input.userId, now, now],
      );
    } else {
      await database.query(
        `UPDATE products SET name = ?, description = ?, category_id = ?, brand_id = ?, unit_id = ?,
          has_variants = ?, track_stock = ?, status = ?, updated_at = ?
         WHERE tenant_id = ? AND id = ? RETURNING id;`,
        [product.name, product.description, product.categoryId, product.brandId, product.unitId,
          product.variants.length > 1 ? 1 : 0, product.trackStock ? 1 : 0, product.status, now,
          input.tenantId, productId],
      );
    }
    await database.query("UPDATE product_variants SET is_default = 0 WHERE tenant_id = ? AND product_id = ? AND deleted_at IS NULL;", [input.tenantId, productId]);

    const retained = new Set<string>();
    for (let index = 0; index < product.variants.length; index += 1) {
      const variant = product.variants[index]!;
      const variantId = variant.id ?? randomUUID();
      retained.add(variantId);
      if (variant.id) {
        await database.query(
          `UPDATE product_variants SET sku = ?, name = ?, cost_price = ?, sell_price = ?,
            wholesale_price = ?, wholesale_min_qty_milli = ?, member_price = ?, min_stock_milli = ?,
            is_default = ?, status = ?, updated_at = ?
           WHERE tenant_id = ? AND product_id = ? AND id = ? RETURNING id;`,
          [variant.sku, variant.name, variant.costPrice, variant.sellPrice, variant.wholesalePrice,
            variant.wholesaleMinQtyMilli, variant.memberPrice, variant.minStockMilli, index === 0 ? 1 : 0,
            variant.status, now, input.tenantId, productId, variantId],
        );
      } else {
        await database.query(
          `INSERT INTO product_variants (id, tenant_id, product_id, sku, name, cost_price, sell_price,
            wholesale_price, wholesale_min_qty_milli, member_price, min_stock_milli, is_default,
            status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;`,
          [variantId, input.tenantId, productId, variant.sku, variant.name, variant.costPrice,
            variant.sellPrice, variant.wholesalePrice, variant.wholesaleMinQtyMilli, variant.memberPrice,
            variant.minStockMilli, index === 0 ? 1 : 0, variant.status, now, now],
        );
      }
      await database.query(
        `INSERT INTO branch_products (tenant_id, branch_id, variant_id, sell_price, is_available, updated_at)
         VALUES (?, ?, ?, NULL, 1, ?)
         ON CONFLICT(branch_id, variant_id) DO UPDATE SET is_available = 1, updated_at = excluded.updated_at;`,
        [input.tenantId, input.branchId, variantId, now],
      );
      await database.query("DELETE FROM product_barcodes WHERE tenant_id = ? AND variant_id = ?;", [input.tenantId, variantId]);
      if (variant.barcode) {
        await database.query(
          "INSERT INTO product_barcodes (id, tenant_id, variant_id, barcode, format, is_primary, created_at) VALUES (?, ?, ?, ?, ?, 1, ?) RETURNING id;",
          [randomUUID(), input.tenantId, variantId, variant.barcode, variant.barcodeFormat, now],
        );
      }
      for (const alternateBarcode of variant.alternateBarcodes) {
        await database.query(
          "INSERT INTO product_barcodes (id, tenant_id, variant_id, barcode, format, is_primary, created_at) VALUES (?, ?, ?, ?, ?, 0, ?) RETURNING id;",
          [randomUUID(), input.tenantId, variantId, alternateBarcode, variant.barcodeFormat, now],
        );
      }
      if (product.trackStock && variant.initialStockMilli && variant.initialStockMilli > 0 && (!variant.id || created)) {
        await database.query(
          `INSERT INTO stock_movements (id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
            quantity_milli, unit_cost, reference_type, reference_id, note, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, 'initial', ?, ?, 'product', ?, 'Stok awal produk', ?, ?) RETURNING id;`,
          [randomUUID(), input.tenantId, input.branchId, warehouseId, variantId,
            variant.initialStockMilli, variant.costPrice, productId, input.userId, now],
        );
      }
    }
    for (const old of currentVariants) {
      if (!retained.has(old.id)) {
        await database.query(
          "UPDATE product_variants SET deleted_at = ?, status = 'inactive', is_default = 0, updated_at = ? WHERE tenant_id = ? AND id = ?;",
          [now, now, input.tenantId, old.id],
        );
      }
    }
    return { id: productId, created, variantsSaved: product.variants.length };
  });
}

export async function archiveLocalProduct(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; productId: string },
): Promise<void> {
  await database.transaction(async () => {
    await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "products.manage", branchId: input.branchId });
    const now = new Date().toISOString();
    const result = await database.query<{ id: string }>(
      "UPDATE products SET deleted_at = ?, status = 'inactive', updated_at = ? WHERE tenant_id = ? AND id = ? AND deleted_at IS NULL RETURNING id;",
      [now, now, input.tenantId, input.productId],
    );
    if (!result[0]) throw new Error("Produk tidak ditemukan atau sudah diarsipkan.");
    await database.query(
      "UPDATE product_variants SET deleted_at = ?, status = 'inactive', is_default = 0, updated_at = ? WHERE tenant_id = ? AND product_id = ? AND deleted_at IS NULL;",
      [now, now, input.tenantId, input.productId],
    );
  });
}
