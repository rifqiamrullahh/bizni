import ExcelJS from "exceljs";
import { requireApiContext } from "@/lib/auth/context";
import { APP_NAME } from "@/lib/branding";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { apiHandler } from "@/lib/utils/http";
import { EXCEL_COLUMNS, type ExcelRow } from "@/features/products/excel";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = apiHandler(async () => {
  const ctx = await requireApiContext("products.view");
  const supabase = await createSupabaseServerClient();
  const rows: ExcelRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("product_variants")
      .select(
        "sku, name, cost_price, sell_price, wholesale_price, wholesale_min_qty, member_price, min_stock, status, product_barcodes(barcode, format, is_primary), products!inner(name, status, deleted_at, categories(name), brands(name), units(name))",
      )
      .eq("tenant_id", ctx.tenantId)
      .is("deleted_at", null)
      .is("products.deleted_at", null)
      .order("sku")
      .range(from, from + 999);
    if (error) throw error;
    for (const v of data ?? []) {
      const barcode = v.product_barcodes.find((b) => b.is_primary) ?? v.product_barcodes[0];
      rows.push({
        product: v.products.name,
        variant: v.name,
        sku: v.sku,
        barcode: barcode?.barcode ?? "",
        barcodeFormat: barcode?.format ?? "",
        category: v.products.categories?.name ?? "",
        brand: v.products.brands?.name ?? "",
        unit: v.products.units?.name ?? "",
        costPrice: v.cost_price,
        sellPrice: v.sell_price,
        wholesalePrice: v.wholesale_price,
        wholesaleMinQty: v.wholesale_min_qty,
        memberPrice: v.member_price,
        minStock: v.min_stock,
        status: v.products.status === "active" && v.status === "active" ? "aktif" : "nonaktif",
      });
    }
    if (!data || data.length < 1000) break;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = APP_NAME;
  const sheet = workbook.addWorksheet("Produk");
  sheet.columns = EXCEL_COLUMNS.map((c) => ({ key: c.key, header: c.header, width: c.width }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  rows.sort((a, b) => String(a.product).localeCompare(String(b.product), "id"));
  sheet.addRows(rows);
  for (const key of ["costPrice", "sellPrice", "wholesalePrice", "memberPrice"] as const) sheet.getColumn(key).numFmt = "#,##0";

  const buffer = await workbook.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="produk-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
