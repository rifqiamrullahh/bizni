import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageContext } from "@/lib/auth/context";
import { loadSaleDetail } from "@/features/sales/load-sale.server";
import { SaleDetailView } from "@/features/sales/components/sale-detail-view";

export const metadata: Metadata = { title: "Detail transaksi" };

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const ctx = await requirePageContext("sales.view");
  const sale = await loadSaleDetail(ctx.tenantId, id);
  if (!sale) notFound();
  return <SaleDetailView sale={sale} />;
}
