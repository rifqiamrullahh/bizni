import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { InventoryView } from "@/features/inventory/components/inventory-view";

export const metadata: Metadata = { title: "Stok" };

export default async function InventoryPage() {
  await requirePageContext("inventory.view");
  return <InventoryView />;
}
