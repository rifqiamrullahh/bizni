"use client";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ImagePlus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { QuantityInput } from "@/components/ui/money-input";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/ui/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { bpToPercent, percentToBp } from "@/lib/utils/money";
import { BARCODE_FORMATS } from "@/features/barcode/barcode";
import { ReceiptPreview } from "@/features/printing/receipt-preview";
import { BranchSettings, type BranchSettingsRow } from "./branch-settings";
import type { ReceiptData } from "@/features/printing/receipt";
import { useTenant } from "@/features/tenants/tenant-context";
import { addPaymentMethodAction, saveReceiptTemplateAction, saveStoreSettingsAction, togglePaymentMethodAction } from "../actions";
import { receiptTemplateSchema, storeSettingsSchema, type ReceiptTemplateInput, type StoreSettingsInput } from "../schemas";

const PrinterSettings = dynamic(() => import("./printer-settings").then((m) => m.PrinterSettings), { ssr: false });

export interface PaymentMethodRow {
  id: string;
  type: string;
  name: string;
  isActive: boolean;
}

function ToggleRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

const SAMPLE: Omit<ReceiptData, "storeName" | "address" | "whatsapp"> = {
  invoiceNumber: "INV-PST-20261128-0001",
  date: new Date(),
  cashierName: "Rina",
  customerName: "Bu Sari",
  items: [
    { name: "Batik Tulis Parang", sku: "BTK-001", quantity: 1, unitPrice: 250_000, discountAmount: 0, lineTotal: 250_000 },
    { name: "Kopi Robusta 250g", sku: "KP-250", quantity: 2, unitPrice: 35_000, discountAmount: 5_000, lineTotal: 65_000 },
  ],
  subtotal: 320_000,
  itemDiscountTotal: 5_000,
  transactionDiscount: 0,
  taxAmount: 0,
  taxInclusive: false,
  shippingFee: 0,
  grandTotal: 315_000,
  payments: [{ label: "Tunai", amount: 315_000, tendered: 320_000 }],
  changeAmount: 5_000,
  dueAmount: 0,
};

