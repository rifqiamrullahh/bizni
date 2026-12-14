import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/states";
import { requirePageContext } from "@/lib/auth/context";

export const metadata: Metadata = { title: "Laporan" };

export default async function LaporanPage() {
  await requirePageContext("reports.view");
  return (
    <div>
      <PageHeader title="Laporan" description="Ringkasan usaha, penjualan, produk terlaris, dan laba." />
      <EmptyState
        icon={BarChart3}
        title="Laporan sedang disiapkan"
        description="Ringkasan penjualan dan laba akan tampil di sini. Sementara ini, riwayat transaksi masih bisa dibuka lewat tautan di bawah."
        action={
          <Button asChild variant="outline">
            <Link href="/sales">Buka riwayat transaksi</Link>
          </Button>
        }
      />
    </div>
  );
}
