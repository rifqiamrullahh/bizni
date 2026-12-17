"use client";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, Printer, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { EmptyState, PageHeader } from "@/components/ui/states";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatRupiah } from "@/lib/utils/money";
import { useTenant } from "@/features/tenants/tenant-context";
import { BarcodeSvg } from "./barcode-svg";
import type { BarcodeFormat } from "./barcode";

const LABEL = { w: 33, h: 15, cols: 5, gap: 2 } as const;

interface LabelItem {
  variantId: string;
  name: string;
  price: number;
  barcode: string;
  format: BarcodeFormat;
}

export function LabelPrinter() {
  const tenant = useTenant();
  const params = useSearchParams();
  const productFilter = params.get("product");
  const [search, setSearch] = useState("");
  const [margins, setMargins] = useState({ top: 10, right: 18.5, bottom: 10, left: 18.5 });
  const [showPrice, setShowPrice] = useState(true);
  const [qty, setQty] = useState<Record<string, number>>({});

  const items = useQuery({
    queryKey: ["label-items", tenant.tenantId, productFilter],
    queryFn: async (): Promise<LabelItem[]> => {
      let q = getSupabaseBrowserClient()
        .from("v_pos_catalog")
        .select("variant_id, product_id, product_name, variant_name, sell_price, barcodes")
        .eq("tenant_id", tenant.tenantId)
        .order("product_name")
        .limit(500);
      if (productFilter) q = q.eq("product_id", productFilter);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const variantIds = (data ?? []).map((d) => d.variant_id!).filter(Boolean);
      const { data: codes } = await getSupabaseBrowserClient().from("product_barcodes").select("variant_id, barcode, format").in("variant_id", variantIds);
      const fmt = new Map((codes ?? []).map((c) => [c.variant_id, c]));
      return (data ?? [])
        .filter((d) => fmt.has(d.variant_id!))
        .map((d) => ({
          variantId: d.variant_id!,
          name: [d.product_name, d.variant_name].filter(Boolean).join(" - "),
          price: d.sell_price ?? 0,
          barcode: fmt.get(d.variant_id!)!.barcode,
          format: fmt.get(d.variant_id!)!.format,
        }));
    },
  });

  const filtered = useMemo(() => {
    const term = search.toLowerCase();
    return (items.data ?? []).filter((i) => !term || i.name.toLowerCase().includes(term) || i.barcode.includes(term));
  }, [items.data, search]);

  const labels = useMemo(() => (items.data ?? []).flatMap((i) => Array.from({ length: qty[i.variantId] ?? 0 }, () => i)), [items.data, qty]);
  const s = LABEL;
  const updateMargin = (key: keyof typeof margins, value: string) => {
    const parsed = Number(value);
    setMargins((current) => ({ ...current, [key]: Number.isFinite(parsed) ? Math.max(0, Math.min(50, parsed)) : 0 }));
  };

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title="Cetak label barcode"
          description="Pilih produk dan jumlah label, lalu cetak ke printer label atau kertas A4."
          actions={
            <Button onClick={() => window.print()} disabled={labels.length === 0}>
              <Printer /> Cetak {labels.length} label
            </Button>
          }
        />
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input className="pl-9" placeholder="Cari produk atau barcode" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </CardHeader>
            <CardContent className="max-h-[60dvh] space-y-1 overflow-y-auto">
              {filtered.length === 0 && !items.isPending ? <EmptyState title="Tidak ada produk dengan barcode" description="Isi barcode produk terlebih dahulu di halaman edit produk." /> : null}
              {filtered.map((i) => (
                <div key={i.variantId} className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-secondary/50">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{i.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{i.barcode}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="icon-sm" aria-label="Kurangi" onClick={() => setQty((q) => ({ ...q, [i.variantId]: Math.max(0, (q[i.variantId] ?? 0) - 1) }))}>
                      <Minus />
                    </Button>
                    <Input
                      aria-label="Jumlah label"
                      className="h-8 w-14 text-center"
                      inputMode="numeric"
                      value={qty[i.variantId] ?? 0}
                      onChange={(e) => setQty((q) => ({ ...q, [i.variantId]: Math.min(500, Number(e.target.value.replace(/\D/g, "")) || 0) }))}
                    />
                    <Button variant="outline" size="icon-sm" aria-label="Tambah" onClick={() => setQty((q) => ({ ...q, [i.variantId]: Math.min(500, (q[i.variantId] ?? 0) + 1) }))}>
                      <Plus />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Pengaturan label</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-md border p-3">
                <p className="text-sm font-medium">Format kertas</p>
                <p className="text-xs text-muted-foreground">Label 108 · 33 × 15 mm · 5 kolom · kertas A4</p>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Penyesuaian margin (mm)</p>
                <div className="grid grid-cols-2 gap-3">
                  {([
                    ["top", "Atas"],
                    ["right", "Kanan"],
                    ["bottom", "Bawah"],
                    ["left", "Kiri"],
                  ] as const).map(([key, label]) => (
                    <Field key={key} label={label} htmlFor={`margin-${key}`}>
                      <Input id={`margin-${key}`} type="number" min="0" max="50" step="0.5" inputMode="decimal" value={margins[key]} onChange={(e) => updateMargin(key, e.target.value)} />
                    </Field>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Atur sesuai posisi area stiker pada merek kertas yang digunakan.</p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} className="size-4 accent-emerald-600" />
                Tampilkan harga
              </label>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => setQty(Object.fromEntries(filtered.map((i) => [i.variantId, 1])))}
              >
                1 label untuk semua yang tampil
              </Button>
            </CardContent>
          </Card>
        </div>
        <h2 className="mb-2 mt-6 text-sm font-semibold text-muted-foreground">Pratinjau</h2>
      </div>

      <div
        className="print-area grid bg-white"
        style={{
          width: "210mm",
          boxSizing: "border-box",
          padding: `${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm`,
          gridTemplateColumns: `repeat(5, ${s.w}mm)`,
          columnGap: `${s.gap}mm`,
          rowGap: `${s.gap}mm`,
        }}
      >
        {labels.map((l, idx) => (
          <div key={`${l.variantId}-${idx}`} className="flex flex-col items-center justify-center overflow-hidden border border-dashed border-slate-300 text-center print:border-0" style={{ width: `${s.w}mm`, height: `${s.h}mm` }}>
            <p className="w-full truncate px-1 text-[8px] font-medium leading-tight">{l.name}</p>
            <BarcodeSvg value={l.barcode} format={l.format} height={s.h > 20 ? 34 : 18} width={s.w > 40 ? 1.4 : 1} fontSize={9} className="max-w-full" />
            {showPrice ? <p className="text-[9px] font-bold leading-tight">{formatRupiah(l.price)}</p> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
