import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { StockOpnameView } from "@/features/inventory/components/stock-opname-view";

export const metadata: Metadata = { title: "Stok Opname" };

export default async function StockOpnamePage() {
  await requirePageContext("inventory.manage");
  return <StockOpnameView />;
}
