import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { StockTransferView } from "@/features/inventory/components/stock-transfer-view";

export const metadata: Metadata = { title: "Transfer Stok" };

export default async function StockTransferPage() {
  await requirePageContext("inventory.view");
  return <StockTransferView />;
}
