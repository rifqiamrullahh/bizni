import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { PurchasingView } from "@/features/purchasing/components/purchasing-view";

export const metadata: Metadata = { title: "Pembelian" };

export default async function PurchasesPage() {
  await requirePageContext("purchases.view");
  return <PurchasingView />;
}
