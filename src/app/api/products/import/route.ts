import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, HttpError } from "@/lib/utils/http";
import { EXCEL_COLUMNS, parseImportRows, type ExcelRow, type ImportRowError } from "@/features/products/excel";
import { saveProduct } from "@/features/products/product-service.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST_BYTES = MAX_BYTES + 64 * 1024;
const MAX_ROWS = 2000;

async function readBoundedFormData(request: Request): Promise<FormData> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!declaredLength.trim() || !Number.isSafeInteger(length) || length < 0) {
      throw new HttpError(400, "invalid_content_length", "Ukuran request tidak valid");
    }
    if (length > MAX_REQUEST_BYTES) throw new HttpError(413, "payload_too_large", "Request impor terlalu besar");
  }

  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "invalid_form", "Form unggahan tidak ditemukan");
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new HttpError(413, "payload_too_large", "Request impor terlalu besar");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return await new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body,
    }).formData();
  } catch {
    throw new HttpError(400, "invalid_form", "Format form unggahan tidak valid");
  }
}

function cellValue(value: ExcelJS.CellValue): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" || typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "1" : "0";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && "result" in value) return cellValue(value.result as ExcelJS.CellValue);
  if (typeof value === "object" && "text" in value) return String(value.text);
  if (typeof value === "object" && "richText" in value) return value.richText.map((r) => r.text).join("");
  return String(value);
}

export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("products.manage");
  await rateLimit(`import:${ctx.user.id}`, 5, 60_000);
  const form = await readBoundedFormData(request);
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "no_file", "File Excel wajib diunggah");
  if (file.size > MAX_BYTES) throw new HttpError(413, "file_too_large", "Ukuran file maksimal 5 MB");

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new HttpError(400, "invalid_file", "File bukan format .xlsx yang valid");
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new HttpError(400, "empty", "Sheet tidak ditemukan");

  const headerRow = sheet.getRow(1);
  const keyByCol = new Map<number, (typeof EXCEL_COLUMNS)[number]["key"]>();
  headerRow.eachCell((cell, col) => {
    const header = String(cellValue(cell.value) ?? "").trim().toLowerCase();
    const column = EXCEL_COLUMNS.find((c) => c.header.toLowerCase() === header);
    if (column) keyByCol.set(col, column.key);
  });
  if (![...keyByCol.values()].includes("product") || ![...keyByCol.values()].includes("sellPrice")) {
    throw new HttpError(400, "invalid_template", "Kolom 'Nama Produk' dan 'Harga Jual' wajib ada. Gunakan template ekspor.");
  }

  const rows: ExcelRow[] = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const record: ExcelRow = {};
    keyByCol.forEach((key, col) => {
      record[key] = cellValue(row.getCell(col).value);
    });
    rows.push(record);
  }
  if (rows.length > MAX_ROWS) throw new HttpError(400, "too_many_rows", `Maksimal ${MAX_ROWS} baris per impor`);

  const { products, errors } = parseImportRows(rows);
  const supabase = await createSupabaseServerClient();

  // Resolve (or create) categories, brands and units by name
  const [cats, brands, units] = await Promise.all([
    supabase.from("categories").select("id, name").eq("tenant_id", ctx.tenantId).is("deleted_at", null),
    supabase.from("brands").select("id, name").eq("tenant_id", ctx.tenantId).is("deleted_at", null),
    supabase.from("units").select("id, name").eq("tenant_id", ctx.tenantId),
  ]);
  const catMap = new Map((cats.data ?? []).map((c) => [c.name.toLowerCase(), c.id]));
  const brandMap = new Map((brands.data ?? []).map((b) => [b.name.toLowerCase(), b.id]));
  const unitMap = new Map((units.data ?? []).map((u) => [u.name.toLowerCase(), u.id]));

  async function ensure(table: "categories" | "brands", map: Map<string, string>, name: string | null): Promise<string | null> {
    if (!name) return null;
    const existing = map.get(name.toLowerCase());
    if (existing) return existing;
    const { data, error } = await supabase.from(table).insert({ tenant_id: ctx.tenantId, name }).select("id").single();
    if (error || !data) return null;
    map.set(name.toLowerCase(), data.id);
    return data.id;
  }

  // Existing SKUs -> product id & variant id (so import updates instead of duplicating)
  const allSkus = products.flatMap((p) => p.data.variants.map((v) => v.sku));
  const existing = new Map<string, { productId: string; variantId: string }>();
  for (let i = 0; i < allSkus.length; i += 200) {
    const { data } = await supabase
      .from("product_variants")
      .select("id, sku, product_id")
      .eq("tenant_id", ctx.tenantId)
      .is("deleted_at", null)
      .in("sku", allSkus.slice(i, i + 200));
    for (const v of data ?? []) existing.set(v.sku.toLowerCase(), { productId: v.product_id, variantId: v.id });
  }

  let created = 0;
  let updated = 0;
  const failures: ImportRowError[] = [...errors];
  for (const p of products) {
    try {
      const match = p.data.variants.map((v) => existing.get(v.sku.toLowerCase())).find(Boolean);
      let variants = p.data.variants.map((v) => ({ ...v, id: existing.get(v.sku.toLowerCase())?.variantId ?? null }));
      if (match) {
        // Keep variants of the existing product that are not in the sheet
        const { data: current } = await supabase
          .from("product_variants")
          .select("id, sku, name, cost_price, sell_price, wholesale_price, wholesale_min_qty, member_price, min_stock, status, product_barcodes(barcode, format)")
          .eq("product_id", match.productId)
          .is("deleted_at", null);
        const inSheet = new Set(variants.map((v) => v.sku.toLowerCase()));
        for (const c of current ?? []) {
          if (inSheet.has(c.sku.toLowerCase())) continue;
          variants = [
            ...variants,
            {
              id: c.id,
              sku: c.sku,
              name: c.name,
              costPrice: c.cost_price,
              sellPrice: c.sell_price,
              wholesalePrice: c.wholesale_price,
              wholesaleMinQty: c.wholesale_min_qty,
              memberPrice: c.member_price,
              minStock: c.min_stock,
              barcode: c.product_barcodes[0]?.barcode ?? null,
              barcodeFormat: c.product_barcodes[0]?.format ?? "CODE128",
              status: c.status,
              initialStock: null,
            },
          ];
        }
      }
      await saveProduct(
        ctx,
        {
          ...p.data,
          variants,
          categoryId: await ensure("categories", catMap, p.categoryName),
          brandId: await ensure("brands", brandMap, p.brandName),
          unitId: p.unitName ? (unitMap.get(p.unitName.toLowerCase()) ?? null) : null,
        },
        match?.productId,
      );
      if (match) updated++;
      else created++;
    } catch (error) {
      failures.push({ row: p.rowNumbers[0]!, message: error instanceof Error ? error.message : "Gagal menyimpan" });
    }
  }
  failures.sort((a, b) => a.row - b.row);
  return NextResponse.json({ data: { created, updated, errors: failures.slice(0, 200), totalErrors: failures.length } });
});
