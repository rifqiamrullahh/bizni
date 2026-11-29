import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageContext } from "@/lib/auth/context";
import { PageHeader } from "@/components/ui/states";
import { ProductForm } from "@/features/products/components/product-form";
import { loadBarcodePrefix, loadProductForEdit } from "@/features/products/load-product.server";

export const metadata: Metadata = { title: "Edit produk" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const ctx = await requirePageContext("products.manage");
  const product = await loadProductForEdit(ctx.tenantId, id);
  if (!product) notFound();
  return (
    <div>
      <PageHeader title={`Edit: ${product.name}`} />
      <ProductForm productId={id} initial={product} barcodePrefix={await loadBarcodePrefix(ctx.tenantId)} />
    </div>
  );
}
