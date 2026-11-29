import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { SalesList } from "@/features/sales/components/sales-list";

export const metadata: Metadata = { title: "Penjualan" };

export default async function SalesPage() {
  await requirePageContext("sales.view");
  return <SalesList />;
}
