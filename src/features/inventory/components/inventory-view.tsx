"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, ClipboardList, History, Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { QuantityInput } from "@/components/ui/money-input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, PageHeader } from "@/components/ui/states";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiFetch } from "@/lib/api/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatQty } from "@/lib/utils/money";
import { formatDateTime } from "@/lib/utils/dates";
import { useTenant } from "@/features/tenants/tenant-context";
import { CatalogNav } from "@/features/products/components/catalog-nav";
import { MOVEMENT_LABEL, type AdjustmentInput } from "../schemas";

interface Row {
  variantId: string;
  name: string;
  sku: string;
  quantity: number;
  minStock: number;
  trackStock: boolean;
}

export function InventoryView() {
  const tenant = useTenant();
  const qc = useQueryClient();
  const branchId = tenant.activeBranchId;
  const [search, setSearch] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const [adjusting, setAdjusting] = useState<Row | null>(null);
  const [history, setHistory] = useState<Row | null>(null);
  const [form, setForm] = useState<{ type: AdjustmentInput["type"]; quantity: number | null; note: string }>({ type: "adjustment_in", quantity: null, note: "" });
  const canManage = tenant.can("inventory.manage");

  const stock = useQuery({
    queryKey: ["inventory", tenant.tenantId, branchId],
    enabled: Boolean(branchId),
    queryFn: async (): Promise<Row[]> => {
      const supabase = getSupabaseBrowserClient();
      const { data: wh } = await supabase.from("warehouses").select("id").eq("tenant_id", tenant.tenantId).eq("branch_id", branchId!).eq("is_default", true).maybeSingle();
      const [catalog, balances] = await Promise.all([
        supabase.from("v_pos_catalog").select("variant_id, product_name, variant_name, sku, min_stock, track_stock").eq("tenant_id", tenant.tenantId).order("product_name").limit(5000),
        wh ? supabase.from("stock_balances").select("variant_id, quantity").eq("warehouse_id", wh.id).limit(10000) : Promise.resolve({ data: [], error: null }),
      ]);
      if (catalog.error) throw new Error(catalog.error.message);
      const qty = new Map((balances.data ?? []).map((b) => [b.variant_id, b.quantity]));
      return (catalog.data ?? []).map((c) => ({
        variantId: c.variant_id!,
        name: [c.product_name, c.variant_name].filter(Boolean).join(" - "),
        sku: c.sku ?? "",
        quantity: qty.get(c.variant_id!) ?? 0,
        minStock: c.min_stock ?? 0,
        trackStock: c.track_stock ?? true,
      }));
    },
  });

  const movements = useQuery({
    queryKey: ["movements", history?.variantId, branchId],
    enabled: Boolean(history && branchId),
    queryFn: async () => {
      const { data, error } = await getSupabaseBrowserClient()
        .from("stock_movements")
        .select("id, movement_type, quantity, balance_after, note, created_at, reference_type")
        .eq("tenant_id", tenant.tenantId)
        .eq("branch_id", branchId!)
        .eq("variant_id", history!.variantId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return data;
    },
  });

  const adjust = useMutation({
    mutationFn: (input: AdjustmentInput) => apiFetch<{ balance: number }>("/api/inventory/adjust", { method: "POST", json: input }),
    onSuccess: (r) => {
      toast.success(`Stok tercatat. Saldo baru: ${formatQty(r.balance)}`);
      setAdjusting(null);
      void qc.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = (stock.data ?? []).filter((r) => r.trackStock).filter((r) => (!onlyLow || r.quantity <= r.minStock) && (!search || `${r.name} ${r.sku}`.toLowerCase().includes(search.toLowerCase())));

  return (
    <div>
      <CatalogNav />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <PageHeader title="Stok" description={`Stok gudang utama ${tenant.activeBranch?.name ?? ""}. Setiap perubahan tercatat di riwayat (ledger).`} />
        {canManage ? <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href="/inventory/opname"><ClipboardList className="mr-2 size-4" /> Stok opname</Link></Button><Button asChild variant="outline"><Link href="/inventory/transfers"><ArrowRightLeft className="mr-2 size-4" /> Transfer stok</Link></Button></div> : null}
      </div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input className="pl-9" placeholder="Cari produk / SKU" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-emerald-600" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} />
          Hanya stok menipis
        </label>
      </div>
      {stock.isError ? <ErrorState message={stock.error.message} onRetry={() => void stock.refetch()} /> : null}
      {stock.isPending ? (
        <div className="space-y-2">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState title="Tidak ada data stok" description="Produk dengan lacak stok akan tampil di sini." />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produk</TableHead>
                <TableHead className="text-right">Stok</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Minimum</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 500).map((r) => (
                <TableRow key={r.variantId}>
                  <TableCell>
                    <p className="font-medium">{r.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{r.sku}</p>
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge variant={r.quantity < 0 ? "destructive" : r.quantity <= r.minStock && r.minStock > 0 ? "warning" : "secondary"}>{formatQty(r.quantity)}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">{formatQty(r.minStock)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon-sm" onClick={() => setHistory(r)} aria-label="Riwayat stok">
                        <History />
                      </Button>
                      {canManage ? (
                        <Button variant="ghost" size="icon-sm" onClick={() => { setForm({ type: "adjustment_in", quantity: null, note: "" }); setAdjusting(r); }} aria-label="Sesuaikan stok">
                          <SlidersHorizontal />
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Dialog open={adjusting !== null} onOpenChange={(o) => !o && setAdjusting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Penyesuaian stok</DialogTitle>
            <DialogDescription>{adjusting?.name} · stok saat ini {formatQty(adjusting?.quantity ?? 0)}</DialogDescription>
          </DialogHeader>
          <Field label="Jenis" htmlFor="adj-type">
            <NativeSelect id="adj-type" value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as AdjustmentInput["type"] }))}>
              <option value="initial">Stok awal</option>
              <option value="adjustment_in">Penyesuaian masuk (+)</option>
              <option value="adjustment_out">Penyesuaian keluar (−)</option>
              <option value="damage">Barang rusak (−)</option>
            </NativeSelect>
          </Field>
          <Field label="Kuantitas" required>
            <QuantityInput value={form.quantity} onValueChange={(n) => setForm((f) => ({ ...f, quantity: n }))} aria-label="Kuantitas" />
          </Field>
          <Field label="Keterangan" htmlFor="adj-note" required>
            <Textarea id="adj-note" value={form.note} maxLength={300} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdjusting(null)}>Batal</Button>
            <Button
              loading={adjust.isPending}
              disabled={!form.quantity || form.note.trim().length < 3}
              onClick={() => adjusting && branchId && form.quantity && adjust.mutate({ branchId, variantId: adjusting.variantId, type: form.type, quantity: form.quantity, note: form.note })}
            >
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={history !== null} onOpenChange={(o) => !o && setHistory(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Riwayat stok</DialogTitle>
            <DialogDescription>{history?.name}</DialogDescription>
          </DialogHeader>
          <ul className="max-h-[60dvh] space-y-1.5 overflow-y-auto text-sm">
            {movements.isPending ? <Skeleton className="h-20" /> : null}
            {(movements.data ?? []).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                <div>
                  <p className="font-medium">{MOVEMENT_LABEL[m.movement_type] ?? m.movement_type}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(m.created_at)}{m.note ? ` · ${m.note}` : ""}</p>
                </div>
                <div className="text-right tabular-nums">
                  <p className={m.quantity > 0 ? "text-emerald-700" : "text-red-700"}>{m.quantity > 0 ? "+" : ""}{formatQty(m.quantity)}</p>
                  <p className="text-xs text-muted-foreground">saldo {formatQty(m.balance_after ?? 0)}</p>
                </div>
              </li>
            ))}
            {movements.data?.length === 0 ? <li className="py-6 text-center text-muted-foreground">Belum ada pergerakan</li> : null}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
