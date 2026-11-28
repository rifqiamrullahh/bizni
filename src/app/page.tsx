import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart3, Boxes, ScanBarcode, Store, WifiOff } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/context";
import { Button } from "@/components/ui/button";

const features = [
  { icon: Store, title: "Multi-cabang", text: "Kelola banyak toko, gudang, dan karyawan dalam satu akun." },
  { icon: WifiOff, title: "Tetap jualan saat offline", text: "Transaksi tersimpan di perangkat dan tersinkron otomatis." },
  { icon: ScanBarcode, title: "Barcode & printer thermal", text: "Scan USB/kamera, cetak nota 58/80 mm dan label barcode." },
  { icon: Boxes, title: "Stok akurat", text: "Setiap perubahan stok tercatat dan dapat diaudit." },
  { icon: BarChart3, title: "Laporan real-time", text: "Omzet, laba kotor, produk terlaris per cabang." },
];

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 py-10">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-lg font-semibold text-emerald-700">
          <Store className="size-6" aria-hidden /> KasirPro
        </span>
        <Button asChild variant="outline">
          <Link href="/login">Masuk</Link>
        </Button>
      </header>
      <section className="py-16 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">Aplikasi kasir untuk usaha yang terus tumbuh</h1>
        <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">
          Retail, minimarket, batik, oleh-oleh, fashion, elektronik, hingga kelontong. Online maupun offline.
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
