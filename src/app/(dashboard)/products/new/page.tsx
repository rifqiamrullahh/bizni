import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { PageHeader } from "@/components/ui/states";
import { ProductForm } from "@/features/products/components/product-form";
import { loadBarcodePrefix } from "@/features/products/load-product.server";

export const metadata: Metadata = { title: "Tambah produk" };

export default async function NewProductPage() {
  const ctx = await requirePageContext("products.manage");
  return (
    <div>
      <PageHeader title="Tambah produk" />
      <ProductForm barcodePrefix={await loadBarcodePrefix(ctx.tenantId)} />
    </div>
  );
}
