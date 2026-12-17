import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { BarChart3, Boxes, Rocket, ScanBarcode, Store, WifiOff } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/context";
import { STAFF_SESSION_COOKIE, verifyStaffSession } from "@/lib/auth/staff-session";
import { APP_NAME, APP_TAGLINE } from "@/lib/branding";
import { Button } from "@/components/ui/button";

const features = [
  { icon: WifiOff, title: "Tetap jualan saat offline", text: "Transaksi tersimpan di perangkat dan tersinkron otomatis." },
  { icon: ScanBarcode, title: "Barcode & printer thermal", text: "Scan USB/kamera, cetak nota 58/80 mm dan label barcode." },
  { icon: Boxes, title: "Stok akurat", text: "Setiap perubahan stok tercatat dan dapat diaudit." },
  { icon: BarChart3, title: "Laporan mudah dibaca", text: "Penjualan, produk terlaris, dan laba dalam satu tempat." },
  { icon: Rocket, title: "Mulai tanpa ribet", text: "Tambah produk dan langsung berjualan, tanpa pelatihan panjang." },
];

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    const cookieStore = await cookies();
    const hasStaffSession = verifyStaffSession(cookieStore.get(STAFF_SESSION_COOKIE)?.value, user.id);
    redirect(hasStaffSession ? "/dashboard" : "/staff-login");
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 py-10">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-lg font-semibold text-emerald-700">
          <Store className="size-6" aria-hidden /> {APP_NAME}
        </span>
        <Button asChild variant="outline">
          <Link href="/login">Masuk</Link>
        </Button>
      </header>
      <section className="py-16 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{APP_TAGLINE}</h1>
        <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">
          Kasir dan manajemen usaha untuk UMKM Indonesia — batik, oleh-oleh, fashion, kelontong, minimarket, hingga toko
          elektronik.
        </p>
        <Button asChild size="lg" className="mt-8">
          <Link href="/register">Coba gratis 14 hari</Link>
        </Button>
      </section>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="rounded-xl border bg-card p-5">
            <f.icon className="size-6 text-primary" aria-hidden />
            <p className="mt-3 font-semibold">{f.title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
