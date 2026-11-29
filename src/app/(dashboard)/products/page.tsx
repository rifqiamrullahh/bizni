import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { ProductList } from "@/features/products/components/product-list";

export const metadata: Metadata = { title: "Produk" };

export default async function ProductsPage() {
  await requirePageContext("products.view");
  return <ProductList />;
}
