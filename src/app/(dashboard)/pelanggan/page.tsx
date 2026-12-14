import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/states";
import { requirePageContext } from "@/lib/auth/context";
import { canAny } from "@/lib/permissions/permissions";

export const metadata: Metadata = { title: "Pelanggan" };

export default async function PelangganPage() {
  const ctx = await requirePageContext();
  if (!canAny(ctx.permissions, ["customers.create", "customers.manage"])) redirect("/forbidden");
  return (
    <div>
      <PageHeader title="Pelanggan" description="Data pelanggan, riwayat belanja, dan harga member." />
      <EmptyState
        icon={Users}
        title="Halaman pelanggan sedang disiapkan"
        description="Daftar dan riwayat pelanggan akan tampil di sini. Untuk sekarang, pelanggan bisa ditambahkan langsung dari layar Kasir."
        action={
          <Button asChild variant="outline">
            <Link href="/pos">Buka Kasir</Link>
          </Button>
        }
      />
    </div>
  );
}
