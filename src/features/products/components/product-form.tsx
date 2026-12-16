"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ZodError } from "zod";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { MoneyInput, QuantityInput } from "@/components/ui/money-input";
import { Switch } from "@/components/ui/switch";
import { apiFetch } from "@/lib/api/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { BARCODE_FORMATS, randomInternalEan13 } from "@/features/barcode/barcode";
import { BarcodeSvg } from "@/features/barcode/barcode-svg";
import { useTenant } from "@/features/tenants/tenant-context";
import { productImageUrl, useBrands, useCategories, useUnits } from "../queries";
import { productSchema, type ProductInput } from "../schemas";

const emptyVariant = (sku = ""): ProductInput["variants"][number] => ({
  id: null,
  sku,
  name: "",
  costPrice: 0,
  sellPrice: 0,
  wholesalePrice: null,
  wholesaleMinQty: null,
  memberPrice: null,
  minStock: 0,
  barcode: null,
  barcodeFormat: "CODE128",
  initialStock: null,
  status: "active",
});

export function ProductForm({ productId, initial, barcodePrefix }: { productId?: string; initial?: ProductInput; barcodePrefix: string }) {
  const tenant = useTenant();
  const router = useRouter();
  const queryClient = useQueryClient();
  const categories = useCategories(tenant.tenantId);
  const brands = useBrands(tenant.tenantId);
  const units = useUnits(tenant.tenantId);
  const [uploading, setUploading] = useState(false);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [initialSku] = useState(() => `SKU-${Date.now().toString(36).toUpperCase()}`);

  const form = useForm<ProductInput>({
    resolver: zodResolver(productSchema),
    defaultValues: initial ?? {
      name: "",
      description: null,
      categoryId: null,
      brandId: null,
      unitId: null,
      imagePath: null,
      trackStock: true,
      status: "active",
      variants: [emptyVariant(initialSku)],
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "variants" });
  const { errors, isSubmitting } = form.formState;
  const imagePath = useWatch({ control: form.control, name: "imagePath" });
  const variants = useWatch({ control: form.control, name: "variants" });
  const multi = fields.length > 1;

  async function onSubmit(values: ProductInput) {
    try {
      const parsed = productSchema.parse(values);
      if (productId) {
        await apiFetch(`/api/products/${productId}`, { method: "PUT", json: parsed, tenantId: tenant.tenantId });
      } else {
        await apiFetch("/api/products", { method: "POST", json: parsed, tenantId: tenant.tenantId });
      }
      toast.success("Produk tersimpan");
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      router.push("/products");
      router.refresh();
    } catch (error) {
      if (error instanceof ZodError) {
        const issue = error.issues[0];
        const field = issue?.path.length ? issue.path.join(".") : "Form";
        toast.error(field + ": " + (issue?.message ?? "Data tidak valid"));
        return;
      }
      toast.error(error instanceof Error ? error.message : "Gagal menyimpan produk");
    }
  }

  async function uploadImage(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      toast.error("Gunakan gambar JPG/PNG/WEBP maksimal 2 MB");
      return;
    }
    setUploading(true);
    const ext = file.type.split("/")[1];
    const path = `${tenant.tenantId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await getSupabaseBrowserClient().storage.from("product-images").upload(path, file, { contentType: file.type, upsert: false });
    setUploading(false);
    if (error) {
      toast.error("Gagal mengunggah foto");
      return;
    }
    form.setValue("imagePath", path, { shouldDirty: true });
  }

  async function createCategory() {
    const name = newCategory?.trim();
    if (!name) return;
    const { data, error } = await getSupabaseBrowserClient().from("categories").insert({ tenant_id: tenant.tenantId, name }).select("id").single();
    if (error || !data) {
      toast.error(error?.code === "23505" ? "Kategori sudah ada" : "Gagal menambah kategori");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["categories"] });
    form.setValue("categoryId", data.id, { shouldDirty: true });
    setNewCategory(null);
  }

  const img = productImageUrl(imagePath ?? null);

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4 lg:grid-cols-3" noValidate>
      <div className="space-y-4 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Informasi produk</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama produk" htmlFor="name" error={errors.name?.message} required className="sm:col-span-2">
              <Input id="name" {...form.register("name")} aria-invalid={!!errors.name} />
            </Field>
            <Field label="Kategori" htmlFor="categoryId">
              <div className="flex gap-2">
                <NativeSelect id="categoryId" {...form.register("categoryId", { setValueAs: (v: string) => v || null })}>
                  <option value="">— Tanpa kategori —</option>
                  {(categories.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
                <Button type="button" variant="outline" size="icon" onClick={() => setNewCategory("")} aria-label="Tambah kategori">
                  <Plus />
                </Button>
              </div>
            </Field>
            <Field label="Merek" htmlFor="brandId">
              <NativeSelect id="brandId" {...form.register("brandId", { setValueAs: (v: string) => v || null })}>
                <option value="">— Tanpa merek —</option>
                {(brands.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Satuan" htmlFor="unitId">
              <NativeSelect id="unitId" {...form.register("unitId", { setValueAs: (v: string) => v || null })}>
                <option value="">pcs (default)</option>
                {(units.data ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.allow_decimal ? " (desimal)" : ""}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Status" htmlFor="status">
              <NativeSelect id="status" {...form.register("status")}>
                <option value="active">Aktif (dijual)</option>
                <option value="inactive">Nonaktif</option>
              </NativeSelect>
            </Field>
            <Field label="Deskripsi" htmlFor="description" className="sm:col-span-2">
              <Textarea id="description" rows={3} {...form.register("description", { setValueAs: (v: string) => v || null })} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>{multi ? "Varian" : "Harga & barcode"}</CardTitle>
              <CardDescription>Tambah varian untuk ukuran, warna, atau tipe yang berbeda.</CardDescription>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => append(emptyVariant())}>
              <Plus /> Varian
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {errors.variants?.root?.message ? <p className="text-sm text-destructive">{errors.variants.root.message}</p> : null}
            {fields.map((field, i) => {
              const e = errors.variants?.[i];
              const v = variants?.[i];
              return (
                <div key={field.id} className="rounded-lg border p-3 sm:p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold">{multi ? `Varian ${i + 1}` : "Detail"}</p>
                    {multi ? (
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(i)} aria-label="Hapus varian">
                        <Trash2 className="text-destructive" />
                      </Button>
                    ) : null}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {multi ? (
                      <Field label="Nama varian" htmlFor={`v${i}-name`} error={e?.name?.message} hint="mis. L / Merah">
                        <Input id={`v${i}-name`} {...form.register(`variants.${i}.name`)} />
                      </Field>
                    ) : null}
                    <Field label="SKU" htmlFor={`v${i}-sku`} error={e?.sku?.message} required>
                      <Input id={`v${i}-sku`} className="font-mono" {...form.register(`variants.${i}.sku`)} />
                    </Field>
                    <Field label="Harga modal" error={e?.costPrice?.message} required>
                      <Controller control={form.control} name={`variants.${i}.costPrice`} render={({ field: f }) => <MoneyInput value={f.value} onValueChange={(n) => f.onChange(n ?? 0)} aria-label="Harga modal" />} />
                    </Field>
                    <Field label="Harga jual" error={e?.sellPrice?.message} required>
                      <Controller control={form.control} name={`variants.${i}.sellPrice`} render={({ field: f }) => <MoneyInput value={f.value} onValueChange={(n) => f.onChange(n ?? 0)} aria-label="Harga jual" />} />
                    </Field>
                    <Field label="Harga member" error={e?.memberPrice?.message}>
                      <Controller control={form.control} name={`variants.${i}.memberPrice`} render={({ field: f }) => <MoneyInput value={f.value} onValueChange={f.onChange} aria-label="Harga member" />} />
                    </Field>
                    <Field label="Harga grosir" error={e?.wholesalePrice?.message}>
                      <Controller control={form.control} name={`variants.${i}.wholesalePrice`} render={({ field: f }) => <MoneyInput value={f.value} onValueChange={f.onChange} aria-label="Harga grosir" />} />
                    </Field>
                    <Field label="Min. qty grosir" error={e?.wholesaleMinQty?.message}>
                      <Controller control={form.control} name={`variants.${i}.wholesaleMinQty`} render={({ field: f }) => <QuantityInput value={f.value} onValueChange={f.onChange} aria-label="Minimal qty grosir" />} />
                    </Field>
                    <Field label="Stok minimum" error={e?.minStock?.message} hint="Notifikasi jika stok ≤ nilai ini">
                      <Controller control={form.control} name={`variants.${i}.minStock`} render={({ field: f }) => <QuantityInput value={f.value} onValueChange={(n) => f.onChange(n ?? 0)} aria-label="Stok minimum" />} />
                    </Field>
                    {!productId && !v?.id ? (
                      <Field label="Stok awal" error={e?.initialStock?.message} hint={tenant.activeBranch ? `Masuk ke ${tenant.activeBranch.name}` : undefined}>
                        <Controller control={form.control} name={`variants.${i}.initialStock`} render={({ field: f }) => <QuantityInput value={f.value ?? null} onValueChange={f.onChange} aria-label="Stok awal" />} />
                      </Field>
                    ) : null}
                    <Field label="Format barcode" htmlFor={`v${i}-bf`}>
                      <NativeSelect id={`v${i}-bf`} {...form.register(`variants.${i}.barcodeFormat`)}>
                        {BARCODE_FORMATS.map((f) => (
                          <option key={f.value} value={f.value}>
                            {f.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <Field label="Barcode" htmlFor={`v${i}-bc`} error={e?.barcode?.message} className="sm:col-span-2">
                      <div className="flex gap-2">
                        <Input id={`v${i}-bc`} className="font-mono" placeholder="Scan atau ketik" {...form.register(`variants.${i}.barcode`, { setValueAs: (x: string) => x?.trim() || null })} />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            form.setValue(`variants.${i}.barcodeFormat`, "EAN13");
                            form.setValue(`variants.${i}.barcode`, randomInternalEan13(barcodePrefix || "20"), { shouldValidate: true, shouldDirty: true });
                          }}
                        >
                          <RefreshCw /> Otomatis
                        </Button>
                      </div>
                    </Field>
                  </div>
                  {v?.barcode ? (
                    <div className="mt-3 inline-block rounded-md border bg-white p-2">
                      <BarcodeSvg value={v.barcode} format={v.barcodeFormat ?? "CODE128"} height={40} />
                    </div>
                  ) : null}
                  {v && v.sellPrice < v.costPrice ? <p className="mt-2 text-xs text-amber-700">Perhatian: harga jual di bawah harga modal.</p> : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Foto</CardTitle>
          </CardHeader>
          <CardContent>
            <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border border-dashed bg-secondary/40 text-sm text-muted-foreground hover:bg-secondary">
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt="Foto produk" className="size-full object-cover" />
              ) : (
                <>
                  <ImagePlus className="size-6" aria-hidden />
                  {uploading ? "Mengunggah…" : "Unggah foto (maks. 2 MB)"}
                </>
              )}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && void uploadImage(e.target.files[0])} />
            </label>
            {img ? (
              <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => form.setValue("imagePath", null, { shouldDirty: true })}>
                Hapus foto
              </Button>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-sm font-medium">Lacak stok</p>
              <p className="text-xs text-muted-foreground">Matikan untuk jasa / produk tanpa stok</p>
            </div>
            <Controller control={form.control} name="trackStock" render={({ field }) => <Switch checked={field.value ?? true} onCheckedChange={field.onChange} aria-label="Lacak stok" />} />
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={() => router.back()}>
            Batal
          </Button>
          <Button type="submit" className="flex-1" loading={isSubmitting}>
            Simpan
          </Button>
        </div>
      </div>

      <Dialog open={newCategory !== null} onOpenChange={(o) => !o && setNewCategory(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kategori baru</DialogTitle>
          </DialogHeader>
          <Input autoFocus value={newCategory ?? ""} onChange={(e) => setNewCategory(e.target.value)} placeholder="mis. Batik Tulis" maxLength={80} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewCategory(null)}>
              Batal
            </Button>
            <Button onClick={() => void createCategory()}>Simpan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