export function SettingsView({ settings, template, methods, branches }: { settings: StoreSettingsInput; template: ReceiptTemplateInput; methods: PaymentMethodRow[]; branches: BranchSettingsRow[] }) {
  const tenant = useTenant();
  const router = useRouter();
  const [pending, start] = useTransition();

  const store = useForm<StoreSettingsInput>({ resolver: zodResolver(storeSettingsSchema), defaultValues: settings });
  const receipt = useForm<ReceiptTemplateInput>({ resolver: zodResolver(receiptTemplateSchema), defaultValues: template });
  const live = useWatch({ control: receipt.control });
  const storeLive = useWatch({ control: store.control });
  const e = store.formState.errors;

  const [newMethod, setNewMethod] = useState({ type: "transfer" as "cash" | "transfer" | "qris" | "ewallet" | "card", name: "" });

  async function uploadLogo(file: File) {
    if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(file.type) || file.size > 1024 * 1024) {
      toast.error("Logo: PNG/JPG/WEBP/SVG maksimal 1 MB");
      return;
    }
    const path = `${tenant.tenantId}/logo-${Date.now()}.${file.type.split("/")[1]?.replace("svg+xml", "svg")}`;
    const { error } = await getSupabaseBrowserClient().storage.from("store-assets").upload(path, file, { contentType: file.type });
    if (error) return toast.error("Gagal mengunggah logo");
    store.setValue("logoPath", path, { shouldDirty: true });
  }

  const logoUrl = storeLive.logoPath ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/store-assets/${storeLive.logoPath}` : null;
  const parsedTemplate = receiptTemplateSchema.safeParse(live);

  return (
    <div>
      <PageHeader title="Pengaturan" description="Identitas toko, pajak, nota, dan pembayaran" />
      <Tabs defaultValue="store">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="store">Toko</TabsTrigger>
          <TabsTrigger value="sales">Penjualan & pajak</TabsTrigger>
          <TabsTrigger value="receipt">Nota</TabsTrigger>
          <TabsTrigger value="payments">Pembayaran</TabsTrigger>
          <TabsTrigger value="printer">Printer</TabsTrigger>
          <TabsTrigger value="appearance">Tampilan</TabsTrigger>
          {tenant.can("branches.manage") ? <TabsTrigger value="branches">Cabang</TabsTrigger> : null}
        </TabsList>

        <form
          onSubmit={store.handleSubmit((v) =>
            start(async () => {
              const r = await saveStoreSettingsAction(v);
              if (r.ok) {
                toast.success("Pengaturan disimpan");
                router.refresh();
              } else toast.error(r.error);
            }),
          )}
          noValidate
        >
          <TabsContent value="store">
            <Card>
              <CardContent className="grid gap-4 p-5 sm:grid-cols-2">
                <div className="flex items-center gap-4 sm:col-span-2">
                  <label className="flex size-20 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed bg-secondary/40">
                    {logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={logoUrl} alt="Logo toko" className="size-full object-contain" />
                    ) : (
                      <ImagePlus className="size-6 text-muted-foreground" />
                    )}
                    <input type="file" className="hidden" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(ev) => ev.target.files?.[0] && void uploadLogo(ev.target.files[0])} />
                  </label>
                  <p className="text-sm text-muted-foreground">Logo tampil di nota & halaman kasir.</p>
                </div>
                <Field label="Nama toko" htmlFor="storeName" error={e.storeName?.message} required>
                  <Input id="storeName" {...store.register("storeName")} />
                </Field>
                <Field label="WhatsApp" htmlFor="wa" error={e.whatsapp?.message}>
                  <Input id="wa" inputMode="tel" {...store.register("whatsapp")} />
                </Field>
                <Field label="Email" htmlFor="email" error={e.email?.message}>
                  <Input id="email" type="email" {...store.register("email")} />
                </Field>
                <Field label="Zona waktu" htmlFor="tz">
                  <NativeSelect id="tz" {...store.register("timezone")}>
                    <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                    <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                    <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
                  </NativeSelect>
                </Field>
                <Field label="Alamat" htmlFor="address" className="sm:col-span-2">
                  <Textarea id="address" rows={2} {...store.register("address")} />
                </Field>
                <Field label="Instagram" htmlFor="ig"><Input id="ig" placeholder="@tokoanda" {...store.register("instagram")} /></Field>
                <Field label="Facebook" htmlFor="fb"><Input id="fb" {...store.register("facebook")} /></Field>
                <Field label="TikTok" htmlFor="tt"><Input id="tt" {...store.register("tiktok")} /></Field>
                <Field label="Website" htmlFor="web"><Input id="web" {...store.register("website")} /></Field>
              </CardContent>
            </Card>
            <div className="mt-4 flex justify-end">
              <Button type="submit" loading={pending}>
                Simpan pengaturan
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="sales" className="space-y-3">
            <Card>
              <CardHeader>
                <CardTitle>Pajak</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <ToggleRow label="Aktifkan pajak" hint="Mis. PPN 11%">
                  <Controller control={store.control} name="taxEnabled" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
                </ToggleRow>
                <ToggleRow label="Harga sudah termasuk pajak" hint="Pajak dihitung dari harga jual">
                  <Controller control={store.control} name="taxInclusive" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
                </ToggleRow>
                <Field label="Tarif pajak (%)" error={e.taxRateBp?.message}>
                  <Controller control={store.control} name="taxRateBp" render={({ field }) => <QuantityInput value={bpToPercent(field.value)} onValueChange={(n) => field.onChange(percentToBp(n ?? 0))} aria-label="Tarif pajak" />} />
                </Field>
                <Field label="Label pajak" htmlFor="taxLabel" error={e.taxLabel?.message}>
                  <Input id="taxLabel" {...store.register("taxLabel")} />
                </Field>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Transaksi</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <Field label="Prefix nomor nota" htmlFor="ip" error={e.invoicePrefix?.message} hint="Contoh: INV → INV-PST-20261128-0001">
                  <Input id="ip" {...store.register("invoicePrefix")} />
                </Field>
                <Field label="Reset nomor urut" htmlFor="ir">
                  <NativeSelect id="ir" {...store.register("invoiceReset")}>
                    <option value="daily">Setiap hari</option>
                    <option value="monthly">Setiap bulan</option>
                    <option value="yearly">Setiap tahun</option>
                    <option value="never">Tidak pernah</option>
                  </NativeSelect>
                </Field>
                <Field label="Batas diskon kasir (%)" error={e.maxCashierDiscountBp?.message} hint="Di atas batas ini butuh izin 'sales.discount'">
                  <Controller control={store.control} name="maxCashierDiscountBp" render={({ field }) => <QuantityInput value={bpToPercent(field.value)} onValueChange={(n) => field.onChange(percentToBp(n ?? 0))} aria-label="Batas diskon" />} />
                </Field>
                <Field label="Format barcode default" htmlFor="bf">
                  <NativeSelect id="bf" {...store.register("barcodeFormat")}>
                    {BARCODE_FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Prefix barcode otomatis" htmlFor="bp" error={e.barcodePrefix?.message} hint="EAN-13 internal toko, default 20">
                  <Input id="bp" inputMode="numeric" {...store.register("barcodePrefix")} />
                </Field>
                <Field label="Ukuran kertas nota default" htmlFor="rp">
                  <NativeSelect id="rp" {...store.register("receiptPaper")}>
                    <option value="58">58 mm</option>
                    <option value="80">80 mm</option>
                  </NativeSelect>
                </Field>
                <ToggleRow label="Izinkan stok minus" hint="Jika mati, transaksi online ditolak saat stok tidak cukup">
                  <Controller control={store.control} name="allowNegativeStock" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
                </ToggleRow>
                <ToggleRow label="Izinkan penjualan tempo" hint="Piutang pelanggan">
                  <Controller control={store.control} name="allowCreditSales" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
                </ToggleRow>
              </CardContent>
            </Card>
            <div className="mt-4 flex justify-end">
              <Button type="submit" loading={pending}>
                Simpan pengaturan
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="appearance">
            <Card>
              <CardHeader>
                <CardTitle>Warna tema aplikasi</CardTitle>
                <CardDescription>Pilih warna utama untuk tombol, navigasi, dan elemen aktif. Warna status transaksi tetap mengikuti standar sistem.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { name: "Biru", color: "#2563EB" },
                    { name: "Merah", color: "#DC2626" },
                    { name: "Hijau", color: "#16A34A" },
                    { name: "Kuning", color: "#D97706" },
                  ].map((preset) => (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => store.setValue("themeColor", preset.color, { shouldDirty: true, shouldValidate: true })}
                      className={`flex items-center gap-2 rounded-xl border p-3 text-sm transition-colors ${storeLive.themeColor?.toUpperCase() === preset.color ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:bg-secondary/60"}`}
                    >
                      <span className="size-6 rounded-full border" style={{ backgroundColor: preset.color }} />
                      {preset.name}
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-[auto_1fr] sm:items-end">
                  <Field label="Pilih warna sendiri" htmlFor="themeColorPicker">
                    <Input id="themeColorPicker" type="color" className="h-11 w-20 cursor-pointer p-1" value={storeLive.themeColor ?? "#2563EB"} onChange={(e) => store.setValue("themeColor", e.target.value.toUpperCase(), { shouldDirty: true, shouldValidate: true })} />
                  </Field>
                  <Field label="Kode HEX" htmlFor="themeColor">
                    <Input id="themeColor" placeholder="#2563EB" maxLength={7} {...store.register("themeColor")} />
                  </Field>
                </div>
                <div className="flex flex-wrap items-center gap-3 rounded-xl border p-3">
                  <span className="size-9 rounded-lg" style={{ backgroundColor: storeLive.themeColor ?? "#2563EB" }} />
                  <span className="text-sm text-muted-foreground">Pratinjau warna tema</span>
                  <Button type="button" style={{ backgroundColor: storeLive.themeColor ?? "#2563EB" }}>Tombol contoh</Button>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" loading={pending}>Simpan tema</Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </form>

        {tenant.can("branches.manage") ? <TabsContent value="branches"><BranchSettings branches={branches} /></TabsContent> : null}

        <TabsContent value="receipt">
          <div className="grid gap-4 lg:grid-cols-[1fr_auto]">
            <Card>
              <CardContent className="grid gap-3 p-5">
                <Field label="Lebar kertas" htmlFor="pw">
                  <NativeSelect id="pw" {...receipt.register("paperWidth")}>
                    <option value="58">58 mm (32 karakter)</option>
                    <option value="80">80 mm (48 karakter)</option>
                  </NativeSelect>
                </Field>
                {(
                  [
                    ["showLogo", "Tampilkan logo"],
                    ["showAddress", "Tampilkan alamat"],
                    ["showWhatsapp", "Tampilkan WhatsApp"],
                    ["showCashier", "Tampilkan nama kasir"],
                    ["showCustomer", "Tampilkan pelanggan"],
                    ["showSku", "Tampilkan SKU item"],
                  ] as const
                ).map(([name, label]) => (
                  <ToggleRow key={name} label={label}>
                    <Controller control={receipt.control} name={name} render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
                  </ToggleRow>
                ))}
                <Field label="Teks header" htmlFor="ht"><Textarea id="ht" rows={2} {...receipt.register("headerText")} /></Field>
                <Field label="Teks footer" htmlFor="ft"><Textarea id="ft" rows={2} {...receipt.register("footerText")} /></Field>
                <Button
                  loading={pending}
                  onClick={receipt.handleSubmit((v) =>
                    start(async () => {
                      const r = await saveReceiptTemplateAction(v);
                      if (r.ok) toast.success("Template nota disimpan");
                      else toast.error(r.error);
                    }),
                  )}
                >
                  Simpan template nota
                </Button>
              </CardContent>
            </Card>
            <div className="rounded-xl border bg-slate-100 p-4">
              <p className="mb-2 text-center text-xs text-muted-foreground">Pratinjau</p>
              {parsedTemplate.success ? (
                <ReceiptPreview
                  data={{ ...SAMPLE, storeName: storeLive.storeName || "Nama Toko", address: storeLive.address ?? null, whatsapp: storeLive.whatsapp ?? null }}
                  template={parsedTemplate.data}
                  logoUrl={logoUrl}
                  className="shadow-sm"
                />
              ) : null}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="payments">
          <Card>
            <CardHeader>
              <CardTitle>Metode pembayaran</CardTitle>
              <CardDescription>Nonaktifkan metode yang tidak digunakan. Tempo/piutang diatur di tab Penjualan.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {methods.filter((m) => m.type !== "credit").map((m) => (
                <ToggleRow key={m.id} label={m.name} hint={m.type}>
                  <Switch
                    checked={m.isActive}
                    onCheckedChange={(checked) =>
                      start(async () => {
                        const r = await togglePaymentMethodAction(m.id, checked);
                        if (!r.ok) toast.error(r.error);
                        router.refresh();
                      })
                    }
                  />
                </ToggleRow>
              ))}
              <div className="flex flex-col gap-2 pt-3 sm:flex-row">
                <NativeSelect className="sm:w-40" value={newMethod.type} onChange={(ev) => setNewMethod((n) => ({ ...n, type: ev.target.value as typeof n.type }))}>
                  <option value="transfer">Transfer</option>
                  <option value="qris">QRIS</option>
                  <option value="ewallet">E-Wallet</option>
                  <option value="card">Kartu</option>
                  <option value="cash">Tunai</option>
                </NativeSelect>
                <Input placeholder="Nama, mis. BCA 123xxx / GoPay" value={newMethod.name} maxLength={60} onChange={(ev) => setNewMethod((n) => ({ ...n, name: ev.target.value }))} />
                <Button
                  variant="outline"
                  disabled={!newMethod.name.trim()}
                  onClick={() =>
                    start(async () => {
                      const r = await addPaymentMethodAction({ ...newMethod, accountInfo: null });
                      if (r.ok) {
                        setNewMethod((n) => ({ ...n, name: "" }));
                        router.refresh();
                      } else toast.error(r.error);
                    })
                  }
                >
                  <Plus /> Tambah
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="printer">
          <PrinterSettings />
        </TabsContent>
      </Tabs>
    </div>
  );
}
