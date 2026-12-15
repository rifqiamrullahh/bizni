"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ClipboardCheck, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { PageHeader, ErrorState, EmptyState } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch } from "@/lib/api/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatQty } from "@/lib/utils/money";
import { formatDateTime } from "@/lib/utils/dates";
import { useTenant } from "@/features/tenants/tenant-context";

type Opname = { id: string; code: string; status: string; created_at: string; note: string | null };
type Item = { id: string; variant_id: string; system_qty: number; counted_qty: number; difference: number };
type Catalog = { variant_id: string; product_name: string; variant_name: string | null; sku: string | null };

export function StockOpnameView() {
  const tenant = useTenant();
  const qc = useQueryClient();
  const branchId = tenant.activeBranchId;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const supabase = getSupabaseBrowserClient();

  const docs = useQuery({
    queryKey: ["stock-opnames", tenant.tenantId, branchId],
    enabled: Boolean(branchId),
    queryFn: async (): Promise<Opname[]> => {
      const { data, error } = await supabase.from("stock_opnames").select("id, code, status, created_at, note")
        .eq("tenant_id", tenant.tenantId).eq("branch_id", branchId!).order("created_at", { ascending: false }).limit(50);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const selected = docs.data?.find((d) => d.id === selectedId) ?? null;
  const items = useQuery({
    queryKey: ["stock-opname-items", tenant.tenantId, selectedId],
    enabled: Boolean(selectedId),
    queryFn: async () => {
      const [itemResult, catalogResult] = await Promise.all([
        supabase.from("stock_opname_items").select("id, variant_id, system_qty, counted_qty, difference")
          .eq("tenant_id", tenant.tenantId).eq("opname_id", selectedId!).order("variant_id"),
        supabase.from("v_pos_catalog").select("variant_id, product_name, variant_name, sku")
          .eq("tenant_id", tenant.tenantId).limit(5000),
      ]);
      if (itemResult.error) throw new Error(itemResult.error.message);
      if (catalogResult.error) throw new Error(catalogResult.error.message);
      return {
        items: (itemResult.data ?? []) as Item[],
        catalog: (catalogResult.data ?? []) as Catalog[],
      };
    },
  });

  useEffect(() => {
    if (!dirty && items.data) {
      setCounts(Object.fromEntries(items.data.items.map((item) => [item.variant_id, String(item.counted_qty)])));
    }
  }, [dirty, items.data]);

  const catalogById = useMemo(() => new Map((items.data?.catalog ?? []).map((c) => [c.variant_id, c])), [items.data?.catalog]);
  const create = useMutation({
    mutationFn: () => apiFetch<{ id: string; code: string }>("/api/inventory/opname", {
      method: "POST", json: { branchId, note },
    }),
    onSuccess: async (result) => {
      toast.success("Dokumen stok opname dibuat");
      setNote(""); setSelectedId(result.id); setDirty(false);
      await qc.invalidateQueries({ queryKey: ["stock-opnames", tenant.tenantId, branchId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const save = useMutation({
    mutationFn: () => apiFetch<{ updated: number }>(`/api/inventory/opname/${selectedId}/items`, {
      method: "PUT",
      json: { counts: (items.data?.items ?? []).map((item) => ({
        variantId: item.variant_id,
        countedQty: Number(counts[item.variant_id] ?? item.counted_qty),
      })) },
    }),
    onSuccess: async () => {
      toast.success("Hasil hitung disimpan");
      setDirty(false);
      await qc.invalidateQueries({ queryKey: ["stock-opname-items", tenant.tenantId, selectedId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const confirm = useMutation({
    mutationFn: () => apiFetch<{ movementsCreated: number }>(`/api/inventory/opname/${selectedId}/confirm`, { method: "POST" }),
    onSuccess: async (result) => {
      toast.success(`Stok opname selesai. ${result.movementsCreated} pergerakan stok tercatat.`);
      setSelectedId(null); setDirty(false);
      await qc.invalidateQueries({ queryKey: ["stock-opnames", tenant.tenantId, branchId] });
      await qc.invalidateQueries({ queryKey: ["inventory", tenant.tenantId, branchId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!branchId) return <EmptyState title="Pilih cabang" description="Pilih cabang aktif sebelum membuat stok opname." />;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm"><Link href="/inventory"><ArrowLeft className="mr-1 size-4" /> Kembali ke stok</Link></Button>
      </div>
      <PageHeader title="Stok opname" description={`Pencatatan fisik stok gudang cabang ${tenant.activeBranch?.name ?? ""}. Selisih baru masuk ke ledger setelah dikonfirmasi.`} />
      <Card className="space-y-3 p-4">
        <Field label="Catatan dokumen" htmlFor="opname-note">
          <Input id="opname-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Contoh: Stok opname akhir bulan" />
        </Field>
        <div><Button loading={create.isPending} onClick={() => create.mutate()}><Plus className="mr-2 size-4" /> Buat dokumen opname</Button></div>
      </Card>
      {docs.isError ? <ErrorState message={docs.error.message} onRetry={() => void docs.refetch()} /> : null}
      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="p-3">
          <h2 className="mb-2 font-semibold">Dokumen terbaru</h2>
          <div className="space-y-1">
            {(docs.data ?? []).map((doc) => (
              <button key={doc.id} type="button" onClick={() => { setSelectedId(doc.id); setDirty(false); }}
                className={`w-full rounded-md border p-3 text-left text-sm hover:bg-secondary ${selectedId === doc.id ? "border-primary bg-secondary" : "border-transparent"}`}>
                <span className="flex items-center justify-between gap-2 font-medium">{doc.code}<Badge variant={doc.status === "completed" ? "success" : "secondary"}>{doc.status}</Badge></span>
                <span className="mt-1 block text-xs text-muted-foreground">{formatDateTime(doc.created_at)}</span>
                {doc.note ? <span className="mt-1 block truncate text-xs text-muted-foreground">{doc.note}</span> : null}
              </button>
            ))}
            {docs.data?.length === 0 ? <p className="py-5 text-center text-sm text-muted-foreground">Belum ada dokumen.</p> : null}
          </div>
        </Card>
        <Card className="min-w-0 p-3">
          {!selected ? (
            <EmptyState icon={ClipboardCheck} title="Pilih dokumen opname" description="Buat dokumen baru atau pilih dokumen draft untuk mengisi hasil hitung." />
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="font-semibold">{selected.code}</h2><p className="text-xs text-muted-foreground">{selected.note ?? "Tanpa catatan"} · {items.data?.items.length ?? 0} varian</p></div>
                <Badge variant={selected.status === "completed" ? "success" : "secondary"}>{selected.status}</Badge>
              </div>
              {items.isError ? <ErrorState message={items.error.message} onRetry={() => void items.refetch()} /> : null}
              {items.isPending ? <p className="py-8 text-center text-sm text-muted-foreground">Memuat daftar produk...</p> : (
                <>
                  <div className="max-h-[60dvh] overflow-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead>Produk</TableHead><TableHead className="text-right">Sistem</TableHead><TableHead className="w-32 text-right">Fisik</TableHead><TableHead className="text-right">Selisih</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {items.data.items.map((item) => {
                          const product = catalogById.get(item.variant_id);
                          const qty = Number(counts[item.variant_id] ?? item.counted_qty);
                          return <TableRow key={item.id}>
                            <TableCell><p className="font-medium">{product?.product_name ?? "Produk"}</p><p className="text-xs text-muted-foreground">{[product?.variant_name, product?.sku].filter(Boolean).join(" · ")}</p></TableCell>
                            <TableCell className="text-right tabular-nums">{formatQty(item.system_qty)}</TableCell>
                            <TableCell className="text-right">{selected.status === "draft" ? <Input type="number" min="0" max="1000000" step="0.001" className="h-9 text-right" value={counts[item.variant_id] ?? String(item.counted_qty)} onChange={(e) => { setDirty(true); setCounts((v) => ({ ...v, [item.variant_id]: e.target.value })); }} /> : formatQty(item.counted_qty)}</TableCell>
                            <TableCell className={`text-right tabular-nums ${qty - item.system_qty < 0 ? "text-red-600" : qty - item.system_qty > 0 ? "text-emerald-700" : ""}`}>{qty - item.system_qty > 0 ? "+" : ""}{formatQty(qty - item.system_qty)}</TableCell>
                          </TableRow>;
                        })}
                      </TableBody>
                    </Table>
                  </div>
                  {selected.status === "draft" ? <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <Button variant="outline" disabled={!dirty || save.isPending} loading={save.isPending} onClick={() => save.mutate()}><Save className="mr-2 size-4" /> Simpan hitungan</Button>
                    <Button disabled={dirty || confirm.isPending || items.data.items.length === 0} loading={confirm.isPending} onClick={() => confirm.mutate()}><ClipboardCheck className="mr-2 size-4" /> Konfirmasi & terapkan stok</Button>
                  </div> : null}
                </>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
