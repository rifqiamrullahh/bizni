import Link from "next/link";
import { ShieldX } from "lucide-react";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <ShieldX className="size-10 text-destructive" aria-hidden />
      <h1 className="text-lg font-semibold">Akses ditolak</h1>
      <p className="text-sm text-muted-foreground">Role Anda tidak memiliki izin untuk membuka halaman ini. Hubungi pemilik toko.</p>
      <Link href="/dashboard" className="text-primary hover:underline">
        Kembali
      </Link>
    </div>
  );
}
