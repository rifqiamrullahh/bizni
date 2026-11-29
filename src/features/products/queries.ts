"use client";
import { useQuery } from "@tanstack/react-query";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface ProductListRow {
  id: string;
  name: string;
  status: "active" | "inactive";
  imagePath: string | null;
  categoryName: string | null;
  variants: { id: string; sku: string; name: string; sellPrice: number; costPrice: number; minStock: number; barcode: string | null; barcodeFormat: string | null; stock: number }[];
}

export function useCategories(tenantId: string) {
  return useQuery({
    queryKey: ["categories", tenantId],
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient().from("categories").select("id, name").eq("tenant_id", tenantId).is("deleted_at", null).order("name");
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useBrands(tenantId: string) {
  return useQuery({
    queryKey: ["brands", tenantId],
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient().from("brands").select("id, name").eq("tenant_id", tenantId).is("deleted_at", null).order("name");
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useUnits(tenantId: string) {
  return useQuery({
    queryKey: ["units", tenantId],
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient().from("units").select("id, name, allow_decimal").eq("tenant_id", tenantId).order("name");
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export function useProducts(params: { tenantId: string; branchId: string | null; search: string; categoryId: string; status: string; page: number; pageSize: number }) {
  return useQuery({
    queryKey: ["products", params],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const supabase = getSupabaseBrowserClient();
      let q = supabase
        .from("products")
        .select(
          "id, name, status, image_path, categories(name), product_variants(id, sku, name, sell_price, cost_price, min_stock, deleted_at, product_barcodes(barcode, format))",
          { count: "exact" },
        )
        .eq("tenant_id", params.tenantId)
        .is("deleted_at", null)
        .order("name")
        .range(params.page * params.pageSize, params.page * params.pageSize + params.pageSize - 1);
      const term = params.search.trim().replace(/[%,()]/g, " ");
      if (term) q = q.ilike("name", `%${term}%`);
      if (params.categoryId) q = q.eq("category_id", params.categoryId);
      if (params.status) q = q.eq("status", params.status as "active" | "inactive");
      const { data, error, count } = await q;
      if (error) throw new Error(error.message);

      const variantIds = (data ?? []).flatMap((p) => p.product_variants.map((v) => v.id));
      const stock = new Map<string, number>();
      if (params.branchId && variantIds.length > 0) {
        const { data: wh } = await supabase.from("warehouses").select("id").eq("tenant_id", params.tenantId).eq("branch_id", params.branchId).eq("is_default", true).maybeSingle();
        if (wh) {
          const { data: balances } = await supabase.from("stock_balances").select("variant_id, quantity").eq("warehouse_id", wh.id).in("variant_id", variantIds);
          for (const b of balances ?? []) stock.set(b.variant_id, b.quantity);
        }
      }
      const rows: ProductListRow[] = (data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        status: p.status,
        imagePath: p.image_path,
        categoryName: p.categories?.name ?? null,
        variants: p.product_variants
          .filter((v) => v.deleted_at === null)
          .map((v) => ({
            id: v.id,
            sku: v.sku,
            name: v.name,
            sellPrice: v.sell_price,
            costPrice: v.cost_price,
            minStock: v.min_stock,
            barcode: v.product_barcodes[0]?.barcode ?? null,
            barcodeFormat: v.product_barcodes[0]?.format ?? null,
            stock: stock.get(v.id) ?? 0,
          })),
      }));
      return { rows, total: count ?? 0 };
    },
  });
}

export function productImageUrl(path: string | null): string | null {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/product-images/${path}`;
}
